import { z } from 'zod';
import type { Immutable } from 'immer';
import { validationMessages } from '../../validation-messages.js';
import { type UUID, uuidSchema } from '../../utils/uuid.js';
import type { UploadedImage } from '../uploaded-image.js';

export const urlImagePropertiesSchema = z.strictObject({
    type: z.literal('urlImage'),
    /**
     * A data URI or URL pointing to a local or remote image.
     *
     * Supported image types are: jpg, jpeg, png, svg. (Others are not tested)
     * @example '/assets/image.svg'
     */
    url: z.union([
        z.url(validationMessages.noUrl),
        z.string().regex(/^(\/?[a-z0-k9A-Z-.]+)+$/u, validationMessages.noUrl),
    ]),
    /**
     * The height of the image in pixels at the {@link normalZoom}
     */
    height: z.int().positive(),
    /**
     * {@link aspectRatio} = width / {@link height}
     *
     * width = {@link aspectRatio} * {@link height}
     *
     * If the image is the same, their aspect ratios must be the same too.
     */
    aspectRatio: z.number().positive(),
});
export type UrlImageProperties = Immutable<
    z.infer<typeof urlImagePropertiesSchema>
>;

export const uploadedImagePropertiesSchema = z.strictObject({
    type: z.literal('uploadedImage'),
    uploadedImageId: uuidSchema.nonempty(),
    height: z.int().positive(),
});

export type UploadedImageProperties = Immutable<
    z.infer<typeof uploadedImagePropertiesSchema>
>;

export const imagePropertiesSchema = z.discriminatedUnion('type', [
    urlImagePropertiesSchema,
    uploadedImagePropertiesSchema,
]);

export type ImageProperties = Immutable<z.infer<typeof imagePropertiesSchema>>;

export function newUrlImageProperties(
    url: string,
    height: number,
    aspectRatio: number
): UrlImageProperties {
    return {
        type: 'urlImage',
        url,
        height,
        aspectRatio,
    };
}

export function getImageProperties(
    uploadedImages: { [key in UUID]: UploadedImage },
    imageProperties: ImageProperties
) {
    if (imageProperties.type === 'urlImage') {
        return {
            height: imageProperties.height,
            aspectRatio: imageProperties.aspectRatio,
        };
    }
    const uploadedImage = uploadedImages[imageProperties.uploadedImageId]!;
    return {
        height: imageProperties.height,
        aspectRatio: uploadedImage.aspectRatio,
    };
}
