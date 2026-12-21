import { Injectable, signal, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import type {
    ClientToServerEvents,
    ExerciseAction,
    ExerciseKey,
    GetExerciseResponseData,
    ExerciseState,
    JoinExerciseResponseData,
    ServerToClientEvents,
    SocketResponse,
    UUID,
    OrganisationId,
    GetExerciseTemplateResponseData,
    VersionedCollectionPartial,
    ParticipantKey,
    ImageProperties,
} from 'fuesim-digital-shared';
import {
    collectionElementStructureToFlatTemplateArray,
    gatherAllCollectionElements,
    getAllCollectionElements,
    getImageProperties,
    joinExerciseResponseDataSchema,
    socketIoTransports,
    validateExerciseExport,
} from 'fuesim-digital-shared';
import { freeze, WritableDraft } from 'immer';
import {
    debounceTime,
    filter,
    pairwise,
    Subject,
    switchMap,
    takeUntil,
} from 'rxjs';
import type { Socket } from 'socket.io-client';
import { io } from 'socket.io-client';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { ZodError } from 'zod';
import { handleChanges } from '../shared/functions/handle-changes';
import type { AppState } from '../state/app.state';
import {
    createApplyServerActionAction,
    createJoinExerciseAction,
    createLeaveExerciseAction,
    createSetExerciseStateAction,
} from '../state/application/application.actions';
import {
    selectExerciseStateMode,
    selectExerciseKey,
} from '../state/application/selectors/application.selectors';
import {
    selectActiveClients,
    selectExerciseState,
    selectSelectedCollections,
    selectUploadedImages,
} from '../state/application/selectors/exercise.selectors';
import {
    selectCurrentMainRole,
    selectOwnClient,
    selectVisibleVehicles,
} from '../state/application/selectors/shared.selectors';
import { selectStateSnapshot } from '../state/get-state-snapshot';
// eslint-disable-next-line import-x/no-cycle
import { CreateExerciseModalComponent } from '../pages/exercises/shared/create-exercise-modal/create-exercise-modal.component.js';
// eslint-disable-next-line import-x/no-cycle
import { CreateExerciseTemplateModalComponent } from '../pages/exercises/shared/create-exercise-template-modal/create-exercise-template-modal.component.js';
import { saveBlob } from '../shared/functions/save-blob.js';
import { websocketOrigin } from './api-origins';
import {
    saveReconnectToken,
    clearReconnectToken,
    clearExpiredTokens,
} from './reconnect-token';
import { MessageService } from './messages/message.service';
import { OptimisticActionHandler } from './optimistic-action-handler';
import { openConnectionLostModal } from './connection-lost-modal/open-connection-lost-modal';
import { AuthService } from './auth.service.js';
import { ApiService } from './api.service.js';
import { CollectionService } from './collection.service';

/**
 * This Service deals with the state synchronization of a live exercise.
 * In addition, it notifies the user during an exercise of certain events (new client connected, vehicle arrived etc.).
 *
 * While this service should be used for proposing all actions (= changing the state) all
 * read operations should be done via the central frontend store (with the help of selectors).
 */
@Injectable({
    providedIn: 'root',
})
export class ExerciseService {
    private readonly store = inject<Store<AppState>>(Store);
    private readonly messageService = inject(MessageService);
    private readonly collectionService = inject(CollectionService);
    private readonly ngbModalService = inject(NgbModal);
    private readonly authService = inject(AuthService);
    private readonly apiService = inject(ApiService);

    private readonly socket: Socket<
        ServerToClientEvents,
        ClientToServerEvents
    > = io(websocketOrigin, {
        ...socketIoTransports,
    });

    private optimisticActionHandler?: OptimisticActionHandler<
        ExerciseAction,
        ExerciseState,
        SocketResponse
    >;

    public readonly additionalExerciseMeta =
        signal<JoinExerciseResponseData | null>(null);

    constructor() {
        clearExpiredTokens();
        this.socket.on('performAction', (action: ExerciseAction) => {
            freeze(action, true);
            this.optimisticActionHandler?.performAction(action);
        });
        this.socket.on('disconnect', (reason) => {
            if (reason === 'io client disconnect') {
                return;
            }
            console.error(reason);
            openConnectionLostModal(this.ngbModalService);
        });
    }

    /**
     * Use the function in ApplicationService instead
     *
     * Join an exercise and retrieve its state
     * Displays an error message if the join failed
     * @returns whether the join was successful
     */
    public async joinExercise(
        exerciseKey: ExerciseKey,
        clientName: string,
        clientId?: UUID
    ): Promise<boolean> {
        this.socket.connect().on('connect_error', (error) => {
            this.messageService.postError({
                title: 'Fehler beim Verbinden zum Server',
                error,
            });
        });
        const joinResponse = await new Promise<SocketResponse<object>>(
            (resolve) => {
                this.socket.emit(
                    'joinExercise',
                    {
                        exerciseKey,
                        clientName: clientId ? undefined : clientName,
                        clientId,
                    },
                    resolve
                );
            }
        );
        if (!joinResponse.success) {
            if (!joinResponse.expected) {
                this.messageService.postError({
                    title: 'Fehler beim Beitreten der Übung',
                    error: joinResponse.message,
                });
            }
            return false;
        }
        const joinResponsePayload = joinExerciseResponseDataSchema.parse(
            joinResponse.payload
        );
        this.additionalExerciseMeta.set(joinResponsePayload);

        const getStateResponse = await new Promise<
            SocketResponse<ExerciseState>
        >((resolve) => {
            this.socket.emit('getState', resolve);
        });
        freeze(getStateResponse, true);
        if (!getStateResponse.success) {
            this.messageService.postError({
                title: 'Fehler beim Laden der Übung',
                error: getStateResponse.message,
            });
            return false;
        }
        // Use the actual client name from state when reconnecting
        const resolvedClientName = clientId
            ? (getStateResponse.payload.clients[joinResponsePayload.clientId]
                  ?.name ?? clientName)
            : clientName;
        this.store.dispatch(
            createJoinExerciseAction(
                joinResponsePayload.clientId,
                getStateResponse.payload,
                exerciseKey,
                resolvedClientName
            )
        );
        saveReconnectToken(exerciseKey, joinResponsePayload.clientId);
        // Only do this after the correct state is in the store
        this.optimisticActionHandler = new OptimisticActionHandler<
            ExerciseAction,
            ExerciseState,
            SocketResponse
        >(
            (exercise) =>
                this.store.dispatch(
                    createSetExerciseStateAction(
                        exercise as WritableDraft<ExerciseState>
                    )
                ),
            () => selectStateSnapshot(selectExerciseState, this.store),
            (action) =>
                this.store.dispatch(
                    createApplyServerActionAction(
                        action as WritableDraft<ExerciseAction>
                    )
                ),
            async (action) => {
                const response = await new Promise<SocketResponse>(
                    (resolve) => {
                        this.socket.emit('proposeAction', action, resolve);
                    }
                );
                if (!response.success) {
                    const errorMessage = `Action failed: ${response.message}`;
                    if (!response.expected) {
                        this.messageService.postError({
                            title: 'Fehler beim Senden der Aktion',
                            error: errorMessage,
                        });
                    } else {
                        this.messageService.postError(
                            {
                                title: 'Diese Aktion ist nicht gestattet!',
                                body: response.message,
                                error: errorMessage,
                            },
                            null
                        );
                    }
                    console.error(action);
                }
                return response;
            }
        );
        this.startNotifications();
        return true;
    }

    /**
     * Use the function in ApplicationService instead
     */
    public leaveExercise() {
        const exerciseKey = selectStateSnapshot(selectExerciseKey, this.store);
        if (exerciseKey) clearReconnectToken(exerciseKey);
        this.socket.disconnect();
        this.stopNotifications();
        this.optimisticActionHandler = undefined;
        this.store.dispatch(createLeaveExerciseAction());
    }

    /**
     *
     * @param optimistic wether the action should be applied before the server responds (to reduce latency) (this update is guaranteed to be synchronous)
     * @returns the response of the server
     */
    public async proposeAction(action: ExerciseAction, optimistic = false) {
        if (
            selectStateSnapshot(selectExerciseStateMode, this.store) !==
                'exercise' ||
            this.optimisticActionHandler === undefined
        ) {
            // Especially during timeTravel, buttons that propose actions are only deactivated via best effort
            this.messageService.postError({
                title: 'Änderungen konnten nicht vorgenommen werden',
                body: 'Treten Sie der Übung wieder bei.',
            });
            return { success: false };
        }

        // TODO: throw if `response.success` is false
        return this.optimisticActionHandler.proposeAction(action, optimistic);
    }

    public async addCollection(collection: VersionedCollectionPartial) {
        const collectionData =
            await this.collectionService.getCollectionVersion(collection);

        const currentSelectedCollections = selectStateSnapshot(
            selectSelectedCollections,
            this.store
        );

        const collectionElements = await getAllCollectionElements(
            [
                ...currentSelectedCollections.filter(
                    (f) => f.entityId !== collection.entityId
                ),
                {
                    entityId: collection.entityId,
                    versionId: collection.versionId,
                },
            ],
            async (c) =>
                this.collectionService.getElementsOfCollectionVersion(c)
        );

        if (collectionData === null) {
            this.messageService.postError({
                title: 'Sammlung konnte nicht hinzugefügt werden',
                body: 'Die Sammlung konnte nicht geladen werden. Möglicherweise haben Sie keinen Zugriff auf die Sammlung.',
            });
            return;
        }
        await this.collectionService.getCollectionVersionStructure(
            collection.entityId,
            collection.versionId
        );

        await this.proposeAction({
            type: '[Collection] Add Collection',
            overwriteTemplates: collectionElementStructureToFlatTemplateArray(
                collectionElements,
                (element) =>
                    gatherAllCollectionElements(collectionElements).find(
                        (template) => template.versionId === element.versionId
                    )?.content
            ),
            collection: {
                entityId: collectionData.entityId,
                versionId: collectionData.versionId,
            },
        });
        this.messageService.postMessage({
            title: 'Sammlung wurde hinzugefügt.',
            body: 'Sie können die Elemente der Sammlung nun in der Übung verwenden.',
            color: 'success',
        });
    }

    private readonly stopNotifications$ = new Subject<void>();

    private startNotifications() {
        // If the user is a trainer, display a message for each joined or disconnected client
        this.store
            .select(selectCurrentMainRole)
            .pipe(
                filter((role) => role === 'trainer'),
                switchMap(() => this.store.select(selectActiveClients)),
                pairwise(),
                takeUntil(this.stopNotifications$)
            )
            .subscribe(([oldClients, newClients]) => {
                handleChanges(oldClients, newClients, {
                    createHandler: (newClient) => {
                        this.messageService.postMessage({
                            title: `${
                                newClient.role.mainRole === 'trainer'
                                    ? 'Übungsleitende'
                                    : 'Teilnehmende'
                            }: ${newClient.name} ist beigetreten.`,
                            color: 'info',
                        });
                    },
                    deleteHandler: (oldClient) => {
                        this.messageService.postMessage({
                            title: `${oldClient.name} hat die Übung verlassen.`,
                            color: 'info',
                        });
                    },
                });
            });
        // If the user is restricted to a viewport, display a message for each vehicle that arrived at this viewport
        this.store
            .select(selectOwnClient)
            .pipe(
                filter(
                    (client) =>
                        client?.viewRestrictedToViewportId !== undefined &&
                        !client.isInWaitingRoom
                ),
                switchMap((client) =>
                    this.store
                        .select(selectVisibleVehicles)
                        // pipe in here so no pairs of events from different viewports are built
                        // Do not trigger the message if the vehicle was removed and added again at the same time
                        .pipe(debounceTime(0), pairwise())
                ),
                takeUntil(this.stopNotifications$)
            )
            .subscribe(([oldVehicles, newVehicles]) => {
                handleChanges(oldVehicles, newVehicles, {
                    createHandler: (newVehicle) => {
                        this.messageService.postMessage({
                            title: `${newVehicle.name} ist eingetroffen.`,
                            color: 'info',
                        });
                    },
                });
            });
    }

    private stopNotifications() {
        this.stopNotifications$.next();
    }

    public async importExercise(fileList: FileList | object) {
        try {
            let importPlain;
            let fileName = 'import.json';
            if (fileList instanceof FileList) {
                const file = fileList.item(0);
                if (!file) return;
                fileName = file.name;
                const importString = await file.text();
                importPlain = JSON.parse(importString);
            } else {
                importPlain = fileList;
            }

            const importObject = validateExerciseExport(importPlain);

            if (importObject.type !== 'complete') {
                this.messageService.postMessage({
                    color: 'danger',
                    title: 'Unerlaubter Importtyp',
                    body: 'Nur vollständige Übungsexporte können als neue Übung importiert werden.',
                });
                return null;
            }

            return { fileName, importObject };
        } catch (error: unknown) {
            if (error instanceof ZodError) {
                this.messageService.postMessage({
                    color: 'danger',
                    title: 'Fehlerhafte Datei',
                    body: 'Die Datei hat das falsche Format.',
                });
                return null;
            }
            this.messageService.postError({
                title: 'Fehler beim Importieren',
                error,
            });
        }
        return null;
    }

    public async createExercise(
        fileList?: FileList | object,
        callback?: (exercise: GetExerciseResponseData) => void,
        organisationId?: OrganisationId
    ) {
        if (this.authService.authData().user) {
            const modalRef = this.ngbModalService.open(
                CreateExerciseModalComponent
            );
            const componentInstance =
                modalRef.componentInstance as CreateExerciseModalComponent;
            componentInstance.created.subscribe((exercise) => {
                callback?.(exercise);
            });
            if (organisationId) {
                componentInstance.setOrganisation(organisationId);
            }
            if (fileList) {
                await componentInstance.importFile(fileList);
            }
        } else {
            let importObject = null;
            if (fileList) {
                const result = await this.importExercise(fileList);
                if (!result) return;
                importObject = result.importObject;
            }
            await this.apiService
                .createExercise({ organisationId: null, importObject })
                .then((exercise) => {
                    callback?.(exercise);
                });
        }
    }

    public async createExerciseTemplate(
        fileList?: FileList,
        callback?: (exercise: GetExerciseTemplateResponseData) => void,
        organisationId?: OrganisationId
    ) {
        const modalRef = this.ngbModalService.open(
            CreateExerciseTemplateModalComponent
        );
        const componentInstance =
            modalRef.componentInstance as CreateExerciseTemplateModalComponent;
        componentInstance.created.subscribe((exerciseTemplate) => {
            callback?.(exerciseTemplate);
        });
        if (organisationId) {
            componentInstance.setOrganisation(organisationId);
        }
        if (fileList) {
            await componentInstance.importFile(fileList);
        }
    }

    public async exportExercise(
        exerciseKey: ExerciseKey,
        withHistory: boolean
    ) {
        const exportData = await this.apiService.getExport(
            exerciseKey,
            withHistory
        );
        const blob = new Blob([JSON.stringify(exportData)]);
        const participantKey = exportData.currentState[
            'participantKey'
        ] as ParticipantKey;
        saveBlob(blob, `exercise-state-${participantKey}.json`);
    }

    public getImageUrl(imageProperties: ImageProperties) {
        if (imageProperties.type === 'urlImage') {
            return imageProperties.url;
        }
        const uploadedImage = selectStateSnapshot(
            selectUploadedImages,
            this.store
        )[imageProperties.uploadedImageId];
        if (!uploadedImage) return '';
        return this.collectionService.getUploadedImageUrl(uploadedImage);
    }

    public getImageProperties(imageProperties: ImageProperties) {
        const uploadedImages = selectStateSnapshot(
            selectUploadedImages,
            this.store
        );
        return getImageProperties(uploadedImages, imageProperties);
    }
}
