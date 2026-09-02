import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import type {
    CollectionElements,
    CollectionElementsSingle,
    CollectionEntityId,
    CollectionMembershipRole,
    CollectionOrganisationRelationshipType,
    CollectionVersion,
    CollectionVersionId,
    CollectionVisibility,
    ElementEntityId,
    ElementVersionId,
    ExtendedCollectionVersion,
    Marketplace,
    OrganisationId,
    ParticipantKey,
    TemplateVersion,
    TemplateVersionContent,
    TypedTemplateVersion,
    UploadedImage,
    UploadedImageUpload,
    VersionedElementPartial,
} from 'fuesim-digital-shared';
import {
    applyMigrations,
    checkCollectionOrganisationRole,
    cloneDeepMutable,
    currentStateVersion,
    extendedCollectionVersionReducer,
    gatherAllDirectCollectionElements,
    getCollectionElementDiff,
    getDependencyChecker,
    getElementDependencies,
    getKeyForUploadedImage,
    isMarketplaceElementContent,
    newExerciseState,
    replaceDependencies,
} from 'fuesim-digital-shared';
import { Subject } from 'rxjs';
import { castDraft, type WritableDraft } from 'immer';
import { NoSuchKey } from '@aws-sdk/client-s3';
// eslint-disable-next-line import-x/no-named-as-default
import sharp from 'sharp';
import type { CollectionRepository } from '../repositories/collection-repository.js';
import type { SessionInformation } from '../../auth/auth-service.js';
import { ImageValidationError, validateImage } from '../../utils/image.js';
import type { S3Service } from '../../s3/s3-service.js';
import { ApiError, PermissionDeniedError } from '../../utils/http.js';
import type { ExerciseService } from './exercise-service.js';
import type { OrganisationService } from './organisation-service.js';

interface EventBuffer {
    next: (event: typeof Marketplace.Collection.Events.SSEvent.Type) => void;
    flush: () => void;
}

export class CollectionService {
    public async transaction<T>(
        operation: (tx: CollectionService) => Promise<T>
    ): Promise<T> {
        return this.collectionRepository.transaction(async (tx) => {
            const serviceCopy = new CollectionService(
                this.s3Service,
                this.exerciseService,
                this.organisationService,
                tx,
                this.eventSubject
            );
            return operation(serviceCopy);
        });
    }

    private async reduce<T>(
        collectionEntityId: CollectionEntityId,
        operation: (
            tx: CollectionService,
            draftState: CollectionVersion,
            eventBuffer: EventBuffer
        ) => Promise<T>
    ): Promise<T> {
        return this.transaction(async (tx) => {
            const eventBuffer = tx.newDeferredEventBuffer();

            const [draftState, createdNewDraftState] =
                await tx.collectionRepository.getOrCreateDraftStateCollectionVersion(
                    collectionEntityId
                );

            if (createdNewDraftState) {
                eventBuffer.next({
                    event: 'collection:update',
                    data: draftState,
                    collectionEntityId,
                });
            }

            const result = await operation(tx, draftState, eventBuffer);

            eventBuffer.flush();

            return result;
        });
    }

    /**
     * Observable to emit events regarding collections so
     * that the websocket handler can hook into
     * this and emit a fitting subset of these
     * events to the subscribed clients
     */
    public get events() {
        return this.eventSubject.asObservable();
    }

    /**
     * Buffers events during a transaction and only emits them with flush`
     * e.g. for when after the transaction is completed successfully.
     */
    private readonly newDeferredEventBuffer = (): EventBuffer => {
        // I opted against a ReplaySubject here to not worry about completing correctly if a functions throws
        // and doesnt complete this subject
        const subject: (typeof Marketplace.Collection.Events.SSEvent.Type)[] =
            [];

        return {
            next: (
                event: typeof Marketplace.Collection.Events.SSEvent.Type
            ) => {
                subject.push(event);
            },
            flush: () => {
                const eventsToFlush = [...subject];
                subject.length = 0;
                for (const event of eventsToFlush) {
                    this.eventSubject.next(event);
                }
            },
        };
    };

    private exists<T>(element: T | null | undefined): NonNullable<T> {
        if (!element) {
            throw new Error(`No element found, where one was expected.`);
        }
        return element;
    }

    public constructor(
        private readonly s3Service: S3Service,
        private readonly exerciseService: ExerciseService,
        private readonly organisationService: OrganisationService,
        private readonly collectionRepository: CollectionRepository,
        private readonly eventSubject = new Subject<
            typeof Marketplace.Collection.Events.SSEvent.Type
        >()
    ) {}

    public async initialize() {
        await this.collectionRepository.setDefaultCollectionData();
    }

    public async getCollectionInviteCode(
        collectionEntityId: CollectionEntityId
    ) {
        return this.collectionRepository.getJoinCode(collectionEntityId);
    }

    public async createCollectionInviteCode(
        collectionEntityId: CollectionEntityId
    ) {
        return this.collectionRepository.createJoinCode(collectionEntityId);
    }

    public async revokeCollectionInviteCode(
        collectionEntityId: CollectionEntityId
    ) {
        return this.collectionRepository.revokeJoinCode(collectionEntityId);
    }

    public async getUserRoleInCollection(
        collectionEntityId: CollectionEntityId,
        user: SessionInformation
    ): Promise<CollectionMembershipRole | null> {
        const organisations =
            await this.organisationService.getOrganisationsForUser(user);

        type OrganisationWithRole = (typeof organisations)[number];

        const collectionRoles = await Promise.all(
            organisations.map(
                async (organisation) =>
                    [
                        organisation,
                        await this.collectionRepository.getOrganisationRoleInCollection(
                            collectionEntityId,
                            organisation.id
                        ),
                    ] satisfies [
                        OrganisationWithRole,
                        CollectionOrganisationRelationshipType | null,
                    ]
            )
        );

        // return the highest role the user has in the collection,
        //
        // important if they are part of multiple organisations
        // with different roles in the collection
        const highestOrganisationRole = collectionRoles.reduce<
            | [
                  OrganisationWithRole,
                  CollectionOrganisationRelationshipType | null,
              ]
            | null
        >((highestRole, currentRole) => {
            if (
                checkCollectionOrganisationRole(
                    currentRole[1] ?? 'other'
                ).indexOf() >
                checkCollectionOrganisationRole(
                    highestRole?.[1] ?? 'other'
                ).indexOf()
            ) {
                return currentRole;
            }
            return highestRole;
        }, null);

        switch (highestOrganisationRole?.[1]) {
            case 'owner':
                return highestOrganisationRole[0].userRole;
            case 'viewer':
                return 'viewer';
            case 'other':
                return 'viewer';
            default:
                return null;
        }
    }

    /**
     * This function (unlike getUserRoleInCollection) also
     * checks parent collections.
     *
     * So that a user can access a collection which is imported
     * into another collection where the user has permissions.
     */
    public async getUserRoleInCollectionTransitive(
        collectionEntityId: CollectionEntityId,
        user: SessionInformation
    ): Promise<CollectionMembershipRole | null> {
        const directRole = await this.getUserRoleInCollection(
            collectionEntityId,
            user
        );

        if (directRole !== null) return directRole;

        const parentCollections =
            await this.collectionRepository.getParentCollectionsOfCollectionVersion(
                collectionEntityId,
                // we only need one level of parent collections.
                // since we want to access dependency collections if we are part of a collection which imports them,
                // but there is no need to check further up the chain, since there is no UI for that.
                false
            );

        const rolesInParents = await Promise.all(
            parentCollections.map(async (parentCollection) => {
                const parentRole = await this.getUserRoleInCollection(
                    parentCollection,
                    user
                );

                return parentRole !== null;
            })
        );

        // if we dont have direct rights, the highest role we can get is other
        return rolesInParents.includes(true) ? 'other' : null;
    }

    public async addCollectionOrganisation(
        collectionEntityId: CollectionEntityId,
        organisationId: OrganisationId
    ) {
        return this.collectionRepository.setOrganisationCollectionViewer(
            organisationId,
            collectionEntityId,
            { allowDowngrade: false }
        );
    }

    public async setCollectionOrganisationOwner(
        collectionEntityId: CollectionEntityId,
        organisationId: OrganisationId
    ) {
        await this.collectionRepository.transaction(async (tx) => {
            // Is the new User even part of the collection?
            const isUserPartOfCollection =
                await tx.getOrganisationRoleInCollection(
                    collectionEntityId,
                    organisationId
                );
            if (isUserPartOfCollection !== 'viewer') {
                throw new Error(
                    `Organisation with id ${organisationId} is not viewer of the collection with id ${collectionEntityId}`
                );
            }

            // Switch over the owner
            const previousOwner = await tx.getOwnerOfCollection(
                undefined,
                collectionEntityId
            );
            if (previousOwner !== null) {
                if (previousOwner.organisationId === organisationId) {
                    return;
                }
                await tx.setOrganisationCollectionViewer(
                    previousOwner.organisationId,
                    collectionEntityId,
                    { allowDowngrade: true }
                );
            }
            await this.collectionRepository.setOrganisationCollectionOwner(
                organisationId,
                collectionEntityId
            );
        });
    }

    public async getCollectionOrganisation(
        collectionEntityId: CollectionEntityId
    ) {
        return this.collectionRepository.getCollectionOrganisations(
            collectionEntityId
        );
    }

    public async removeCollectionOrganisation(
        collectionEntityId: CollectionEntityId,
        organisationId: OrganisationId
    ) {
        return this.collectionRepository.removeCollectionOrganisation(
            collectionEntityId,
            organisationId
        );
    }

    public async createCollection(name: string, owner: OrganisationId) {
        return this.collectionRepository.transaction(async (tx) => {
            const createdCollection = await tx.createFirstCollectionVersion({
                title: name,
                description: '',
            });
            await tx.setOrganisationCollectionOwner(
                owner,
                createdCollection.entityId
            );
            return createdCollection;
        });
    }

    public async getCollectionByJoinCode(joinCode: string) {
        return this.collectionRepository.transaction(async (tx) => {
            const collectionEntityId = this.exists(
                await tx.getCollectionByJoinCode(joinCode)
            );
            const collection = this.exists(
                await tx.getLatestCollectionByEntityId(collectionEntityId)
            );
            return collection;
        });
    }

    public async joinCollectionByCode(
        joinCode: string,
        organisationId: OrganisationId
    ) {
        return this.collectionRepository.transaction(async (tx) => {
            const collectionEntityId = this.exists(
                await tx.getCollectionByJoinCode(joinCode)
            );

            await tx.setOrganisationCollectionViewer(
                organisationId,
                collectionEntityId,
                { allowDowngrade: false }
            );

            return collectionEntityId;
        });
    }

    public async updateCollectionMetadata(
        collectionEntityId: CollectionEntityId,
        data: Marketplace.Collection.EditableCollectionProperties
    ) {
        return this.reduce(
            collectionEntityId,
            async (tx, draftState, eventBuffer) => {
                const updatedCollection =
                    await tx.collectionRepository.updateCollectionData(
                        draftState.versionId,
                        data
                    );

                if (updatedCollection === null) {
                    throw new Error('Failed to update collection metadata');
                }

                eventBuffer.next({
                    event: 'collection:update',
                    data: updatedCollection,
                    collectionEntityId,
                });

                return updatedCollection;
            }
        );
    }

    public async saveDraftState(collectionEntityId: CollectionEntityId) {
        return this.reduce(
            collectionEntityId,
            async (tx, draftState, eventBuffer) => {
                const data =
                    await tx.collectionRepository.saveDraftState(
                        collectionEntityId
                    );

                const elements = await tx.getElementsOfCollectionVersion(
                    data.versionId,
                    { allowDraftState: false }
                );

                eventBuffer.next({
                    event: 'collection:update',
                    data,
                    collectionEntityId,
                });

                eventBuffer.next({
                    event: 'collection:refresh-data',
                    data: {
                        draftElements: elements,
                        publishedElements: elements,
                        publishedCollection: data,
                    },
                    collectionEntityId,
                });

                return data;
            }
        );
    }

    public async revertDraftState(collectionEntityId: CollectionEntityId) {
        return this.reduce(
            collectionEntityId,
            async (tx, draftState, eventBuffer) => {
                await this.collectionRepository.revertDraftState(
                    collectionEntityId
                );

                const latestCollectionVersion = tx.exists(
                    await tx.collectionRepository.getLatestCollectionByEntityId(
                        collectionEntityId,
                        { allowDraftState: true }
                    )
                );

                const elements = await tx.getElementsOfCollectionVersion(
                    latestCollectionVersion.versionId,
                    { allowDraftState: false }
                );

                eventBuffer.next({
                    event: 'collection:update',
                    data: latestCollectionVersion,
                    collectionEntityId,
                });

                eventBuffer.next({
                    event: 'collection:refresh-data',
                    data: {
                        draftElements: elements,
                        publishedElements: elements,
                    },
                    collectionEntityId,
                });

                return latestCollectionVersion;
            }
        );
    }

    public async addCollectionDependency(
        data: {
            importTo: CollectionEntityId;
            importFrom: CollectionVersionId;
        },
        opts: {
            throwOnDuplicate: boolean;
        } = {
            throwOnDuplicate: true,
        }
    ) {
        return this.reduce(
            data.importTo,
            async (tx, draftState, eventBuffer) => {
                const importFromCollection = tx.exists(
                    await tx.collectionRepository.getCollectionByVersionId(
                        data.importFrom
                    )
                );

                // TODO: Check if dependency can be added!

                if (importFromCollection.draftState) {
                    throw new Error(
                        `Collection version with id ${data.importFrom} is in draft state and can not be imported`
                    );
                }

                const existingDependencies = await tx.getCollectionDependencies(
                    draftState.versionId
                );

                const collectionDependencyExists = existingDependencies.some(
                    (dep) => dep.entityId === importFromCollection.entityId
                );

                if (collectionDependencyExists) {
                    if (opts.throwOnDuplicate) {
                        throw new Error(
                            'This collection already depends on a version of the imported collection. Please remove the existing dependency before adding a new one.'
                        );
                    }
                } else {
                    await tx.collectionRepository.addCollectionVersionDependency(
                        draftState.versionId,
                        importFromCollection.versionId
                    );

                    eventBuffer.next({
                        event: 'dependency:change',
                        data: importFromCollection.versionId,
                        collectionEntityId: data.importTo,
                    });
                }

                const newlyImportedElements = tx.exists(
                    await tx.collectionRepository.getElementsOfCollectionVersion(
                        importFromCollection.versionId
                    )
                );

                return {
                    collection: importFromCollection,
                    elements: newlyImportedElements,
                    newCollectionVersion: draftState,
                };
            }
        );
    }

    public async upgradeCollectionDependency(data: {
        upgradeIn: CollectionEntityId;
        upgradeTo: CollectionVersionId;
        acceptedElementChanges: ElementVersionId[];
    }) {
        return this.reduce(
            data.upgradeIn,
            async (tx, draftState, eventBuffer) => {
                const upgradeToCollection = tx.exists(
                    await tx.collectionRepository.getCollectionByVersionId(
                        data.upgradeTo
                    )
                );

                // Only allow upgrading if we already depend on the collection
                const existingDependencies = await tx.getCollectionDependencies(
                    draftState.versionId
                );
                const existingCollectionDependency = existingDependencies.find(
                    (dep) => dep.entityId === upgradeToCollection.entityId
                );
                if (!existingCollectionDependency) {
                    throw new Error(
                        'Cannot upgrade collection dependency, because the collection does not have an existing dependency on the provided collection entity.'
                    );
                }

                const oldCollectionVersionElements =
                    await tx.getElementsOfCollectionVersion(
                        existingCollectionDependency.versionId,
                        { allowDraftState: false }
                    );
                const oldDirectElements = gatherAllDirectCollectionElements(
                    oldCollectionVersionElements
                );

                const newCollectionVersionElements =
                    await tx.getElementsOfCollectionVersion(
                        upgradeToCollection.versionId,
                        {
                            allowDraftState: false,
                        }
                    );
                const newDirectElements = gatherAllDirectCollectionElements(
                    newCollectionVersionElements
                );

                const changesBetweenVersions = getCollectionElementDiff(
                    oldDirectElements,
                    newDirectElements
                );

                // Fetch, which elements of our Collection depend on the collection we want to upgrade
                const dependingElements =
                    await tx.getDependingElementsForCollection({
                        depender: draftState.versionId,
                        dependency: existingCollectionDependency.versionId,
                    });

                const changedDependingElements = dependingElements.filter(
                    (de) =>
                        changesBetweenVersions.some(
                            (change) => change.old?.versionId === de.versionId
                        )
                );

                // Check if the provided acceptedElementDeletions actually account for all depending elements
                if (
                    !changedDependingElements.every((ed) =>
                        data.acceptedElementChanges.includes(ed.versionId)
                    )
                ) {
                    throw new Error(
                        'Not all depending elements are accounted for in the accepted element deletions.'
                    );
                }

                await Promise.all(
                    dependingElements.map(async (dependingElement) => {
                        const dependencies =
                            await tx.getDependenciesOfElement(dependingElement);
                        const dependencyCheck = getDependencyChecker(
                            dependingElement.content.type
                        );
                        if (!dependencyCheck) {
                            if (dependencies.length > 0) {
                                throw new Error(
                                    `Element with type ${dependingElement.content.type} has dependencies but no dependency checker is implemented for this type.`
                                );
                            }
                            return;
                        }

                        const newContent = replaceDependencies(
                            dependingElement.content,
                            dependencies.map((d) => ({
                                old: d.versionId,
                                new:
                                    newCollectionVersionElements.direct.find(
                                        (f) => f.entityId === d.entityId
                                    )?.versionId ?? null,
                            }))
                        );

                        await tx.updateElement(
                            dependingElement.entityId,
                            cloneDeepMutable(newContent)
                        );
                    })
                );

                // Remove the mapping to the old collection version dependency
                await tx.collectionRepository.removeCollectionVersionDependency(
                    draftState.versionId,
                    existingCollectionDependency.versionId
                );

                // Add a mapping to the new collection version dependency
                await tx.collectionRepository.addCollectionVersionDependency(
                    draftState.versionId,
                    data.upgradeTo
                );

                eventBuffer.next({
                    collectionEntityId: data.upgradeIn,
                    event: 'dependency:change',
                    data: upgradeToCollection.versionId,
                });

                return {
                    collection: upgradeToCollection,
                    elements: [], // TODO: ,
                    newCollectionVersion: draftState,
                };
            }
        );
    }

    public async removeCollectionDependency(data: {
        removeFrom: CollectionEntityId;
        dependencyEntityId: CollectionVersionId;
    }): Promise<{
        newCollection: CollectionVersion | null;
        blockingElements: TemplateVersion[];
    }> {
        return this.reduce(
            data.removeFrom,
            async (tx, draftState, eventBuffer) => {
                const dependingElements =
                    await tx.getDependingElementsForCollection({
                        depender: draftState.versionId,
                        dependency: data.dependencyEntityId,
                    });

                if (dependingElements.length > 0) {
                    console.warn(
                        `Trying to remove dependency ${data.dependencyEntityId} from collection ${data.removeFrom}, but there are still elements depending on this dependency. Depending elements: ${dependingElements.map((de) => de.entityId).join(', ')}`
                    );
                    return {
                        blockingElements: dependingElements,
                        newCollection: null,
                    };
                }

                await tx.collectionRepository.removeCollectionVersionDependency(
                    draftState.versionId,
                    data.dependencyEntityId
                );

                eventBuffer.next({
                    collectionEntityId: data.removeFrom,
                    event: 'dependency:change',
                    data: data.dependencyEntityId,
                });

                return {
                    newCollection: draftState,
                    blockingElements: [],
                };
            }
        );
    }

    public async createExerciseObjects(
        collectionEntityId: CollectionEntityId,
        contents: TemplateVersionContent[]
    ) {
        return this.reduce(
            collectionEntityId,
            async (tx, draftState, eventBuffer) => {
                const results: TemplateVersion[] = [];

                await Promise.all(
                    contents.map(async (content) => {
                        const result = this.exists(
                            await tx.collectionRepository.createElementVersion({
                                version: 1,
                                content,
                            })
                        );

                        await tx.collectionRepository.attachElementToCollectionVersion(
                            result.versionId,
                            draftState.versionId
                        );

                        eventBuffer.next({
                            event: 'element:create',
                            data: result,
                            collectionEntityId,
                        });
                        results.push(result);
                    })
                );

                return {
                    newSetVersionId: draftState.versionId,
                    results,
                };
            }
        );
    }

    public async createUploadedImage(
        collectionEntityId: CollectionEntityId,
        content: UploadedImageUpload
    ) {
        return this.reduce(
            collectionEntityId,
            async (tx, draftState, eventBuffer) => {
                let metadata;
                try {
                    metadata = (await validateImage(content.file)).metadata;
                } catch (e: unknown) {
                    if (e instanceof ImageValidationError) {
                        throw new ApiError(e.message);
                    }
                    throw e;
                }
                const actualContent = {
                    id: content.id,
                    type: 'uploadedImage',
                    name: content.name,
                    secret: crypto.randomBytes(32).toString('hex'),
                    aspectRatio: metadata.width / metadata.height,
                } satisfies UploadedImage;

                const result = this.exists(
                    await tx.collectionRepository.createElementVersion({
                        version: 1,
                        content: actualContent,
                    })
                );

                const key = getKeyForUploadedImage(result.entityId);
                await this.s3Service.uploadFile(key, content.file);

                await tx.collectionRepository.attachElementToCollectionVersion(
                    result.versionId,
                    draftState.versionId
                );

                eventBuffer.next({
                    event: 'element:create',
                    data: result,
                    collectionEntityId,
                });

                return {
                    newSetVersionId: draftState.versionId,
                    result,
                };
            }
        );
    }

    /**
     * This function is used for the integration of the marketplace into exercises,
     * where we need to resolve the structure of a collection
     * (direct, imports, and references) to be able to manage and remove elements
     */
    public async getCollectionVersionStructure(
        collectionVersionId: CollectionVersionId
    ): Promise<
        (typeof Marketplace.Collection.GetElementStructureOfCollectionVersion.Response)['result']
    > {
        const collection =
            await this.getCollectionVersionById(collectionVersionId);
        if (!collection) {
            throw new Error(
                `Collection version with id ${collectionVersionId} not found`
            );
        }
        // We do not allow draft state here, since we also do not allow draft state in an exercise
        const elements = await this.getElementsOfCollectionVersion(
            collectionVersionId,
            { allowDraftState: false }
        );

        return {
            title: collection.title,
            version: collection.version,
            direct: elements.direct.map((e) => ({
                versionId: e.versionId,
                entityId: e.entityId,
            })),
            imported: elements.imported.map((i) => ({
                collection: {
                    versionId: i.collection.versionId,
                    entityId: i.collection.entityId,
                },
                elements: i.elements.map((e) => ({
                    versionId: e.versionId,
                    entityId: e.entityId,
                })),
            })),
            references: elements.references.map((r) => ({
                collection: {
                    versionId: r.collection.versionId,
                    entityId: r.collection.entityId,
                },
                elements: r.elements.map((e) => ({
                    versionId: e.versionId,
                    entityId: e.entityId,
                })),
            })),
        };
    }

    public async getLatestCollectionsForUser(
        user: SessionInformation,
        opts: { includeDraftState: boolean; archived?: boolean }
    ): Promise<ExtendedCollectionVersion[]> {
        const organisations =
            await this.organisationService.getOrganisationsForUser(user);

        return extendedCollectionVersionReducer(
            (
                await Promise.all(
                    organisations.map(async (organisation) =>
                        this.collectionRepository.getLatestCollectionsForOrganisation(
                            organisation.id,
                            {
                                allowDraftState: opts.includeDraftState,
                                archived: opts.archived,
                            }
                        )
                    )
                )
            ).flat()
        );
    }

    public async getLatestPublicCollections(): Promise<
        ExtendedCollectionVersion[]
    > {
        return this.collectionRepository.getLatestPublicCollections();
    }

    public async getLatestUsableCollections(
        user: SessionInformation
    ): Promise<ExtendedCollectionVersion[]> {
        const userCollections = await this.getLatestCollectionsForUser(user, {
            includeDraftState: false,
            archived: false,
        });

        const publicCollections =
            await this.collectionRepository.getLatestPublicCollections();

        return extendedCollectionVersionReducer([
            ...userCollections,
            ...publicCollections.filter(
                (publicCollection) =>
                    !userCollections.some(
                        (userCollection) =>
                            userCollection.entityId ===
                            publicCollection.entityId
                    )
            ),
        ]);
    }

    public async getLatestCollectionsForOrganisation(
        organisationId: OrganisationId,
        user: SessionInformation
    ) {
        const userOrgs =
            await this.organisationService.getOrganisationsForUser(user);
        if (!userOrgs.some((org) => org.id === organisationId)) {
            throw new Error(
                `User does not belong to organisation with id ${organisationId}`
            );
        }

        return this.collectionRepository.getLatestCollectionsForOrganisation(
            organisationId,
            { allowDraftState: true }
        );
    }

    public async getLatestCollectionById(
        collectionEntityId: CollectionEntityId,
        opts: { draftState: boolean }
    ): Promise<CollectionVersion | null> {
        return this.collectionRepository.getLatestCollectionByEntityId(
            collectionEntityId,
            { allowDraftState: opts.draftState }
        );
    }

    public async getCollectionVersionById(
        collectionVersionId: CollectionVersionId
    ) {
        return this.collectionRepository.getCollectionByVersionId(
            collectionVersionId
        );
    }

    public async getCollectionDependencies(
        collectionVersionId: CollectionVersionId
    ) {
        return (
            await this.collectionRepository.getCollectionVersionDirectDependencies(
                collectionVersionId
            )
        ).map((dependency) => ({
            entityId: dependency.collectionEntityId,
            versionId: dependency.collectionVersionId,
        }));
    }

    public async getLatestDraftElementsOfCollection(
        entity: CollectionEntityId
    ): Promise<CollectionElements> {
        const latestConnection = this.exists(
            await this.collectionRepository.getLatestCollectionByEntityId(
                entity,
                { allowDraftState: true }
            )
        );

        const elements = await this.getElementsOfCollectionVersion(
            latestConnection.versionId,
            {
                allowDraftState: true,
            }
        );

        return elements;
    }

    /**
     * Finds all direct AND TRANSITIVE elements being used inside a collection.
     *
     * useful for resolving dependencies of lower-level collections in collections or exercises in collections,
     * where we do not want to show the user all dependencies, but still need to know about them.
     */
    private async getUsedElementsDeep(
        elements: TemplateVersion[],
        ignoreCollections: CollectionEntityId[]
    ): Promise<CollectionElementsSingle[]> {
        const foundElements: {
            [collectionVersionId: CollectionEntityId]: {
                collection: CollectionVersion;
                elements: TemplateVersion[];
            };
        } = {};

        await Promise.all(
            elements.map(async (element) => {
                const elementVersions = getElementDependencies(element.content);

                const foundSubElements: TemplateVersion[] = (
                    await Promise.all(
                        elementVersions.map(async (m) =>
                            this.collectionRepository.getElementVersionByVersionId(
                                m
                            )
                        )
                    )
                ).filter((f) => f !== null);

                await Promise.all(
                    foundSubElements.map(async (foundSubElement) => {
                        const collection =
                            await this.collectionRepository.getLatestCollectionOfElementEntity(
                                foundSubElement.entityId
                            );

                        if (collection === null) {
                            console.warn(
                                'Collection for Element not found in getUsedElementsDeep',
                                { element: foundSubElement }
                            );
                            return;
                        }

                        foundElements[collection.entityId] ??= {
                            collection: this.exists(collection),
                            elements: [],
                        };

                        foundElements[collection.entityId]!.elements.push(
                            foundSubElement
                        );
                    })
                );

                const deeperResults = await this.getUsedElementsDeep(
                    foundSubElements,
                    ignoreCollections
                );

                for (const deeperResult of deeperResults) {
                    foundElements[deeperResult.collection.entityId] ??= {
                        collection: deeperResult.collection,
                        elements: [],
                    };
                    // TODO: @Quixelation, we need deduplication
                    foundElements[
                        deeperResult.collection.entityId
                    ]!.elements.push(...deeperResult.elements);
                }
            })
        );

        for (const ignoredCollection of ignoreCollections) {
            delete foundElements[ignoredCollection];
        }

        return Object.values(foundElements);
    }

    public async getDirectDependencyElements(
        collectionVersionId: CollectionVersionId
    ): Promise<CollectionElementsSingle[]> {
        const dependencies =
            await this.collectionRepository.getCollectionVersionDirectDependencies(
                collectionVersionId
            );

        const elements: CollectionElementsSingle[] = [];

        await Promise.all(
            dependencies.map(async (dependency) => {
                const collection = this.exists(
                    await this.collectionRepository.getCollectionByVersionId(
                        dependency.collectionVersionId
                    )
                );
                const elementsOfDependency =
                    await this.collectionRepository.getElementsOfCollectionVersion(
                        dependency.collectionVersionId
                    );
                elements.push({
                    collection,
                    elements: elementsOfDependency,
                });
            })
        );

        return elements;
    }

    public async getElementsOfCollectionVersion(
        collectionVersionId: CollectionVersionId,
        opts: {
            allowDraftState: boolean;
        }
    ): Promise<CollectionElements> {
        const baseCollection = this.exists(
            await this.collectionRepository.getCollectionByVersionId(
                collectionVersionId
            )
        );

        if (baseCollection.draftState && !opts.allowDraftState) {
            throw new Error(
                'Collection version is in draft state and allowDraftState is set to false'
            );
        }

        const directCollectionElements =
            await this.collectionRepository.getElementsOfCollectionVersion(
                collectionVersionId
            );

        const directDependencyElements =
            await this.getDirectDependencyElements(collectionVersionId);

        const furtherElementReferences = await this.getUsedElementsDeep(
            directDependencyElements.flatMap((m) => m.elements),
            [
                baseCollection.entityId,
                ...directDependencyElements.flatMap(
                    (m) => m.collection.entityId
                ),
            ]
        );

        return cloneDeepMutable({
            direct: directCollectionElements,
            imported: directDependencyElements,
            references: furtherElementReferences,
        });
    }

    public async archiveCollection(
        collectionEntityId: CollectionEntityId,
        unarchive = false
    ) {
        const result = this.exists(
            await this.collectionRepository.archiveCollection(
                collectionEntityId,
                unarchive
            )
        );
        const latestCollectionVersion = result.reduce((latest, current) => {
            if (!latest) {
                return current;
            }
            if (current.version > latest.version) {
                return current;
            }
            return latest;
        }, result[0]);

        if (!latestCollectionVersion) {
            throw new Error('Failed to archive/unarchive collection');
        }

        this.eventSubject.next({
            event: 'collection:update',
            data: latestCollectionVersion,
            collectionEntityId,
        });

        return result;
    }

    public async getExerciseElementObjectVersions(entityId: ElementEntityId) {
        return this.collectionRepository.getElementVersions(entityId);
    }

    private async isElementInLatestCollectionVersion(
        elementEntityId: ElementEntityId
    ): Promise<[boolean, CollectionVersion]> {
        const latestContainingCollection = this.exists(
            await this.collectionRepository.getLatestCollectionOfElementEntity(
                elementEntityId
            )
        );
        const latestVersionOfContainingCollection = this.exists(
            await this.collectionRepository.getLatestCollectionByEntityId(
                latestContainingCollection.entityId,
                { allowDraftState: true }
            )
        );

        if (
            latestVersionOfContainingCollection.versionId !==
            latestContainingCollection.versionId
        ) {
            return [false, latestVersionOfContainingCollection];
        }

        return [true, latestVersionOfContainingCollection];
    }

    public async getUploadedImage(
        elementVersionId: ElementVersionId,
        secret: string
    ) {
        const elementVersion =
            await this.collectionRepository.getElementVersionByVersionId(
                elementVersionId
            );
        if (elementVersion?.content.type !== 'uploadedImage') {
            throw new PermissionDeniedError();
        }
        if (elementVersion.content.secret !== secret) {
            throw new PermissionDeniedError();
        }
        try {
            return (await this.s3Service.getFile(
                getKeyForUploadedImage(elementVersion.entityId)
            ))!;
        } catch (error: unknown) {
            if (error instanceof NoSuchKey) {
                throw new PermissionDeniedError();
            }
            throw error;
        }
    }

    public async updateElement(
        entityId: ElementEntityId,
        content: TemplateVersionContent,
        resolutionStrategy?: Marketplace.Element.EditConflictResolution
    ) {
        return this.transaction(async (tx) => {
            const eventBuffer = tx.newDeferredEventBuffer();

            // We can only update an element if its present in the lastest collection version
            const [
                elementIsInLatestCollectionVersion,
                latestContainingCollection,
            ] = await tx.isElementInLatestCollectionVersion(entityId);

            if (!elementIsInLatestCollectionVersion) {
                throw new Error(
                    `Element with id ${entityId} does not exist in the latest version of the containing collection and can therefore not be updated.`
                );
            }

            // create a new draft state to apply the changes to
            const [draftState, createdNewDraftState] =
                await tx.collectionRepository.getOrCreateDraftStateCollectionVersion(
                    latestContainingCollection.entityId
                );
            if (createdNewDraftState) {
                eventBuffer.next({
                    event: 'collection:update',
                    data: draftState,
                    collectionEntityId: latestContainingCollection.entityId,
                });
            }

            const latestElementVersion = this.exists(
                await tx.collectionRepository.getLatestElementVersion(entityId)
            );

            let newElementVersion: TemplateVersion;

            // Check if we have other elements in this collection, which
            // depend on the element we want to update.
            // If we do, check if we have accounted for them in the resolutionStrategy
            const dependingElements = await tx.getDependingElements(
                latestElementVersion,
                draftState.versionId
            );
            if (dependingElements.length > 0) {
                if (!resolutionStrategy) {
                    throw new Error(
                        'depending elements exist, but no resolution strategy provided'
                    );
                } else if (
                    !dependingElements.every((de) =>
                        resolutionStrategy.affectingElementIds.includes(
                            de.versionId
                        )
                    )
                ) {
                    throw new Error(
                        'the provided resolution strategy does not account for all depending elements.'
                    );
                }
            }

            const elementMapping =
                await tx.collectionRepository.getElementCollectionMapping(
                    latestElementVersion.versionId,
                    draftState.versionId
                );

            if (resolutionStrategy?.strategy === 'createCopy') {
                const duplicatedElement = await tx.createExerciseObjects(
                    latestContainingCollection.entityId,
                    [content]
                );
                newElementVersion = tx.exists(duplicatedElement.results[0]);
            } else if (elementMapping.isBaseReference === true) {
                // just overwrite the already mapped element
                // if it is the base reference in the current draftstate
                // and therefore not referenced by any other collection version
                newElementVersion = tx.exists(
                    await this.collectionRepository.updateElementContent(
                        latestElementVersion.versionId,
                        content
                    )
                );
            } else {
                // we only have a secondary reference
                // we need to create a new copy of the element
                // and switch the reference from the old element to the new one in the collection mapping

                newElementVersion = tx.exists(
                    await tx.collectionRepository.createElementVersion({
                        content,
                        version: latestElementVersion.version + 1,
                        entityId,
                    })
                );

                // This function automatically unmaps the old reference
                // we dont need to care about removing the old element from the collection,
                // because it is not mapped as base reference and therefore
                // belongs to a different collection version
                await tx.collectionRepository.attachElementToCollectionVersion(
                    newElementVersion.versionId,
                    draftState.versionId
                );
            }

            // If cascade was chosen as a resolution strategy, we need to update all depending elements
            if (resolutionStrategy?.strategy === 'cascadeChanges') {
                await Promise.all(
                    dependingElements.map(async (dependingElement) => {
                        const newContent = JSON.parse(
                            JSON.stringify(dependingElement.content).replaceAll(
                                latestElementVersion.versionId,
                                newElementVersion.versionId
                            )
                        );
                        await tx.updateElement(
                            dependingElement.entityId,
                            newContent,
                            resolutionStrategy
                        );
                    })
                );
            }

            eventBuffer.next({
                event: 'element:update',
                data: newElementVersion,
                collectionEntityId: draftState.entityId,
            });

            eventBuffer.flush();

            return {
                newSetVersionId: draftState.versionId,
                newElement: newElementVersion,
            };
        });
    }

    /**
     * Finds all directly AND TRANSITIVELY referenced element versions in the content of an element
     */
    private async getDependenciesOfElement(
        element: TemplateVersion,
        opts: { transitive?: boolean } = { transitive: true }
    ): Promise<TemplateVersion[]> {
        const directElementReferences = (
            await Promise.all(
                getElementDependencies(element.content).map(
                    async (elementVersionId) =>
                        this.collectionRepository.getElementVersionByVersionId(
                            elementVersionId
                        )
                )
            )
        ).filter((elem) => elem !== null);

        const transitiveElementReferences = (
            opts.transitive === true
                ? await Promise.all(
                      directElementReferences.map(async (directReference) =>
                          this.getDependenciesOfElement(directReference)
                      )
                  )
                : []
        ).flat();

        return [...directElementReferences, ...transitiveElementReferences];
    }

    public async deleteElementFromCollection(
        elementEntityId: ElementEntityId,
        collectionEntityId: CollectionEntityId,
        acceptedCascadingDeletions: ElementVersionId[] = []
    ): Promise<typeof Marketplace.Element.Delete.Response> {
        const collection = this.exists(
            await this.getLatestCollectionById(collectionEntityId, {
                draftState: true,
            })
        );

        return this.reduce(
            collection.entityId,
            async (tx, draftState, eventBuffer) => {
                // we need a collectionEntityId as a parameter for the function for this.reducer,
                // but we only want to allow deletion if the element is actually part of said collection
                const containingSet = tx.exists(
                    await tx.collectionRepository.getLatestCollectionOfElementEntity(
                        elementEntityId
                    )
                );
                if (containingSet.entityId !== collection.entityId) {
                    throw new Error(
                        'Element to be deleted is not part of provided collection.'
                    );
                }

                const [elementIsInLatestCollectionVersion] =
                    await this.isElementInLatestCollectionVersion(
                        elementEntityId
                    );

                if (!elementIsInLatestCollectionVersion) {
                    throw new Error(
                        `Element with id ${elementEntityId} does not exist in the latest version of the containing collection and can therefore not be deleted.`
                    );
                }

                const latestElementVersion = tx.exists(
                    await tx.collectionRepository.getLatestElementVersion(
                        elementEntityId
                    )
                );

                // We want to fail the deletion if the element we want to delete is being referenced by other elements
                // that have not been picked up by the frontend and as such not been shown to the user
                //
                // (possible reason: the collection was updated AFTER the frontend fetched the data for
                // the deletion dialog and BEFORE the user confirmed the deletion
                const dependingElements = await tx.getDependingElements(
                    latestElementVersion,
                    draftState.versionId
                );
                if (
                    dependingElements.some(
                        (de) =>
                            !acceptedCascadingDeletions.includes(de.versionId)
                    )
                ) {
                    return {
                        newSetVersionId: null,
                        requiresConfirmation: dependingElements,
                    };
                }

                const elementMapping =
                    await tx.collectionRepository.getElementCollectionMapping(
                        latestElementVersion.versionId,
                        draftState.versionId
                    );

                if (elementMapping.isBaseReference === true) {
                    // just delete the element, when it's the only reference in the current draftstate
                    // (no other collection version references this element version)
                    await tx.collectionRepository.deleteElementVersion(
                        latestElementVersion
                    );
                } else {
                    // unmap the reference to the element since it is not the base reference
                    // and therefore belongs to a different collection version
                    await tx.collectionRepository.unmapElementFromCollection(
                        elementEntityId,
                        draftState.versionId
                    );
                }

                if (dependingElements.length > 0) {
                    await tx.removeReferenceFromElements(
                        // We are able to use the latest version here,
                        // bc we are only working inside the same collection
                        // and all elements should always be using the same,
                        // latest version of the referenced element
                        latestElementVersion.versionId,
                        dependingElements.map((de) => de.versionId)
                    );
                }

                if (latestElementVersion.content.type === 'uploadedImage') {
                    // For uploaded images, we want to replace the uploaded S3 file with a placeholder
                    await this.handleDeletedUploadedImageElement(
                        latestElementVersion as TypedTemplateVersion<UploadedImage>
                    );
                }

                eventBuffer.next({
                    event: 'element:delete',
                    data: {
                        entityId: elementEntityId,
                    },
                    collectionEntityId: containingSet.entityId,
                });

                eventBuffer.flush();

                return {
                    newSetVersionId: draftState.versionId,
                    requiresConfirmation: [],
                };
            }
        );
    }

    public async handleDeletedUploadedImageElement(
        uploadedImageVersion: TypedTemplateVersion<UploadedImage>
    ) {
        const key = getKeyForUploadedImage(uploadedImageVersion.entityId);
        await this.s3Service.deleteFile(key);

        // Get placeholder and scale it to same aspect ratio as the original image
        const buffer = await fs.readFile(
            '../frontend/src/assets/deleted-placeholder.svg'
        );
        const height = 500;
        const width = Math.round(
            height * uploadedImageVersion.content.aspectRatio
        );
        const newBuffer = await new sharp(buffer)
            .resize({
                fit: 'contain',
                width,
                height,
            })
            .toBuffer();

        await this.s3Service.uploadFile(key, newBuffer);
    }

    public async restoreDeletedElementVersion(
        collectionEntityId: CollectionEntityId,
        elementVersionId: ElementVersionId
    ) {
        return this.reduce(
            collectionEntityId,
            async (tx, draftState, eventBuffer) => {
                await tx.collectionRepository.attachElementToCollectionVersion(
                    elementVersionId,
                    draftState.versionId,
                    false
                );
                const element = tx.exists(
                    await tx.collectionRepository.getElementVersionByVersionId(
                        elementVersionId
                    )
                );
                eventBuffer.next({
                    event: 'element:create',
                    data: element,
                    collectionEntityId,
                });
                return {
                    newCollectionVersion: draftState,
                    restoredElement: element,
                };
            }
        );
    }

    /**
     * INFO: Should only be used for deleting references inside the same collection
     *
     * This removes a reference/dependency (Element Version Id)
     * from the content of all provided elements
     */
    private async removeReferenceFromElements(
        removeElementVersionId: ElementVersionId,
        containingElements: ElementVersionId[]
    ) {
        return this.transaction(async (tx) => {
            await Promise.all(
                containingElements.map(async (containingElement) => {
                    const containingElementData = this.exists(
                        await tx.collectionRepository.getElementVersionByVersionId(
                            containingElement
                        )
                    );
                    const newContent = replaceDependencies(
                        containingElementData.content,
                        [{ old: removeElementVersionId, new: null }]
                    );
                    await tx.updateElement(
                        containingElementData.entityId,
                        cloneDeepMutable(newContent)
                    );
                })
            );
        });
    }

    /**
     * Fetches all elements inside a collection which depend on the given element
     *
     * CAN INCLUDES TRANSITIVE (OPTION)
     */
    public async getDependingElements(
        element: VersionedElementPartial,
        collectionVersionId: CollectionVersionId,
        opts: { includeTransitive?: boolean } = { includeTransitive: true }
    ) {
        const elementsInCollection =
            await this.collectionRepository.getElementsOfCollectionVersion(
                collectionVersionId
            );

        // TODO: @Quixelation - check if circular dependencies can cause performance issues here
        const dependingElements = (
            await Promise.all(
                elementsInCollection.map(async (collectionElement) => ({
                    element: collectionElement,
                    dependsOn: await this.getDependenciesOfElement(
                        collectionElement,
                        {
                            transitive: opts.includeTransitive,
                        }
                    ),
                }))
            )
        )
            .filter((f) =>
                f.dependsOn.some(
                    (dependency) => dependency.entityId === element.entityId
                )
            )
            .map((m) => m.element);

        return dependingElements;
    }

    /**
     * Fetches all elements inside a collection which depend on any of the elements of a given collection
     *
     * This is useful for finding elements which depend on an imported collection.
     *
     * does NOT include transitive dependencies - only the main depending element
     */
    public async getDependingElementsForCollection(data: {
        depender: CollectionVersionId;
        dependency: CollectionVersionId;
    }) {
        const elementsInDependency = await this.getElementsOfCollectionVersion(
            data.dependency,
            {
                // dependencies should never be draft states
                allowDraftState: false,
            }
        );

        const dependingElements: TemplateVersion[] = [];
        await Promise.all(
            elementsInDependency.direct.map(async (dependencyElement) => {
                const dependencies = await this.getDependingElements(
                    dependencyElement,
                    data.depender,
                    { includeTransitive: false }
                );
                dependingElements.push(...dependencies);
            })
        );

        return dependingElements.reduce<TemplateVersion[]>(
            (uniqueDependingElements, current) => {
                if (
                    !uniqueDependingElements.some(
                        (elem) => elem.versionId === current.versionId
                    )
                ) {
                    uniqueDependingElements.push(current);
                }
                return uniqueDependingElements;
            },
            []
        );
    }

    public async makeCollectionPublic(collectionEntityId: CollectionEntityId) {
        const data = await this.collectionRepository.setCollectionVisibility(
            collectionEntityId,
            'public'
        );

        this.eventSubject.next({
            event: 'collection:update',
            data,
            collectionEntityId,
        });

        return data;
    }

    public isPublicVisibility(visibility: CollectionVisibility): boolean {
        const generallyPublicVisibilities: CollectionVisibility[] = [
            'public',
            'embedded',
        ];

        return generallyPublicVisibilities.includes(visibility);
    }

    public async isCollectionPublic(collectionEntityId: CollectionEntityId) {
        const collection =
            await this.collectionRepository.getLatestCollectionByEntityId(
                collectionEntityId,
                { allowDraftState: true }
            );

        if (!collection) {
            throw new Error(
                `Collection with entityId ${collectionEntityId} not found`
            );
        }

        return this.isPublicVisibility(collection.visibility);
    }

    public async duplicateElementVersion(
        elementVersionId: ElementVersionId,
        targetCollectionEntity: CollectionEntityId,
        isExternalCopy: boolean
    ) {
        return this.reduce(
            targetCollectionEntity,
            async (tx, draftState, eventBuffer) => {
                const sourceElement = this.exists(
                    await tx.collectionRepository.getElementVersionByVersionId(
                        elementVersionId
                    )
                );

                // If we copy this Element into a different collection, we want to make sure, that all the dependencies
                // are also copied over.
                const dependencyIds = isExternalCopy
                    ? getElementDependencies(sourceElement.content)
                    : [];

                const collectionsToImport = await Promise.all(
                    dependencyIds.map(async (dependencyId) =>
                        tx.transaction(async (tx2) => {
                            const element = this.exists(
                                await tx2.collectionRepository.getElementVersionByVersionId(
                                    dependencyId
                                )
                            );

                            const containingCollection = this.exists(
                                await tx2.collectionRepository.getLatestCollectionOfElementEntity(
                                    element.entityId
                                )
                            );

                            const collectionIsSelf =
                                containingCollection.entityId ===
                                targetCollectionEntity;

                            if (collectionIsSelf) return null;

                            return containingCollection.versionId;
                        })
                    )
                );

                await Promise.all(
                    // new Set to avoid duplicate imports in case multiple dependencies belong to the same collection
                    //
                    // and we most certainly dont need duplicate imports because drizzle and co
                    // do weird things here that i neither have the time nor the nerve to debug.
                    // This is also why this is a seperate Promise.all and not directly integrated
                    // into the Promise.all from collectionsToImport.
                    //
                    // We NEED to filter out duplicates.
                    [
                        ...new Set(
                            collectionsToImport.filter(
                                (c): c is CollectionVersionId => c !== null
                            )
                        ),
                    ].map(async (collectionVersionId) => {
                        await tx.addCollectionDependency(
                            {
                                importTo: targetCollectionEntity,
                                importFrom: collectionVersionId,
                            },
                            { throwOnDuplicate: false }
                        );
                    })
                );

                const content = cloneDeepMutable(sourceElement.content);
                if (!isExternalCopy) {
                    if (content.type === 'vehicleTemplate') {
                        content.vehicleType = `Kopie von ${content.name}`;
                    } else {
                        content.name = `Kopie von ${content.name}`;
                    }
                }

                const duplicatedElement = this.exists(
                    await tx.collectionRepository.createElementVersion({
                        content,
                        version: 1,
                    })
                );

                await tx.collectionRepository.attachElementToCollectionVersion(
                    duplicatedElement.versionId,
                    draftState.versionId
                );

                eventBuffer.next({
                    event: 'element:create',
                    data: duplicatedElement,
                    collectionEntityId: targetCollectionEntity,
                });

                return {
                    duplicatedElement,
                    draftState,
                };
            }
        );
    }

    public async duplicateCollectionVersion(
        collectionVersionId: CollectionVersionId,
        targetOrganisationId: OrganisationId,
        newTitle: string
    ) {
        return this.collectionRepository.transaction(async (tx) => {
            const latestCollectionEntity =
                await tx.getCollectionByVersionId(collectionVersionId);

            if (!latestCollectionEntity) {
                throw new Error(
                    `No exercise element set found with entityId ${collectionVersionId}`
                );
            }

            const newCollection = await tx.createFirstCollectionVersion(
                {
                    title: newTitle,
                    description: latestCollectionEntity.description,
                },
                true
            );

            await tx.setOrganisationCollectionOwner(
                targetOrganisationId,
                newCollection.entityId
            );

            await tx.copyElementsBetweenCollections({
                source: {
                    versionId: collectionVersionId,
                    entityId: latestCollectionEntity.entityId,
                },
                target: newCollection,
            });

            await tx.copyDependenciesBetweenCollections({
                sourceVersion: collectionVersionId,
                targetVersion: newCollection.versionId,
            });

            await tx.saveDraftState(newCollection.entityId);

            return newCollection;
        });
    }

    private async getRelevantTransitiveDependenciesForElementVersion(
        element: TemplateVersion,
        collectionVersionId: CollectionVersionId
    ): Promise<TemplateVersion[]> {
        const elementDependencies =
            await this.getDependenciesOfElement(element);

        const relevantDependencies: {
            collection: CollectionVersionId;
            element: TemplateVersion;
        }[] = [];

        await Promise.all(
            elementDependencies.map(async (dependency) => {
                const collectionOfDependency =
                    await this.collectionRepository.getLatestCollectionOfElementEntity(
                        dependency.entityId
                    );
                if (!collectionOfDependency) {
                    console.warn(
                        `Could not find containing collection for element with id ${dependency.entityId} while checking dependencies for element version ${element.versionId}`
                    );
                    return;
                }
                if (collectionOfDependency.versionId === collectionVersionId) {
                    return;
                }
                relevantDependencies.push({
                    collection: collectionOfDependency.versionId,
                    element: dependency,
                });
            })
        );
        const transitiveRelevantDependencies = (
            await Promise.all(
                relevantDependencies.map(async (relevantDependency) =>
                    this.getRelevantTransitiveDependenciesForElementVersion(
                        relevantDependency.element,
                        relevantDependency.collection
                    ).then((subDependencies) =>
                        subDependencies.map((subDependency) => ({
                            collection: relevantDependency.collection,
                            element: subDependency,
                        }))
                    )
                )
            )
        ).flat();

        return [...relevantDependencies, ...transitiveRelevantDependencies].map(
            (dep) => dep.element
        );
    }

    public async upgradeAllElementStateVersionsToLatest(): Promise<number> {
        return this.collectionRepository.transaction(async (tx) => {
            const unsafeAllElements = await tx.UNSAFE_getAllElements();

            const allElementVersions: { [version: string]: TemplateVersion[] } =
                {};

            unsafeAllElements.forEach((element) => {
                allElementVersions[element.stateVersion.toString()] ??= [];
                allElementVersions[element.stateVersion.toString()]!.push(
                    element
                );
            });

            delete allElementVersions[currentStateVersion.toString()];

            if (Object.keys(allElementVersions).length > 1) {
                console.warn(
                    `There are multiple stateversions (excluding currentStateVersion) present in the element table. This should not happen and indicates a problem with the migration script.`
                );
                console.warn(
                    `The following stateversions (excluding currentStateVersion) are present: ${Object.keys(
                        allElementVersions
                    ).join(', ')}`
                );
            }

            let combinedAffectedElementCount = 0;

            const migrateStateVersion = async (
                currentElementVersion: number
            ) => {
                const allElementsOfStateVersion =
                    allElementVersions[currentElementVersion.toString()];

                if (
                    allElementsOfStateVersion === undefined ||
                    allElementsOfStateVersion.length === 0
                ) {
                    throw new Error(
                        `No elements to migrate found for state version ${currentElementVersion}`
                    );
                }

                let state = castDraft(
                    newExerciseState('123456' as ParticipantKey)
                );

                state = Object.assign(state, {
                    templates: allElementsOfStateVersion.reduce<{
                        [
                            T in ElementVersionId
                        ]: WritableDraft<TemplateVersionContent>;
                    }>((acc, element) => {
                        acc[element.versionId] = {
                            ...cloneDeepMutable(element.content),
                            entity: {
                                entityId: element.entityId,
                                versionId: element.versionId,
                                type: 'direct',
                            },
                        };
                        return acc;
                    }, {}),
                });

                const migratedState = applyMigrations(currentElementVersion, {
                    currentState: state,
                    history: undefined,
                });

                const affectedElementCount = await tx.UNSAFE_overwriteElements(
                    currentStateVersion,
                    Object.values(migratedState.currentState.templates).filter(
                        isMarketplaceElementContent
                    )
                );

                combinedAffectedElementCount += affectedElementCount;

                return affectedElementCount;
            };

            await Promise.all(
                Object.entries(allElementVersions).map(
                    async ([oldStateVersion]) =>
                        migrateStateVersion(
                            Number.parseInt(oldStateVersion, 10)
                        )
                )
            );

            const allMigratedElements = await tx.UNSAFE_getAllElements();

            const allMigratedElementStateVersions = new Set<number>();
            allMigratedElements.forEach((element) => {
                allMigratedElementStateVersions.add(element.stateVersion);
            });

            if (
                allMigratedElementStateVersions.size > 1 ||
                !allMigratedElementStateVersions.has(currentStateVersion)
            ) {
                throw new Error(
                    'More than one element state version or no current state version found after migration. This should not happen and indicates a problem with the migration script.'
                );
            }

            return combinedAffectedElementCount;
        });
    }
}
