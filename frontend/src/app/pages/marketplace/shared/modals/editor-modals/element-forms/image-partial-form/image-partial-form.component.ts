import {
    Component,
    input,
    ChangeDetectionStrategy,
    computed,
    inject,
    model,
    linkedSignal,
} from '@angular/core';
import { disabled, form, FormField } from '@angular/forms/signals';
import {
    ImageProperties,
    TemplateVersion,
    TypedTemplateVersion,
    UploadedImage,
    UUID,
} from 'fuesim-digital-shared';
import { type Immutable } from 'immer';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { DisplayModelValidationComponent } from '../../../../../../../shared/validation/display-model-validation/display-model-validation.component';
import { CollectionService } from '../../../../../../../core/collection.service.js';
import { openUploadedImagePickerModal } from '../../../uploaded-image-picker-modal/uploaded-image-picker-modal.component.js';

@Component({
    selector: 'app-image-partial-form',
    templateUrl: './image-partial-form.component.html',
    styleUrl: './image-partial-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [FormField, DisplayModelValidationComponent],
})
export class ImagePartialFormComponent {
    protected readonly ngbModalService = inject(NgbModal);
    protected readonly collectionService = inject(CollectionService);

    public readonly disabled = input<boolean>(false);
    public readonly values = model.required<ImageProperties>();
    public readonly availableCollectionElements =
        input.required<Immutable<TemplateVersion[]>>();

    private readonly internalValues = linkedSignal<{
        height: number;
        uploadedImageId: UUID;
    }>(
        () => {
            const values = this.values();
            return {
                uploadedImageId:
                    values.type === 'uploadedImage'
                        ? values.uploadedImageId
                        : '',
                height: values.height,
            };
        },
        {
            set: (internalValues) => {
                const values = this.values();
                if (values.type === 'uploadedImage') {
                    this.values.set({ ...values, ...internalValues });
                } else {
                    this.values.set({
                        ...values,
                        height: internalValues.height,
                    });
                }
            },
        }
    );
    private readonly imageForm = form(this.internalValues, (schema) => {
        disabled(schema, { when: () => this.disabled() });
        disabled(schema.uploadedImageId, {
            when: () => this.values().type !== 'uploadedImage',
        });
    });

    private readonly availableUploadedImages = computed(() =>
        (
            this.availableCollectionElements().filter(
                (v) => v.content.type === 'uploadedImage'
            ) as TypedTemplateVersion<UploadedImage>[]
        ).map((v) => ({ ...v.content, id: v.versionId }))
    );

    protected readonly selectedUploadedImage = computed(() => {
        const version = this.availableCollectionElements().find(
            (v) =>
                v.content.type === 'uploadedImage' &&
                v.versionId === this.imageForm().value().uploadedImageId
        ) as TypedTemplateVersion<UploadedImage> | undefined;
        if (!version) return null;
        return {
            ...version.content,
            id: version.versionId,
        };
    });
    protected readonly imageUrl = computed(() => {
        const values = this.values();
        if (values.type === 'urlImage') {
            return values.url;
        }
        const uploadedImage = this.selectedUploadedImage();
        if (!uploadedImage) return null;
        return this.collectionService.getUploadedImageUrl(uploadedImage);
    });
    protected readonly imageAspectRatio = computed(() => {
        const values = this.values();
        if (values.type === 'urlImage') {
            return values.aspectRatio;
        }
        const uploadedImage = this.selectedUploadedImage();
        if (!uploadedImage) return null;
        return uploadedImage.aspectRatio;
    });

    chooseImage(uploadedImage: UploadedImage) {
        this.imageForm().value.set({
            uploadedImageId: uploadedImage.id,
            height: this.imageForm().value().height,
        });
    }

    chooseImageFromCollection() {
        const componentInstance = openUploadedImagePickerModal(
            this.ngbModalService,
            this.availableUploadedImages()
        );
        componentInstance.imageChosen.subscribe(
            (uploadedImage: UploadedImage) => {
                this.chooseImage(uploadedImage);
            }
        );
    }
}
