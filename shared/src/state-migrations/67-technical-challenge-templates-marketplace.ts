import type { Migration } from './migration-functions.js';

export const technicalChallengeTemplateMarketplace67: Migration = {
    state: (state) => {
        const typedState = state as {
            taskTypes: any;
            technicalChallengeTemplates: any;
        };

        // TODO: keep legacy templates?
        delete typedState.taskTypes;
        delete typedState.technicalChallengeTemplates;
    },
    // TODO: are there actions to be migrated?
    action: (intermediaryState, action) => true,
};
