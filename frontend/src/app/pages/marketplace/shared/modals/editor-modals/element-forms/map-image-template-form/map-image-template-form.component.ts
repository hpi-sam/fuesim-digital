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
    MapImageTemplate,
    mapImageTemplateSchema,
    stripEntityFromElementSchema,
    uuid,
} from 'fuesim-digital-shared';
import {
    form,
    disabled,
    FormField,
    validateStandardSchema,
} from '@angular/forms/signals';
import {
    BaseVersionedElementSubmodal,
    FormOutputInjectionToken,
    VersionedElementModalData,
} from '../../base-versioned-element-submodal';
import { MessageService } from '../../../../../../../core/messages/message.service';
import { ImagePartialFormComponent } from '../image-partial-form/image-partial-form.component';
import { DisplayModelValidationComponent } from '../../../../../../../shared/validation/display-model-validation/display-model-validation.component';
import { MarketplaceFormSubmitButtonBarComponent } from '../../submit-button-bar/submit-button-bar.component';

@Component({
    selector: 'app-map-image-template-form',
    templateUrl: './map-image-template-form.component.html',
    styleUrl: './map-image-template-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        ImagePartialFormComponent,
        FormField,
        DisplayModelValidationComponent,
        MarketplaceFormSubmitButtonBarComponent,
    ],
})
export class MapImageTemplateFormComponent implements BaseVersionedElementSubmodal<MapImageTemplate> {
    private readonly messageService = inject(MessageService);

    public readonly data =
        input.required<VersionedElementModalData<MapImageTemplate>>();
    public readonly btnText = input.required<string>();
    public readonly disabled = input<boolean>(false);

    public readonly formOutput = inject(FormOutputInjectionToken);

    public readonly values = signal<MapImageTemplate>({
        id: uuid(),
        type: 'mapImageTemplate',
        name: '',
        image: {
            type: 'uploadedImage',
            uploadedImageId: '',
            height: 100,
        },
    });

    public readonly mapImageForm = form(this.values, (schema) => {
        disabled(schema, { when: () => this.disabled() });
        validateStandardSchema(
            schema,
            stripEntityFromElementSchema(mapImageTemplateSchema)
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
        const valuesOnSubmit = cloneDeepMutable(this.mapImageForm().value());
        this.formOutput.dataSubmit(valuesOnSubmit);
    }
}
