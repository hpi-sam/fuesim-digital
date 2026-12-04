import { z } from 'zod';

export const getApplicationConfigResponseDataSchema = z.object({
    autoDeleteDays: z.int().nonnegative(),
    parallelExercisesEnabled: z.boolean(),
    s3PublicUrl: z.string().nonempty(),
});
export type GetApplicationConfigResponseData = z.infer<
    typeof getApplicationConfigResponseDataSchema
>;
