import type { Store } from '@ngrx/store';
import type { MapImage, UUID } from 'fuesim-digital-shared';
import type { Feature, MapBrowserEvent } from 'ol';
import type Point from 'ol/geom/Point';
import type OlMap from 'ol/Map';
import type { Subject } from 'rxjs';
import { MapImagePopupComponent } from '../shared/map-image-popup/map-image-popup.component';
import type { OlMapInteractionsManager } from '../utility/ol-map-interactions-manager';
import { PointGeometryHelper } from '../utility/point-geometry-helper';
import { ImagePopupHelper } from '../utility/image-popup-helper';
import { ImageStyleHelper } from '../utility/style-helper/image-style-helper';
import type { PopupService } from '../utility/popup.service';
import type { ExerciseService } from '../../../../../../core/exercise.service';
import type { AppState } from '../../../../../../state/app.state';
import {
    selectVisibleMapImages,
    selectCurrentMainRole,
} from '../../../../../../state/application/selectors/shared.selectors';
import { selectStateSnapshot } from '../../../../../../state/get-state-snapshot';
import { createSelectScoutable } from '../../../../../../state/application/selectors/exercise.selectors';
import { MoveableFeatureManager } from './moveable-feature-manager';

export class MapImageFeatureManager extends MoveableFeatureManager<MapImage> {
    public register(
        destroy$: Subject<void>,
        mapInteractionsManager: OlMapInteractionsManager
    ): void {
        super.registerFeatureElementManager(
            this.store.select(selectVisibleMapImages),
            destroy$,
            mapInteractionsManager
        );
    }
    private readonly imageStyleHelper;
    private readonly popupHelper = new ImagePopupHelper(this.olMap, this.layer);

    constructor(
        olMap: OlMap,
        exerciseService: ExerciseService,
        private readonly store: Store<AppState>,
        private readonly popupService: PopupService
    ) {
        super(
            olMap,
            async (targetPosition, mapImage) =>
                exerciseService.proposeAction(
                    {
                        type: '[MapImage] Move MapImage',
                        mapImageId: mapImage.id,
                        targetPosition,
                    },
                    true
                ),
            new PointGeometryHelper(),
            10_000
        );
        this.imageStyleHelper = new ImageStyleHelper(
            (feature) =>
                (this.getElementFromFeature(feature) as MapImage).image,
            exerciseService
        );
        this.layer.setStyle((feature, resolution) => {
            const style = this.imageStyleHelper.getStyle(
                feature as Feature,
                resolution
            );
            style.setZIndex(
                (this.getElementFromFeature(feature as Feature) as MapImage)
                    .zIndex
            );
            return style;
        });
    }

    public override onFeatureClicked(
        event: MapBrowserEvent<any>,
        feature: Feature<any>,
        openScoutInfo?: boolean
    ): void {
        super.onFeatureClicked(event, feature);
        const element = this.getElementFromFeature(feature) as MapImage;
        const scoutableVisible =
            element.scoutableId &&
            selectStateSnapshot(
                createSelectScoutable(element.scoutableId),
                this.store
            ).isVisibleForParticipants;
        if (
            selectStateSnapshot(selectCurrentMainRole, this.store) !==
                'trainer' &&
            !scoutableVisible
        ) {
            return;
        }
        this.popupService.togglePopup(
            this.popupHelper.getPopupOptions(
                MapImagePopupComponent,
                feature,
                [feature.getId() as UUID],
                [],
                [],
                [],
                {
                    mapImageId: feature.getId() as UUID,
                    openScoutInfo: openScoutInfo ?? false,
                }
            )
        );
    }

    override isFeatureTranslatable(feature: Feature<Point>): boolean {
        const mapImage = this.getElementFromFeature(feature) as MapImage;
        return (
            selectStateSnapshot(selectCurrentMainRole, this.store) ===
                'trainer' && !mapImage.isLocked
        );
    }
}
