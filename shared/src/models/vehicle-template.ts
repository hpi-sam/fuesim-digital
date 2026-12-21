import { z } from 'zod';
import type { Immutable } from 'immer';
import { uuidSchema } from '../utils/uuid.js';
import { cloneDeepMutable } from '../utils/clone-deep.js';
import type { ElementVersionId } from '../marketplace/models/versioned-id-schema.js';
import { versionedElementModelSchema } from '../marketplace/models/versioned-element-model.js';
import { validationMessages } from '../validation-messages.js';
import { imagePropertiesSchema } from './utils/image-properties.js';
import { registerEditableValue } from './utils/editable-values-registry.js';
import { registerDependency } from './utils/dependency-registry.js';
import { applyImageReplacement } from './uploaded-image.js';

export const vehicleTemplateSchema = z.strictObject({
    ...versionedElementModelSchema.shape,
    id: uuidSchema,
    type: z.literal('vehicleTemplate'),
    vehicleType: z.string().trim().nonempty(validationMessages.required),
    name: z.string().trim().nonempty(validationMessages.required),
    image: imagePropertiesSchema,
    patientCapacity: z.int().nonnegative(validationMessages.notNonNegative),
    patientLoadMinutes: z
        .number()
        .nonnegative(validationMessages.notNonNegative),
    personnelTemplateIds: z.array(uuidSchema),
    materialTemplateIds: z.array(uuidSchema),
});

registerEditableValue(
    {
        model: 'vehicle',
        template: 'vehicleTemplate',
    },
    [
        {
            id: 'name',
            name: 'Name',
            asString: ({ template, element }) => ({
                template: template.name,
                model: element.name,
            }),
            equality: ({ template, element }) => template.name === element.name,
            keep: ({ oldElement, newElement }) => ({
                ...newElement,
                name: oldElement.name,
            }),
            replace: ({ newElement, newContent }) => ({
                ...newElement,
                name: newContent,
            }),
        },
    ]
);

registerEditableValue(
    {
        model: 'vehicle',
        template: 'vehicleTemplate',
    },
    [
        {
            id: 'name',
            name: 'Name',
            asString: ({ template, element }) => ({
                template: template.name,
                model: element.name,
            }),
            equality: ({ template, element }) => template.name === element.name,
            keep: ({ oldElement, newElement }) => ({
                ...newElement,
                name: oldElement.name,
            }),
            replace: ({ newElement, newContent }) => ({
                ...newElement,
                name: newContent,
            }),
        },
    ]
);

export type VehicleTemplate = Immutable<z.infer<typeof vehicleTemplateSchema>>;

registerDependency('vehicleTemplate', {
    detect: (content) =>
        [
            ...content.personnelTemplateIds,
            ...content.materialTemplateIds,
            ...(content.image.type === 'uploadedImage'
                ? [content.image.uploadedImageId]
                : []),
        ] as ElementVersionId[],
    replace: (content, replacements) => {
        const mutableContent = cloneDeepMutable(content);

        const replaceId = (id: string) => {
            const replacement = replacements.find((r) => r.old === id);
            return replacement ? replacement.new : id;
        };

        mutableContent.personnelTemplateIds =
            mutableContent.personnelTemplateIds
                .map(replaceId)
                .filter((f) => f !== null);
        mutableContent.materialTemplateIds = mutableContent.materialTemplateIds
            .map(replaceId)
            .filter((f) => f !== null);

        applyImageReplacement(mutableContent, replacements);

        return mutableContent;
    },
});
