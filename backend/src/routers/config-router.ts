import { Router } from 'express';
import { getApplicationConfigResponseDataSchema } from 'fuesim-digital-shared';
import { Config } from '../config.js';

export function createConfigRouter(): Router {
    const router = Router();

    router.route('').get(async (req, res) => {
        res.send(
            getApplicationConfigResponseDataSchema.encode({
                parallelExercisesEnabled: Config.parallelExercisesEnabled,
                autoDeleteDays: Config.autoDeleteDays,
                s3PublicUrl: Config.s3PublicUrl,
            })
        );
    });

    return router;
}
