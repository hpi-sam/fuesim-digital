import type { Store } from '@ngrx/store';
// eslint-disable-next-line @typescript-eslint/no-shadow
import type { UUID, Element, TransferPoint } from 'fuesim-digital-shared';
import {
    newTransferStartPoint,
    transferPointImage,
} from 'fuesim-digital-shared';
import type { Feature, MapBrowserEvent } from 'ol';
import type Point from 'ol/geom/Point';
import type { TranslateEvent } from 'ol/interaction/Translate';
import type OlMap from 'ol/Map';
import type { Subject } from 'rxjs';
import type { Immutable } from 'immer';
import { ChooseTransferTargetPopupComponent } from '../shared/choose-transfer-target-popup/choose-transfer-target-popup.component';
import { TransferPointPopupComponent } from '../shared/transfer-point-popup/transfer-point-popup.component';
import type { OlMapInteractionsManager } from '../utility/ol-map-interactions-manager';
import { PointGeometryHelper } from '../utility/point-geometry-helper';
import { ImagePopupHelper } from '../utility/image-popup-helper';
import { ImageStyleHelper } from '../utility/style-helper/image-style-helper';
import { NameStyleHelper } from '../utility/style-helper/name-style-helper';
import type { PopupService } from '../utility/popup.service';
import type { ExerciseService } from '../../../../../../core/exercise.service';
import type { AppState } from '../../../../../../state/app.state';
import {
    selectVisibleTransferPoints,
    selectCurrentMainRole,
} from '../../../../../../state/application/selectors/shared.selectors';
import { selectStateSnapshot } from '../../../../../../state/get-state-snapshot';
import { MoveableFeatureManager } from './moveable-feature-manager';

export class TransferPointFeatureManager extends MoveableFeatureManager<TransferPoint> {
    private readonly popupHelper = new ImagePopupHelper(this.olMap, this.layer);

    constructor(
        olMap: OlMap,
        private readonly store: Store<AppState>,
        private readonly exerciseService: ExerciseService,
        private readonly popupService: PopupService
    ) {
        super(
            olMap,
            async (targetPosition, transferPoint) =>
                exerciseService.proposeAction(
                    {
                        type: '[TransferPoint] Move TransferPoint',
                        transferPointId: transferPoint.id,
                        targetPosition,
                    },
                    true
                ),
            new PointGeometryHelper(),
            600
        );
        this.imageStyleHelper = new ImageStyleHelper(
            (feature: Feature) => transferPointImage,
            exerciseService
        );
        this.layer.setStyle((thisFeature, currentZoom) => [
            this.imageStyleHelper.getStyle(
                thisFeature as Feature<Point>,
                currentZoom
            ),
            this.nameStyleHelper.getStyle(
                thisFeature as Feature<Point>,
                currentZoom
            ),
        ]);
    }

    public register(
        destroy$: Subject<void>,
        mapInteractionsManager: OlMapInteractionsManager
    ) {
        super.registerFeatureElementManager(
            this.store.select(selectVisibleTransferPoints),
            destroy$,
            mapInteractionsManager
        );
    }

    private readonly imageStyleHelper;
    private readonly nameStyleHelper = new NameStyleHelper(
        (feature: Feature) => ({
            name: (this.getElementFromFeature(feature) as TransferPoint)
                .internalName,
            offsetY: 0,
        }),
        0.2,
        'middle'
    );

    public override onFeatureDrop(
        droppedElement: Immutable<Element> | undefined,
        droppedOnFeature: Feature<Point>,
        dropEvent: MouseEvent | TranslateEvent
    ) {
        // TODO: droppedElement isn't necessarily a transfer point -> fix getElementFromFeature typings
        const droppedOnTransferPoint = this.getElementFromFeature(
            droppedOnFeature
        ) as TransferPoint | undefined;
        if (!droppedElement || !droppedOnTransferPoint) {
            console.error('Could not find element for the features');
            return false;
        }
        if (
            droppedElement.type !== 'vehicle' &&
            droppedElement.type !== 'personnel'
        ) {
            return false;
        }

        // Always show the chooseTransferPopup
        // Show a popup to choose the transferPoint or hospital
        this.popupService.togglePopup(
            this.popupHelper.getPopupOptions(
                ChooseTransferTargetPopupComponent,
                droppedOnFeature,
                [droppedOnTransferPoint.id, droppedElement.id],
                [],
                [],
                [],
                {
                    transferPointId: droppedOnTransferPoint.id,
                    droppedElementType: droppedElement.type,
                    transferToCallback: (
                        targetId: UUID,
                        targetType: 'hospital' | 'transferPoint'
                    ) => {
                        if (targetType === 'hospital') {
                            this.exerciseService.proposeAction(
                                {
                                    type: '[Hospital] Transport patient to hospital',
                                    hospitalId: targetId,
                                    vehicleId: droppedElement.id,
                                },
                                true
                            );
                            return;
                        }
                        this.exerciseService.proposeAction(
                            {
                                type: '[Transfer] Add to transfer',
                                elementType: droppedElement.type,
                                elementId: droppedElement.id,
                                startPoint: newTransferStartPoint(
                                    droppedOnTransferPoint.id
                                ),
                                targetTransferPointId: targetId,
                            },
                            true
                        );
                    },
                }
            )
        );
        return true;
    }

    public override onFeatureClicked(
        event: MapBrowserEvent<any>,
        feature: Feature<any>
    ): void {
        super.onFeatureClicked(event, feature);

        if (
            selectStateSnapshot(selectCurrentMainRole, this.store) !== 'trainer'
        ) {
            return;
        }
        this.popupService.togglePopup(
            this.popupHelper.getPopupOptions(
                TransferPointPopupComponent,
                feature,
                [feature.getId() as UUID],
                [],
                [],
                [],
                {
                    transferPointId: feature.getId() as UUID,
                }
            )
        );
    }

    override isFeatureTranslatable(feature: Feature<Point>): boolean {
        return (
            selectStateSnapshot(selectCurrentMainRole, this.store) === 'trainer'
        );
    }
}
