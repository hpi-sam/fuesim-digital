import {
    Component,
    effect,
    inject,
    input,
    signal,
    ChangeDetectionStrategy,
} from '@angular/core';
import {
    cloneDeepMutable,
    PersonnelTemplate,
    personnelTemplateSchema,
    stripEntityFromElementSchema,
    uuid,
    maxTreatmentRange,
} from 'fuesim-digital-shared';
import {
    disabled,
    form,
    FormField,
    max,
    min,
    validateStandardSchema,
} from '@angular/forms/signals';
import {
    BaseVersionedElementSubmodal,
    FormOutputInjectionToken,
    VersionedElementModalData,
} from '../../base-versioned-element-submodal';
import { CaterForFormComponent } from '../cater-for-form/cater-for-form.component';
import { DisplayModelValidationComponent } from '../../../../../../../shared/validation/display-model-validation/display-model-validation.component';
import { MessageService } from '../../../../../../../core/messages/message.service';
import { ImagePartialFormComponent } from '../image-partial-form/image-partial-form.component';
import { MarketplaceFormSubmitButtonBarComponent } from '../../submit-button-bar/submit-button-bar.component';

@Component({
    selector: 'app-personnel-template-form',
    templateUrl: './personnel-template-form.component.html',
    styleUrl: './personnel-template-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        CaterForFormComponent,
        FormField,
        DisplayModelValidationComponent,
        ImagePartialFormComponent,
        MarketplaceFormSubmitButtonBarComponent,
    ],
})
export class PersonnelTemplateFormComponent implements BaseVersionedElementSubmodal<PersonnelTemplate> {
    private readonly messageService = inject(MessageService);

    public readonly data =
        input.required<VersionedElementModalData<PersonnelTemplate>>();
    public readonly btnText = input.required<string>();
    public readonly disabled = input<boolean>(false);

    public readonly formOutput = inject(FormOutputInjectionToken);

    public readonly values = signal<PersonnelTemplate>({
        id: uuid(),
        type: 'personnelTemplate',
        name: '',
        personnelType: '',
        abbreviation: '',
        image: {
            type: 'uploadedImage',
            uploadedImageId: '',
            height: 100,
        },
        canCaterFor: {
            green: 0,
            yellow: 0,
            red: 0,
            logicalOperator: 'and',
        },
        overrideTreatmentRange: 0,
        treatmentRange: 0,
    });

    public readonly personnelForm = form(this.values, (schema) => {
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
            stripEntityFromElementSchema(personnelTemplateSchema)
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
        const valuesOnSubmit = cloneDeepMutable(this.personnelForm().value());

        this.formOutput.dataSubmit(valuesOnSubmit);
    }
}
