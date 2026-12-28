import {
    Component,
    effect,
    inject,
    input,
    signal,
    ChangeDetectionStrategy,
} from '@angular/core';
import {
    disabled,
    form,
    FormField,
    max,
    min,
    validateStandardSchema,
} from '@angular/forms/signals';
import {
    cloneDeepMutable,
    MaterialTemplate,
    materialTemplateSchema,
    maxTreatmentRange,
    stripEntityFromElementSchema,
    uuid,
} from 'fuesim-digital-shared';
import { CaterForFormComponent } from '../cater-for-form/cater-for-form.component';
import { DisplayModelValidationComponent } from '../../../../../../../shared/validation/display-model-validation/display-model-validation.component';
import {
    BaseVersionedElementSubmodal,
    FormOutputInjectionToken,
    VersionedElementModalData,
} from '../../base-versioned-element-submodal';
import { MessageService } from '../../../../../../../core/messages/message.service';
import { ImagePartialFormComponent } from '../image-partial-form/image-partial-form.component';
import { MarketplaceFormSubmitButtonBarComponent } from '../../submit-button-bar/submit-button-bar.component';

@Component({
    selector: 'app-material-template-form',
    templateUrl: './material-template-form.component.html',
    styleUrl: './material-template-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        CaterForFormComponent,
        DisplayModelValidationComponent,
        FormField,
        ImagePartialFormComponent,
        MarketplaceFormSubmitButtonBarComponent,
    ],
})
export class MaterialTemplateFormComponent implements BaseVersionedElementSubmodal<MaterialTemplate> {
    private readonly messageService = inject(MessageService);

    public readonly data =
        input.required<VersionedElementModalData<MaterialTemplate>>();
    public readonly btnText = input.required<string>();
    public readonly disabled = input<boolean>(false);

    public readonly formOutput = inject(FormOutputInjectionToken);

    private readonly values = signal<MaterialTemplate>({
        id: uuid(),
        canCaterFor: {
            green: 0,
            yellow: 0,
            red: 0,
            logicalOperator: 'and',
        },
        name: '',
        type: 'materialTemplate',
        image: {
            type: 'uploadedImage',
            uploadedImageId: '',
            height: 100,
        },
        overrideTreatmentRange: 0,
        treatmentRange: 0,
    });

    public readonly materialForm = form(this.values, (schema) => {
        disabled(schema, { when: () => this.disabled() });

        min(schema.canCaterFor.green, 0);
        min(schema.canCaterFor.yellow, 0);
        min(schema.canCaterFor.red, 0);
        min(schema.overrideTreatmentRange, 0);
        max(schema.overrideTreatmentRange, maxTreatmentRange);
        min(schema.treatmentRange, 0);
        max(schema.treatmentRange, maxTreatmentRange);

        validateStandardSchema(
            schema,
            stripEntityFromElementSchema(materialTemplateSchema)
        );
    });

    constructor() {
        effect(() => {
            const data = this.data();
            if (data.mode !== 'create') {
                this.values.set(cloneDeepMutable(data.element.content));
            }
        });
    }
    public async submitData() {
        const valuesOnSubmit = cloneDeepMutable(this.materialForm().value());
        this.formOutput.dataSubmit(valuesOnSubmit);
    }
}
