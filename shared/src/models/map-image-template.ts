import { z } from 'zod';
import type { Immutable } from 'immer';
import { uuid, uuidSchema } from '../utils/uuid.js';
import { versionedElementModelSchema } from '../marketplace/models/versioned-element-model.js';
import { validationMessages } from '../validation-messages.js';
import type { ElementVersionId } from '../marketplace/models/versioned-id-schema.js';
import { cloneDeepMutable } from '../utils/clone-deep.js';
import {
    type ImageProperties,
    imagePropertiesSchema,
} from './utils/image-properties.js';
import { applyImageReplacement } from './uploaded-image.js';
import { registerDependency } from './utils/dependency-registry.js';

export const mapImageTemplateSchema = z.strictObject({
    ...versionedElementModelSchema.shape,
    id: uuidSchema,
    type: z.literal('mapImageTemplate'),
    name: z.string().trim().nonempty(validationMessages.required),
    image: imagePropertiesSchema,
});
export type MapImageTemplate = Immutable<
    z.infer<typeof mapImageTemplateSchema>
>;

export function newMapImageTemplate(
    name: string,
    image: ImageProperties
): MapImageTemplate {
    return { id: uuid(), type: 'mapImageTemplate', name, image };
}

registerDependency('mapImage', {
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
