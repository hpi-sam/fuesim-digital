import { castDraft, type Immutable, type WritableDraft } from 'immer';
import { z } from 'zod';
import type { ActionReducer } from '../action-reducer.js';
import { getTemplates } from '../../models/template.js';
import { ReducerError } from '../reducer-error.js';
import { cloneDeepMutable } from '../../utils/clone-deep.js';
import type { ExerciseState } from '../../state.js';
import { type UUID, uuidSchema } from '../../utils/uuid.js';
import type { ParticipantKey } from '../../exercise-keys.js';
import { validationMessages } from '../../validation-messages.js';
import type { VehicleTemplate } from '../../models/vehicle-template.js';
import type { MapImageTemplate } from '../../models/map-image-template.js';

const legacyImagePropertiesSchema = z.strictObject({
    url: z.union([
        z.url(validationMessages.noUrl),
        z.string().regex(/^(\/?[a-z0-k9A-Z-.]+)+$/u, validationMessages.noUrl),
    ]),
    height: z.int().positive(),
    aspectRatio: z.number().positive(),
});

const setParticipantIdActionSchema = z.strictObject({
    type: z.literal('[Exercise] Set Participant Id'),
    participantId: z.string(),
});
type SetParticipantIdAction = Immutable<
    z.infer<typeof setParticipantIdActionSchema>
>;

const legacyVehicleTemplateSchema = z.strictObject({
    id: uuidSchema,
    type: z.literal('vehicleTemplate'),
    vehicleType: z.string().trim().nonempty(validationMessages.required),
    name: z.string().trim().nonempty(validationMessages.required),
    image: legacyImagePropertiesSchema,
    patientCapacity: z.int().nonnegative(validationMessages.notNonNegative),
    patientLoadMinutes: z
        .number()
        .nonnegative(validationMessages.notNonNegative),
    personnelTemplateIds: z.array(uuidSchema),
    materialTemplateIds: z.array(uuidSchema),
});
const addVehicleTemplateActionSchema = z.strictObject({
    type: z.literal('[VehicleTemplate] Add vehicleTemplate'),
    vehicleTemplate: legacyVehicleTemplateSchema,
});
type AddVehicleTemplateAction = Immutable<
    z.infer<typeof addVehicleTemplateActionSchema>
>;

const editVehicleTemplateActionSchema = z.strictObject({
    type: z.literal('[VehicleTemplate] Edit vehicleTemplate'),
    id: legacyVehicleTemplateSchema.shape.id,
    name: legacyVehicleTemplateSchema.shape.name,
    vehicleType: legacyVehicleTemplateSchema.shape.vehicleType,
    patientCapacity: legacyVehicleTemplateSchema.shape.patientCapacity,
    patientLoadMinutes: legacyVehicleTemplateSchema.shape.patientLoadMinutes,
    image: legacyVehicleTemplateSchema.shape.image,
    materialTemplateIds: legacyVehicleTemplateSchema.shape.materialTemplateIds,
    personnelTemplateIds:
        legacyVehicleTemplateSchema.shape.personnelTemplateIds,
});
/** @deprecated */
type EditVehicleTemplateAction = Immutable<
    z.infer<typeof editVehicleTemplateActionSchema>
>;

const deleteVehicleTemplateActionSchema = z.strictObject({
    type: z.literal('[VehicleTemplate] Delete vehicleTemplate'),
    id: legacyVehicleTemplateSchema.shape.id,
});
type DeleteVehicleTemplateAction = Immutable<
    z.infer<typeof deleteVehicleTemplateActionSchema>
>;

const legacyMapImageTemplateSchema = z.strictObject({
    id: uuidSchema,
    type: z.literal('mapImageTemplate'),
    name: z.string().trim().nonempty(validationMessages.required),
    image: legacyImagePropertiesSchema,
});

const addMapImageTemplateActionSchema = z.strictObject({
    type: z.literal('[MapImageTemplate] Add mapImageTemplate'),
    mapImageTemplate: legacyMapImageTemplateSchema,
});
type AddMapImageTemplateAction = Immutable<
    z.infer<typeof addMapImageTemplateActionSchema>
>;

const editMapImageTemplateActionSchema = z.strictObject({
    type: z.literal('[MapImageTemplate] Edit mapImageTemplate'),
    id: legacyMapImageTemplateSchema.shape.id,
    name: legacyMapImageTemplateSchema.shape.name,
    image: legacyMapImageTemplateSchema.shape.image,
});
type EditMapImageTemplateAction = Immutable<
    z.infer<typeof editMapImageTemplateActionSchema>
>;

const deleteMapImageTemplateActionSchema = z.strictObject({
    type: z.literal('[MapImageTemplate] Delete mapImageTemplate'),
    id: legacyMapImageTemplateSchema.shape.id,
});
type DeleteMapImageTemplateAction = Immutable<
    z.infer<typeof deleteMapImageTemplateActionSchema>
>;

function getVehicleTemplate(
    state: WritableDraft<ExerciseState>,
    id: UUID
): WritableDraft<VehicleTemplate> {
    const vehicleTemplate = getTemplates(state, 'vehicleTemplate')[id];
    if (!vehicleTemplate) {
        throw new ReducerError(`VehicleTemplate with id ${id} does not exist`);
    }
    return castDraft(vehicleTemplate);
}

function getMapImageTemplate(
    state: WritableDraft<ExerciseState>,
    id: UUID
): WritableDraft<MapImageTemplate> {
    const mapImageTemplate = getTemplates(state, 'mapImageTemplate')[id];
    if (!mapImageTemplate) {
        throw new ReducerError(`MapImageTemplate with id ${id} does not exist`);
    }
    return mapImageTemplate;
}

/**
 * @deprecated Those are deprecated action reducers and are only kept for backwards-compatibility of action histories.
 */
export namespace DeprecatedActionReducers {
    export const setParticipantId: ActionReducer<SetParticipantIdAction> = {
        type: '[Exercise] Set Participant Id',
        actionSchema: setParticipantIdActionSchema,
        reducer: (draftState, { participantId }) => {
            draftState.participantKey = participantId as ParticipantKey;
            return draftState;
        },
        rights: 'server',
    };

    export const addVehicleTemplate: ActionReducer<AddVehicleTemplateAction> = {
        type: addVehicleTemplateActionSchema.shape.type.value,
        actionSchema: addVehicleTemplateActionSchema,
        reducer: (draftState, { vehicleTemplate }) => {
            if (draftState.templates[vehicleTemplate.id]) {
                throw new ReducerError(
                    `Template with id ${vehicleTemplate.id} already exists`
                );
            }
            draftState.templates[vehicleTemplate.id] =
                cloneDeepMutable(vehicleTemplate);
            return draftState;
        },
        rights: 'trainer',
    };

    export const editVehicleTemplate: ActionReducer<EditVehicleTemplateAction> =
        {
            type: editVehicleTemplateActionSchema.shape.type.value,
            actionSchema: editVehicleTemplateActionSchema,
            reducer: (
                draftState,
                {
                    id,
                    name,
                    vehicleType,
                    image,
                    patientCapacity,
                    patientLoadMinutes,
                    materialTemplateIds,
                    personnelTemplateIds,
                }
            ) => {
                const vehicleTemplate = getVehicleTemplate(draftState, id);
                vehicleTemplate.image = cloneDeepMutable(image);
                vehicleTemplate.name = name;
                vehicleTemplate.patientCapacity = patientCapacity;
                vehicleTemplate.patientLoadMinutes = patientLoadMinutes;
                vehicleTemplate.vehicleType = vehicleType;
                vehicleTemplate.materialTemplateIds =
                    cloneDeepMutable(materialTemplateIds);
                vehicleTemplate.personnelTemplateIds =
                    cloneDeepMutable(personnelTemplateIds);

                return draftState;
            },
            rights: 'trainer',
        };

    export const deleteVehicleTemplate: ActionReducer<DeleteVehicleTemplateAction> =
        {
            type: deleteVehicleTemplateActionSchema.shape.type.value,
            actionSchema: deleteVehicleTemplateActionSchema,
            reducer: (draftState, { id }) => {
                getVehicleTemplate(draftState, id);
                delete draftState.templates[id];

                delete draftState.vehicleCounters[id];

                // Delete this template from every alarm group
                for (const alarmGroup of Object.values(
                    draftState.alarmGroups
                )) {
                    alarmGroup.alarmGroupVehicles = Object.fromEntries(
                        Object.entries(alarmGroup.alarmGroupVehicles).filter(
                            ([_, vehicle]) => vehicle.vehicleTemplateId !== id
                        )
                    );
                }
                return draftState;
            },
            rights: 'trainer',
        };

    export const addMapImageTemplate: ActionReducer<AddMapImageTemplateAction> =
        {
            type: addMapImageTemplateActionSchema.shape.type.value,
            actionSchema: addMapImageTemplateActionSchema,
            reducer: (draftState, { mapImageTemplate }) => {
                if (
                    getTemplates(draftState, 'mapImageTemplate')[
                        mapImageTemplate.id
                    ]
                ) {
                    throw new ReducerError(
                        `MapImageTemplate with id ${mapImageTemplate.id} already exists`
                    );
                }
                draftState.templates[mapImageTemplate.id] =
                    cloneDeepMutable(mapImageTemplate);
                return draftState;
            },
            rights: 'trainer',
        };

    export const editMapImageTemplate: ActionReducer<EditMapImageTemplateAction> =
        {
            type: editMapImageTemplateActionSchema.shape.type.value,
            actionSchema: editMapImageTemplateActionSchema,
            reducer: (draftState, { id, name, image }) => {
                const mapImageTemplate = getMapImageTemplate(draftState, id);
                mapImageTemplate.name = name;
                mapImageTemplate.image = cloneDeepMutable(image);
                return draftState;
            },
            rights: 'trainer',
        };

    export const deleteMapImageTemplate: ActionReducer<DeleteMapImageTemplateAction> =
        {
            type: deleteMapImageTemplateActionSchema.shape.type.value,
            actionSchema: deleteMapImageTemplateActionSchema,
            reducer: (draftState, { id }) => {
                getMapImageTemplate(draftState, id);
                delete draftState.templates[id];
                return draftState;
            },
            rights: 'trainer',
        };
}
