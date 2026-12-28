import {
    Component,
    input,
    ChangeDetectionStrategy,
    inject,
} from '@angular/core';
import type { VehicleTemplate } from 'fuesim-digital-shared';
import { ExerciseService } from '../../../../../../core/exercise.service.js';

@Component({
    selector: 'app-vehicle-template-display',
    templateUrl: './vehicle-template-display.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./vehicle-template-display.component.scss'],
})
export class VehicleTemplateDisplayComponent {
    protected readonly exerciseService = inject(ExerciseService);

    public readonly vehicleTemplate = input.required<VehicleTemplate>();
}
