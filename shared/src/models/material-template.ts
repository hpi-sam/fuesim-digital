import { z } from 'zod';
import type { Immutable } from 'immer';
import { maxTreatmentRange } from '../state-helpers/max-treatment-range.js';
import { uuid, uuidSchema } from '../utils/uuid.js';
import { versionedElementModelSchema } from '../marketplace/models/versioned-element-model.js';
import { validationMessages } from '../validation-messages.js';
import type { ElementVersionId } from '../marketplace/models/versioned-id-schema.js';
import { cloneDeepMutable } from '../utils/clone-deep.js';
import { type CanCaterFor, canCaterForSchema } from './utils/cater-for.js';
import {
    type ImageProperties,
    imagePropertiesSchema,
} from './utils/image-properties.js';
import { registerDependency } from './utils/dependency-registry.js';
import { applyImageReplacement } from './uploaded-image.js';

export const materialTemplateSchema = z.strictObject({
    ...versionedElementModelSchema.shape,
    id: uuidSchema,
    type: z.literal('materialTemplate'),
    name: z.string().trim().nonempty(validationMessages.required),
    canCaterFor: canCaterForSchema,
    /**
     * Patients in this range are preferred over patients farther away (even if they are less injured).
     * Guaranteed to be <= {@link maxTreatmentRange}.
     */
    overrideTreatmentRange: z
        .number()
        .nonnegative(validationMessages.notNonNegative)
        .max(maxTreatmentRange),
    /**
     * Only patients in this range around the material's position can be treated.
     * Guaranteed to be <= {@link maxTreatmentRange}.
     */
    treatmentRange: z
        .number()
        .nonnegative(validationMessages.notNonNegative)
        .max(maxTreatmentRange),
    image: imagePropertiesSchema,
});
export type MaterialTemplate = Immutable<
    z.infer<typeof materialTemplateSchema>
>;

export function newMaterialTemplate(
    name: string,
    image: ImageProperties,
    canCaterFor: CanCaterFor,
    overrideTreatmentRange: number,
    treatmentRange: number
): MaterialTemplate {
    return {
        id: uuid(),
        type: 'materialTemplate',
        name,
        image,
        canCaterFor,
        overrideTreatmentRange,
        treatmentRange,
    };
}

registerDependency('material', {
    detect: (content) =>
        [
            ...(content.image.type === 'uploadedImage'
                ? [content.image.uploadedImageId]
                : []),
        ] as ElementVersionId[],
    replace: (content, replacements) => {
        const mutableContent = cloneDeepMutable(content);

        applyImageReplacement(mutableContent, replacements);

        return mutableContent;
    },
});
