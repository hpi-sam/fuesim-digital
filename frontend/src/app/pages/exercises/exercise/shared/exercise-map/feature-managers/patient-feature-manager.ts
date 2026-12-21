import { createSelector, type Store } from '@ngrx/store';
import {
    type UUID,
    type Patient,
    getPatientVisibleStatus,
    newUrlImageProperties,
} from 'fuesim-digital-shared';
import type { Feature, MapBrowserEvent } from 'ol';
import type OlMap from 'ol/Map';
import { Fill, Stroke } from 'ol/style';
import { pairwise, startWith, takeUntil, type Subject } from 'rxjs';
import { PatientPopupComponent } from '../shared/patient-popup/patient-popup.component';
import type { OlMapInteractionsManager } from '../utility/ol-map-interactions-manager';
import { PointGeometryHelper } from '../utility/point-geometry-helper';
import { ImagePopupHelper } from '../utility/image-popup-helper';
import { CircleStyleHelper } from '../utility/style-helper/circle-style-helper';
import { ImageStyleHelper } from '../utility/style-helper/image-style-helper';
import type { PopupService } from '../utility/popup.service';
import type { ExerciseService } from '../../../../../../core/exercise.service';
import type { AppState } from '../../../../../../state/app.state';
import { selectConfiguration } from '../../../../../../state/application/selectors/exercise.selectors';
import { selectVisiblePatients } from '../../../../../../state/application/selectors/shared.selectors';
import { selectStateSnapshot } from '../../../../../../state/get-state-snapshot';
import { MoveableFeatureManager } from './moveable-feature-manager';

export class PatientFeatureManager extends MoveableFeatureManager<Patient> {
    public register(
        destroy$: Subject<void>,
        mapInteractionsManager: OlMapInteractionsManager
    ): void {
        super.registerFeatureElementManager(
            this.store.select(selectVisiblePatients),
            destroy$,
            mapInteractionsManager
        );

        // Register change handlers to show/hide ticket icon if configuration was changed
        this.store
            .select(
                createSelector(
                    selectConfiguration,
                    selectVisiblePatients,
                    (configuration, patients) => ({
                        ticketsEnabled:
                            configuration.patientTicketMode !== 'none',
                        patients,
                    })
                )
            )
            .pipe(
                startWith<{
                    ticketsEnabled: boolean;
                    patients: { readonly [key: UUID]: Patient };
                }>({
                    ticketsEnabled: true,
                    patients: {},
                }),
                pairwise(),
                takeUntil(destroy$)
            )
            .subscribe(([oldData, newData]) => {
                if (oldData.ticketsEnabled !== newData.ticketsEnabled) {
                    Object.values(newData.patients).forEach((newPatient) => {
                        const oldPatient = oldData.patients[newPatient.id];
                        if (oldPatient)
                            this.onElementChanged(oldPatient, newPatient);
                    });
                }
            });
    }
    private readonly popupHelper = new ImagePopupHelper(this.olMap, this.layer);

    private readonly imageStyleHelper;

    private readonly visibleStatusCircleStyleHelper = new CircleStyleHelper(
        (feature) => {
            const patient = this.getElementFromFeature(feature) as Patient;
            const configuration = selectStateSnapshot(
                selectConfiguration,
                this.store
            );
            const color = getPatientVisibleStatus(
                patient,
                configuration.pretriageEnabled,
                configuration.bluePatientsEnabled
            );
            return {
                radius: 8,
                fill: new Fill({
                    color,
                }),
                stroke: new Stroke({
                    color: 'white',
                    width: 1,
                }),
            };
        },
        0.025,
        (feature) =>
            (this.getElementFromFeature(feature) as Patient)
                .pretriageInformation.isWalkable
                ? [0, 0.25]
                : [-0.25, 0]
    );

    private readonly ticketImageStyleHelper;

    private readonly openPopupCircleStyleHelper = new CircleStyleHelper(
        (_) => ({
            radius: 75,
            fill: new Fill({
                color: '#00000000',
            }),
            stroke: new Stroke({
                color: 'orange',
                width: 10,
            }),
        }),
        0.025,
        (_) => [0, 0]
    );

    constructor(
        private readonly store: Store<AppState>,
        olMap: OlMap,
        exerciseService: ExerciseService,
        private readonly popupService: PopupService
    ) {
        super(
            olMap,
            async (targetPosition, patient) =>
                exerciseService.proposeAction(
                    {
                        type: '[Patient] Move patient',
                        patientId: patient.id,
                        targetPosition,
                    },
                    true
                ),
            new PointGeometryHelper()
        );

        this.imageStyleHelper = new ImageStyleHelper((feature) => {
            const patient = this.getElementFromFeature(feature) as Patient;
            return {
                ...patient.image,
                rotation: patient.pretriageInformation.isWalkable
                    ? undefined
                    : (3 * Math.PI) / 2,
            };
        }, exerciseService);
        this.ticketImageStyleHelper = new ImageStyleHelper(
            (feature) => ({
                ...newUrlImageProperties('/assets/ticket.svg', 20, 1),
            }),
            exerciseService,
            (_) => [0, 50]
        );
        this.layer.setStyle((feature, resolution) => {
            const patient = this.getElementFromFeature(
                feature as Feature
            ) as Patient;
            const styles = [
                this.imageStyleHelper.getStyle(feature as Feature, resolution),
                this.visibleStatusCircleStyleHelper.getStyle(
                    feature as Feature,
                    resolution
                ),
            ];

            const ticketsEnabled =
                selectStateSnapshot(selectConfiguration, store)
                    .patientTicketMode !== 'none';

            if (ticketsEnabled && patient.ticket !== '')
                styles.push(
                    this.ticketImageStyleHelper.getStyle(
                        feature as Feature,
                        resolution
                    )
                );

            this.addMarking(
                feature,
                styles,
                this.popupService,
                this.store,
                this.openPopupCircleStyleHelper.getStyle(
                    feature as Feature,
                    resolution
                )
            );

            return styles;
        });
    }

    public override onFeatureClicked(
        event: MapBrowserEvent<any>,
        feature: Feature<any>,
        openScoutInfo?: boolean
    ): void {
        super.onFeatureClicked(event, feature);

        this.popupService.togglePopup(
            this.popupHelper.getPopupOptions(
                PatientPopupComponent,
                feature,
                [feature.getId() as UUID],
                [feature.getId() as UUID],
                [feature.getId() as UUID],
                ['patient'],
                {
                    patientId: feature.getId() as UUID,
                    openScoutInfo: openScoutInfo ?? false,
                }
            )
        );
    }
}
