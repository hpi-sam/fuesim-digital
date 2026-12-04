import type {
    CollectionVersion,
    CollectionEntityId,
    CollectionVersionId,
    CollectionVisibility,
    TemplateVersion,
    ElementEntityId,
    ElementVersionId,
    ExtendedCollectionVersion,
    Marketplace,
    TemplateVersionContent,
    VersionedElementPartial,
    OrganisationId,
    CollectionOrganisationRelationshipType,
    TypedTemplateVersion,
} from 'fuesim-digital-shared';
import {
    currentStateVersion,
    extendedCollectionVersionReducer,
    getElementDependencies,
    replaceDependencies,
} from 'fuesim-digital-shared';
import type { InferInsertModel, InferSelectModel, SQL } from 'drizzle-orm';
import {
    eq,
    desc,
    getTableColumns,
    sql,
    and,
    max,
    gt,
    inArray,
    count,
} from 'drizzle-orm';
import { castImmutable } from 'immer';
import type { PgColumn } from 'drizzle-orm/pg-core';
import {
    collectionDependencyMappingTable,
    elementCollectionMappingTable,
    collectionTable,
    elementTable,
    collectionJoinCodesTable,
    collectionOrganisationMappingTable,
    organisationTable,
    exerciseTable,
    userTable,
    organisationMembershipTable,
} from '../schema.js';
import { defaultCollectionData } from '../default-data/collection-default-data.js';
import { DAG } from '../../utils/dag.js';
import type {
    DatabaseConnection,
    DatabaseTransaction,
} from '../services/database-service.js';
import { BaseRepository } from './base-repository.js';

function canEditCollection(collection: CollectionVersion): boolean {
    if (collection.draftState) return true;
    return false;
}

export class CollectionRepository extends BaseRepository {
    public readonly INVITE_CODE_VALIDITY_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 DAYS

    public async setDefaultCollectionData() {
        await this.transaction(async (tx) => {
            // This is slow with seperate queries, but we dont have that much default data and it is only run once,
            // so it should be fine for now :3

            // check the default data for correctness
            const defaultForNewExercisesCollectionAmount =
                defaultCollectionData.reduce((acc, collection) => {
                    if (collection.defaultForNewExercises) {
                        return acc + 1;
                    }
                    return acc;
                }, 0);

            if (defaultForNewExercisesCollectionAmount !== 1) {
                throw new Error(
                    `There should be exactly one defaultForNewExercises collection, but there are ${defaultForNewExercisesCollectionAmount}`
                );
            }

            // CLEANUP existing default data to avoid conflicts
            const existingCollections = await tx.databaseConnection
                .select()
                .from(collectionTable)
                .where(eq(collectionTable.visibility, 'embedded'));

            const existingConnections = await tx.databaseConnection
                .select()
                .from(elementCollectionMappingTable)
                .where(
                    inArray(
                        elementCollectionMappingTable.collectionVersionId,
                        existingCollections.map((c) => c.versionId)
                    )
                );

            await Promise.all(
                existingConnections.map(async (connections) => {
                    await tx.databaseConnection
                        .delete(elementTable)
                        .where(
                            eq(
                                elementTable.versionId,
                                connections.elementVersionId
                            )
                        );
                    await tx.databaseConnection
                        .delete(elementCollectionMappingTable)
                        .where(
                            eq(
                                elementCollectionMappingTable.elementVersionId,
                                connections.elementVersionId
                            )
                        );
                })
            );

            await Promise.all(
                defaultCollectionData.map(async (collection) => {
                    const dataToInsert: InferInsertModel<
                        typeof collectionTable
                    > = {
                        entityId: collection.entityId,
                        versionId: collection.versionId,
                        defaultForNewExercises:
                            collection.defaultForNewExercises,
                        title: collection.title,
                        description: collection.description,
                        archived: collection.archived,
                        createdAt: collection.createdAt,
                        editedAt: collection.editedAt,
                        draftState: collection.draftState,
                        version: collection.version,
                        visibility: collection.visibility,
                        stateVersion: currentStateVersion,
                    };
                    await tx.databaseConnection
                        .insert(collectionTable)
                        .values(dataToInsert)
                        .onConflictDoUpdate({
                            target: collectionTable.versionId,
                            set: dataToInsert,
                        });
                })
            );

            await Promise.all(
                defaultCollectionData.flatMap((collection) =>
                    collection.elements.map(async (element) => {
                        const elementDataToInsert: InferInsertModel<
                            typeof elementTable
                        > = {
                            versionId: element.versionId,
                            entityId: element.entityId,
                            version: element.version,
                            stateVersion: currentStateVersion,
                            createdAt: element.createdAt,
                            editedAt: element.editedAt,
                            title: element.title,
                            description: element.description,
                            content: element.content,
                        };
                        const createdElement = this.onlySingleStrict(
                            await tx.databaseConnection
                                .insert(elementTable)
                                .values(elementDataToInsert)
                                .onConflictDoUpdate({
                                    target: elementTable.versionId,
                                    set: elementDataToInsert,
                                })
                                .returning()
                        );
                        await tx.databaseConnection
                            .insert(elementCollectionMappingTable)
                            .values({
                                collectionEntityId: collection.entityId,
                                collectionVersionId: collection.versionId,
                                elementEntityId: createdElement.entityId,
                                elementVersionId: createdElement.versionId,
                                isBaseReference: true,
                            });
                    })
                )
            );
        });

        console.log(
            '[CollectionRepository]: Default collection data has been set'
        );
    }

    public async getExercisesUsingCollection(
        collectionEntitiyId: CollectionEntityId
    ) {
        return this.databaseConnection.execute<
            InferSelectModel<typeof exerciseTable>
        >(
            sql`
                   SELECT ${exerciseTable}.*
                   FROM ${exerciseTable}, json_array_elements("currentStateString"->'selectedCollections') AS t
                   WHERE t->>'entityId' = ${collectionEntitiyId}
               `
        );
    }

    public async getJoinCode(collectionEntityId: CollectionEntityId) {
        return this.onlySingle(
            await this.databaseConnection
                .select()
                .from(collectionJoinCodesTable)
                .where(
                    eq(collectionJoinCodesTable.collection, collectionEntityId)
                )
        );
    }

    public async createJoinCode(collectionEntityId: CollectionEntityId) {
        return this.onlySingleStrict(
            await this.databaseConnection
                .insert(collectionJoinCodesTable)
                .values({
                    expiresAt: new Date(
                        Date.now() + this.INVITE_CODE_VALIDITY_DURATION_MS
                    ),
                    collection: collectionEntityId,
                })
                .returning()
        );
    }

    public async revokeJoinCode(collectionEntityId: CollectionEntityId) {
        return this.databaseConnection
            .delete(collectionJoinCodesTable)
            .where(eq(collectionJoinCodesTable.collection, collectionEntityId));
    }

    public async getCollectionByJoinCode(
        code: string
    ): Promise<CollectionEntityId | null> {
        return (
            this.onlySingle(
                await this.databaseConnection
                    .select()
                    .from(collectionJoinCodesTable)
                    .where(
                        and(
                            eq(collectionJoinCodesTable.code, code),
                            gt(collectionJoinCodesTable.expiresAt, new Date())
                        )
                    )
            )?.collection ?? null
        );
    }

    public async getOrganisationRoleInCollection(
        collectionEntityId: CollectionEntityId,
        organiationId: OrganisationId
    ): Promise<CollectionOrganisationRelationshipType | null> {
        const data = await Promise.all([
            this.databaseConnection
                .select()
                .from(collectionTable)
                .where(eq(collectionTable.entityId, collectionEntityId))
                .orderBy(desc(collectionTable.version))
                .limit(1),
            this.databaseConnection
                .select()
                .from(collectionOrganisationMappingTable)
                .where(
                    and(
                        eq(
                            collectionOrganisationMappingTable.organisationId,
                            organiationId
                        ),
                        eq(
                            collectionOrganisationMappingTable.collection,
                            collectionEntityId
                        )
                    )
                ),
        ]);

        const collectionData = this.onlySingle(data[0]);
        const userRoleMapping = this.onlySingle(data[1]);

        if (userRoleMapping) return userRoleMapping.owner ? 'owner' : 'viewer';
        if (
            collectionData &&
            ['public', 'embedded'].includes(collectionData.visibility)
        ) {
            return 'other';
        }

        return null;
    }

    public async getOrganisationCollections(
        organisationId: OrganisationId,
        owner: boolean | null = null
    ) {
        const baseQuery = this.databaseConnection
            .select({
                collectionId: collectionOrganisationMappingTable.collection,
                owner: collectionOrganisationMappingTable.owner,
            })
            .from(collectionOrganisationMappingTable);
        return owner === null
            ? baseQuery.where(
                  eq(
                      collectionOrganisationMappingTable.organisationId,
                      organisationId
                  )
              )
            : baseQuery.where(
                  and(
                      eq(
                          collectionOrganisationMappingTable.organisationId,
                          organisationId
                      ),
                      eq(collectionOrganisationMappingTable.owner, owner)
                  )
              );
    }

    public async getCollectionOrganisations(
        collectionEntityId: CollectionEntityId
    ) {
        return this.databaseConnection
            .select({
                id: organisationTable.id,
                name: organisationTable.name,
                isOwner: collectionOrganisationMappingTable.owner,
                personalOrganisationOf:
                    organisationTable.personalOrganisationOf,
                personalOrganisationOfName: userTable.displayName,
            })
            .from(collectionOrganisationMappingTable)
            .innerJoin(
                organisationTable,
                eq(
                    collectionOrganisationMappingTable.organisationId,
                    organisationTable.id
                )
            )
            .leftJoin(
                userTable,
                eq(organisationTable.personalOrganisationOf, userTable.id)
            )
            .where(
                eq(
                    collectionOrganisationMappingTable.collection,
                    collectionEntityId
                )
            );
    }

    public async removeCollectionOrganisation(
        collectionEntityId: CollectionEntityId,
        organiationId: OrganisationId
    ) {
        return this.databaseConnection
            .delete(collectionOrganisationMappingTable)
            .where(
                and(
                    eq(
                        collectionOrganisationMappingTable.collection,
                        collectionEntityId
                    ),
                    eq(
                        collectionOrganisationMappingTable.organisationId,
                        organiationId
                    )
                )
            );
    }

    private latestCollectionVersionNumbers(opts: {
        allowDraftState?: boolean;
    }) {
        return this.databaseConnection.$with('latestSetVersionNumbers').as(
            this.databaseConnection
                .select({
                    entityId: collectionTable.entityId,
                    latestversion: max(collectionTable.version).as(
                        'latestversion'
                    ),
                })
                .from(collectionTable)
                .where(
                    opts.allowDraftState !== true
                        ? eq(collectionTable.draftState, false)
                        : sql`true`
                )
                .groupBy(collectionTable.entityId)
        );
    }

    private latestElementVersionNumbers() {
        return this.databaseConnection
            .$with('latest_exercise_element_template_version_numbers')
            .as(
                this.databaseConnection
                    .select({
                        entityId: elementTable.entityId,
                        latestversion: max(elementTable.version).as(
                            'latestversion'
                        ),
                    })
                    .from(elementTable)
                    .groupBy(elementTable.entityId)
            );
    }

    private collectionElementCounts() {
        return this.databaseConnection.$with('collection_element_counts').as(
            this.databaseConnection
                .select({
                    elementCount: count(
                        elementCollectionMappingTable.elementVersionId
                    ).as('elementCount'),
                    collectionVersionId:
                        elementCollectionMappingTable.collectionVersionId,
                })
                .from(elementCollectionMappingTable)
                .groupBy(elementCollectionMappingTable.collectionVersionId)
        );
    }

    private latestCollections(opts: { allowDraftState?: boolean }) {
        const latestCollectionVersionNumbers =
            this.latestCollectionVersionNumbers({
                allowDraftState: opts.allowDraftState,
            });

        return this.databaseConnection.$with('latestCollections').as(
            this.databaseConnection
                .with(latestCollectionVersionNumbers)
                .select(getTableColumns(collectionTable))
                .from(collectionTable)
                .innerJoin(
                    latestCollectionVersionNumbers,
                    and(
                        eq(
                            collectionTable.entityId,
                            latestCollectionVersionNumbers.entityId
                        ),
                        eq(
                            collectionTable.version,
                            latestCollectionVersionNumbers.latestversion
                        )
                    )
                )
        );
    }

    private latestElements() {
        const latestElementVersionNumbers = this.latestElementVersionNumbers();

        return this.databaseConnection
            .$with('latest_exercise_element_templates')
            .as(
                this.databaseConnection
                    .with(latestElementVersionNumbers)
                    .select(getTableColumns(elementTable))
                    .from(elementTable)
                    .innerJoin(
                        latestElementVersionNumbers,
                        and(
                            eq(
                                elementTable.entityId,
                                latestElementVersionNumbers.entityId
                            ),
                            eq(
                                elementTable.version,
                                latestElementVersionNumbers.latestversion
                            )
                        )
                    )
            );
    }

    public async getOrCreateDraftStateCollectionVersion(
        collectionEntityId: CollectionEntityId
    ): Promise<[CollectionVersion, boolean]> {
        // check if there exists a collection version in draftstate
        const draftStateCollectionVersion = this.onlySingle(
            await this.databaseConnection
                .select()
                .from(collectionTable)
                .where(
                    and(
                        eq(collectionTable.entityId, collectionEntityId),
                        eq(collectionTable.draftState, true)
                    )
                )
        );

        if (draftStateCollectionVersion === null) {
            const latestVersion = this.strict(
                await this.getLatestCollectionByEntityId(collectionEntityId)
            );

            const newCollection = this.onlySingleStrict(
                await this.databaseConnection
                    .insert(collectionTable)
                    .values({
                        ...latestVersion,
                        versionId: undefined, // versionId will be generated by the database
                        version: latestVersion.version + 1,
                        draftState: true,
                        visibility: 'private',
                    })
                    .returning()
            );

            await this.copyReferencesBetweenCollections(
                latestVersion.versionId,
                newCollection.versionId
            );

            await this.copyDependenciesBetweenCollections({
                sourceVersion: latestVersion.versionId,
                targetVersion: newCollection.versionId,
            });

            return [newCollection, true];
        }

        return [this.strict(draftStateCollectionVersion), false];
    }

    public async getCollectionVersionDirectDependencies(
        collectionVersionId: CollectionVersionId
    ) {
        const data = await this.databaseConnection
            .select()
            .from(collectionDependencyMappingTable)
            .where(
                eq(
                    collectionDependencyMappingTable.dependentCollectionVersionId,
                    collectionVersionId
                )
            );

        return data;
    }

    public async getParentCollectionsOfCollectionVersion(
        collectionEntityId: CollectionEntityId,
        recursive: boolean = false
    ): Promise<CollectionEntityId[]> {
        const data = await this.databaseConnection
            .select()
            .from(collectionDependencyMappingTable)
            .where(
                eq(
                    collectionDependencyMappingTable.collectionEntityId,
                    collectionEntityId
                )
            );

        const parentCollections = [
            ...data.map((d) => d.dependentCollectionEntityId),
        ];
        if (recursive) {
            await Promise.all(
                data.map(async (dependency) => {
                    const parentParents =
                        await this.getParentCollectionsOfCollectionVersion(
                            dependency.dependentCollectionEntityId,
                            true
                        );
                    parentCollections.push(...parentParents);
                })
            );
        }

        return parentCollections;
    }

    public async removeCollectionVersionDependency(
        dependentCollectionVersionId: CollectionVersionId,
        dependencyCollectionVersionId: CollectionVersionId
    ) {
        return this.databaseConnection
            .delete(collectionDependencyMappingTable)
            .where(
                and(
                    eq(
                        collectionDependencyMappingTable.dependentCollectionVersionId,
                        dependentCollectionVersionId
                    ),
                    eq(
                        collectionDependencyMappingTable.collectionVersionId,
                        dependencyCollectionVersionId
                    )
                )
            );
    }

    public async addCollectionVersionDependency(
        dependentCollectionVersionId: CollectionVersionId,
        dependencyCollectionVersionId: CollectionVersionId
    ) {
        const dependent = this.strict(
            await this.getCollectionByVersionId(dependentCollectionVersionId)
        );
        const dependency = this.strict(
            await this.getCollectionByVersionId(dependencyCollectionVersionId)
        );

        return this.onlySingle(
            await this.databaseConnection
                .insert(collectionDependencyMappingTable)
                .values({
                    collectionVersionId: dependency.versionId,
                    collectionEntityId: dependency.entityId,
                    dependentCollectionVersionId: dependent.versionId,
                    dependentCollectionEntityId: dependent.entityId,
                })
                .returning()
        );
    }

    private async checkElementVersionEditable(
        elementVersionId: ElementVersionId
    ) {
        const mappings = await this.databaseConnection
            .select()
            .from(elementCollectionMappingTable)
            .innerJoin(
                collectionTable,
                eq(
                    elementCollectionMappingTable.collectionVersionId,
                    collectionTable.versionId
                )
            )
            .where(
                eq(
                    elementCollectionMappingTable.elementVersionId,
                    elementVersionId
                )
            );

        return (
            mappings.length > 0 && // the elements needs to exist to be editable/updateable
            mappings.every((mapping) => mapping.collections.draftState)
        );
    }

    public async updateCollectionData(
        collectionVersionId: CollectionVersionId,
        data: Marketplace.Collection.EditableCollectionProperties
    ) {
        const collection = this.strict(
            await this.getCollectionByVersionId(collectionVersionId)
        );
        if (!canEditCollection(collection)) {
            throw new Error(
                'Cannot edit collection that is not in draft state'
            );
        }

        return this.onlySingle(
            await this.databaseConnection
                .update(collectionTable)
                .set({
                    title: data.title,
                    description: data.description,
                })
                .where(eq(collectionTable.versionId, collectionVersionId))
                .returning()
        );
    }

    public async updateElementContent(
        elementVersionId: ElementVersionId,
        data: TemplateVersionContent
    ) {
        return this.transaction(async (tx) => {
            const isEditable =
                await this.checkElementVersionEditable(elementVersionId);
            if (!isEditable) {
                throw new Error(
                    'Cannot edit element version that is part of a non-draft collection'
                );
            }

            const result = await tx.databaseConnection
                .update(elementTable)
                .set({
                    content: data,
                    title: data.name,
                })
                .where(eq(elementTable.versionId, elementVersionId))
                .returning();

            return this.onlySingle(result);
        });
    }

    public async saveDraftState(collectionEntityId: CollectionEntityId) {
        const result = await this.databaseConnection
            .update(collectionTable)
            .set({ draftState: false })
            .where(
                and(
                    eq(collectionTable.entityId, collectionEntityId),
                    eq(collectionTable.draftState, true)
                )
            )
            .returning();

        return this.onlySingleStrict(result);
    }

    public async revertDraftState(collectionEntityId: CollectionEntityId) {
        return this.databaseConnection.transaction(async (tx) => {
            // we need to fetch this before getting deletedElements
            // because of the foreign key constraint on elementCollectionMappingTable,
            // which would delete the mappings before we can get them
            const draftStateToBeDeleted = this.onlySingle(
                await tx
                    .select()
                    .from(collectionTable)
                    .where(
                        and(
                            eq(collectionTable.entityId, collectionEntityId),
                            eq(collectionTable.draftState, true)
                        )
                    )
            );

            if (!draftStateToBeDeleted)
                throw new Error('No draft state found to be deleted');

            const deletedElementMappings = await tx
                .delete(elementCollectionMappingTable)
                .where(
                    and(
                        eq(
                            elementCollectionMappingTable.collectionVersionId,
                            draftStateToBeDeleted.versionId
                        ),
                        // Only delete mappings for element-versions that
                        // are only referenced in this collection version
                        eq(elementCollectionMappingTable.isBaseReference, true)
                    )
                )
                .returning();

            const result = this.onlySingle(
                await tx
                    .delete(collectionTable)
                    .where(
                        and(
                            eq(collectionTable.entityId, collectionEntityId),
                            eq(collectionTable.draftState, true)
                        )
                    )
                    .returning()
            );

            if (!result) throw new Error('No draft state found to be deleted');

            await tx
                .delete(collectionDependencyMappingTable)
                .where(
                    eq(
                        collectionDependencyMappingTable.dependentCollectionVersionId,
                        result.versionId
                    )
                );

            await Promise.all(
                deletedElementMappings.map((m) =>
                    tx
                        .delete(elementTable)
                        .where(eq(elementTable.versionId, m.elementVersionId))
                )
            );

            return result;
        });
    }

    public async setOrganisationCollectionOwner(
        organisationId: OrganisationId,
        collectionEntityId: CollectionEntityId
    ) {
        return this.databaseConnection
            .insert(collectionOrganisationMappingTable)
            .values({
                collection: collectionEntityId,
                organisationId,
                owner: true,
            })
            .onConflictDoUpdate({
                target: [
                    collectionOrganisationMappingTable.collection,
                    collectionOrganisationMappingTable.organisationId,
                ],
                set: {
                    owner: true,
                },
            });
    }

    public async setOrganisationCollectionViewer(
        organisationId: OrganisationId,
        collectionEntityId: CollectionEntityId,
        opts: { allowDowngrade?: boolean } = { allowDowngrade: false }
    ) {
        const existingRelationship = await this.databaseConnection
            .select()
            .from(collectionOrganisationMappingTable)
            .where(
                and(
                    eq(
                        collectionOrganisationMappingTable.collection,
                        collectionEntityId
                    ),
                    eq(
                        collectionOrganisationMappingTable.organisationId,
                        organisationId
                    )
                )
            )
            .limit(1);

        const relationship = existingRelationship[0];

        if ((relationship?.owner ?? false) && !opts.allowDowngrade) {
            throw new Error(
                'Cannot downgrade collection-organisation relationship from owner to viewer without allowDowngrade flag set to true'
            );
        }

        return this.databaseConnection
            .insert(collectionOrganisationMappingTable)
            .values({
                collection: collectionEntityId,
                organisationId,
                owner: false,
            })
            .onConflictDoUpdate({
                target: [
                    collectionOrganisationMappingTable.collection,
                    collectionOrganisationMappingTable.organisationId,
                ],
                set: {
                    owner: false,
                },
            });
    }

    public async createFirstCollectionVersion(
        data: {
            title: string;
            description: string;
        },
        draftState: boolean = false
    ) {
        const result = await this.databaseConnection
            .insert(collectionTable)
            .values({
                title: data.title,
                description: data.description,
                stateVersion: currentStateVersion,
                version: 1,
                visibility: 'private',
                draftState,
            })
            .returning();

        return this.onlySingleStrict(result);
    }

    public async createElementVersion(data: {
        content: TemplateVersionContent;
        version: number;
        entityId?: ElementEntityId;
    }): Promise<TemplateVersion | null> {
        const result = await this.databaseConnection
            .insert(elementTable)
            .values({
                version: data.version,
                stateVersion: currentStateVersion,
                title: data.content.name,
                description: '',
                content: data.content,
                entityId: data.entityId,
            })
            .returning();

        return castImmutable(this.onlySingle(result));
    }

    public async getElementCollectionMapping(
        elementVersionId: ElementVersionId,
        collectionVersionId: CollectionVersionId
    ) {
        return this.onlySingleStrict(
            await this.databaseConnection
                .select()
                .from(elementCollectionMappingTable)
                .where(
                    and(
                        eq(
                            elementCollectionMappingTable.elementVersionId,
                            elementVersionId
                        ),
                        eq(
                            elementCollectionMappingTable.collectionVersionId,
                            collectionVersionId
                        )
                    )
                )
        );
    }

    public async attachElementToCollectionVersion(
        elementVersionId: ElementVersionId,
        collectionVersionId: CollectionVersionId,
        isBaseReference: boolean = true
    ) {
        // Check if the Set is in draft state, otherwise we cannot add the element to it
        const collection = this.onlySingleStrict(
            await this.databaseConnection
                .select()
                .from(collectionTable)
                .where(eq(collectionTable.versionId, collectionVersionId))
        );

        if (!canEditCollection(collection)) {
            throw new Error(
                'Can only add exercise objects to sets in draft state'
            );
        }

        const element = this.onlySingleStrict(
            await this.databaseConnection
                .select()
                .from(elementTable)
                .where(eq(elementTable.versionId, elementVersionId))
        );

        // if we already have a mapping the a different version of this element
        // mapped to this collection - delete it, so the latest added mapping takes precedence
        await this.databaseConnection
            .delete(elementCollectionMappingTable)
            .where(
                and(
                    eq(
                        elementCollectionMappingTable.collectionVersionId,
                        collectionVersionId
                    ),
                    eq(
                        elementCollectionMappingTable.elementEntityId,
                        element.entityId
                    )
                )
            );

        return this.databaseConnection
            .insert(elementCollectionMappingTable)
            .values({
                collectionEntityId: collection.entityId,
                collectionVersionId,
                elementEntityId: element.entityId,
                elementVersionId,
                isBaseReference,
            })
            .returning();
    }

    public async copyDependenciesBetweenCollections(data: {
        sourceVersion: CollectionVersionId;
        targetVersion: CollectionVersionId;
    }) {
        const {
            sourceVersion: sourceCollectionVersionId,
            targetVersion: targetCollectionVersionId,
        } = data;

        const targetCollection = this.strict(
            await this.getCollectionByVersionId(targetCollectionVersionId)
        );
        const dependencies = await this.getCollectionVersionDirectDependencies(
            sourceCollectionVersionId
        );

        return this.databaseConnection.transaction(async (tx) => {
            const inserts = [];
            for (const dependency of dependencies) {
                inserts.push(
                    tx.insert(collectionDependencyMappingTable).values({
                        collectionVersionId: dependency.collectionVersionId,
                        collectionEntityId: dependency.collectionEntityId,
                        dependentCollectionVersionId:
                            targetCollection.versionId,
                        dependentCollectionEntityId: targetCollection.entityId,
                    })
                );
            }
            return Promise.all(inserts);
        });
    }

    public async copyReferencesBetweenCollections(
        sourceSetVersionId: CollectionVersionId,
        targetSetVersionId: CollectionVersionId
    ) {
        await this.databaseConnection
            .insert(elementCollectionMappingTable)
            .select(
                this.databaseConnection
                    .select({
                        // WARNING: This is order-sensitive, based on the order in the schema
                        // and requires ALL fields (even defaulted ones) to be selected
                        collectionEntityId:
                            elementCollectionMappingTable.collectionEntityId,
                        collectionVersionId:
                            sql<string>`${targetSetVersionId}`.as(
                                'collectionVersionId'
                            ),
                        elementEntityId:
                            elementCollectionMappingTable.elementEntityId,
                        elementVersionId:
                            elementCollectionMappingTable.elementVersionId,
                        // We now want to set the base reference flag to false
                        // as these are not the original mappings of the element
                        //
                        // This is important so that if we write or delete the element(-reference!)
                        // we know not to affect the original collection version, but copy-on-write
                        isBaseReference: sql<boolean>`FALSE`.as(
                            'isBaseReference'
                        ),
                    } satisfies {
                        [
                            key in keyof typeof elementCollectionMappingTable.$inferInsert
                        ]: any;
                    })
                    .from(elementCollectionMappingTable)
                    .where(
                        eq(
                            elementCollectionMappingTable.collectionVersionId,
                            sourceSetVersionId
                        )
                    )
            );
    }

    /**
     * INFO: This method should really only be used
     * for creating a copy of a collection version
     *
     *   It creates copies of all elements inside the source collection
     *   version and maps those copies to the target collection version.
     */
    public async copyElementsBetweenCollections(data: {
        source: {
            entityId: CollectionEntityId;
            versionId: CollectionVersionId;
        };
        target: {
            entityId: CollectionEntityId;
            versionId: CollectionVersionId;
        };
    }) {
        await this.databaseConnection.transaction(async (tx) => {
            const targetSet = this.onlySingleStrict(
                await tx
                    .select()
                    .from(collectionTable)
                    .where(eq(collectionTable.versionId, data.target.versionId))
            );

            if (!canEditCollection(targetSet)) {
                throw new Error(
                    'Can only copy exercise objects to sets in draft state'
                );
            }

            const allCopyableElements = await tx
                .select()
                .from(elementTable)
                .innerJoin(
                    elementCollectionMappingTable,
                    eq(
                        elementCollectionMappingTable.elementVersionId,
                        elementTable.versionId
                    )
                )
                .where(
                    eq(
                        elementCollectionMappingTable.collectionVersionId,
                        data.source.versionId
                    )
                );

            const dag = new DAG(
                allCopyableElements.map((m) => String(m.elements.versionId))
            );

            for (const elem of allCopyableElements) {
                const dependencyVersionIds = getElementDependencies(
                    elem.elements.content
                );
                for (const vId of dependencyVersionIds) {
                    // If the node is NOT in the dag, then it
                    // is an external dependency,
                    // which we do not want to copy
                    if (Object.keys(dag.getNodes()).includes(vId)) {
                        dag.addEdge(elem.elements.versionId, vId);
                    }
                }
            }

            // These are now sorted in the order so that elements that are being
            // dependend upon receive their new versionId, so that we can use
            // that new versionId then as a replacement in those elements that
            // depend on the old versionId
            const topSortedElementIds = dag.topsort(undefined);

            // Mapping from old versionIds to the newly assigned versionIds
            const versionIdMapping: { [oldId in string]?: ElementVersionId } =
                {};

            const createdElementIds: VersionedElementPartial[] = [];

            for (const sortedElementId of topSortedElementIds) {
                const element = allCopyableElements.find(
                    (f) => f.elements.versionId === sortedElementId
                );
                if (element === undefined) {
                    throw new Error('previously existing element not found');
                }

                const newElementContent = replaceDependencies(
                    element.elements.content,
                    Object.entries(versionIdMapping).map((m) => ({
                        old: m[0] as ElementVersionId,
                        new: m[1]!,
                    }))
                );

                // we need this await here in the for loop to prevent
                // possible race condidtions with the mapping assignment
                // eslint-disable-next-line no-await-in-loop
                const sqlReturn = await tx
                    .insert(elementTable)
                    .values({
                        title: element.elements.title,
                        description: element.elements.description,
                        stateVersion: element.elements.stateVersion,
                        version: 1,
                        content: newElementContent,
                    })
                    .returning();

                const newElement = sqlReturn.at(0);

                if (newElement === undefined) {
                    throw new Error('element could not be created');
                }

                // Save the new Mapping so that we can replace
                // old dependencies to the old versionId for coming
                // elements to be copied (thats why topsort ;) )
                versionIdMapping[sortedElementId] = newElement.versionId;

                createdElementIds.push({
                    entityId: newElement.entityId,
                    versionId: newElement.versionId,
                });
            }

            // Attach the newly created elements to the collection
            if (createdElementIds.length > 0) {
                await tx.insert(elementCollectionMappingTable).values(
                    createdElementIds.map((element) => ({
                        collectionEntityId: data.target.entityId,
                        collectionVersionId: data.target.versionId,
                        elementEntityId: element.entityId,
                        elementVersionId: element.versionId,
                        isBaseReference: false,
                    }))
                );
            }
        });
    }

    public async getElementVersionByVersionId(
        elementVersionId: ElementVersionId
    ): Promise<TemplateVersion | null> {
        const result = await this.databaseConnection
            .select()
            .from(elementTable)
            .where(eq(elementTable.versionId, elementVersionId));

        return this.onlySingle(result);
    }

    public async deleteElementVersion(element: VersionedElementPartial) {
        return this.transaction(async (tx) =>
            tx.databaseConnection
                .delete(elementTable)
                .where(eq(elementTable.versionId, element.versionId))
        );
    }

    public async getCollectionByVersionId(versionId: CollectionVersionId) {
        const result = await this.databaseConnection
            .select()
            .from(collectionTable)
            .where(eq(collectionTable.versionId, versionId));

        return this.onlySingle(result);
    }

    public selectOwnerOfCollection(
        tx: DatabaseConnection | DatabaseTransaction,
        collectionEntityId: PgColumn
    ) {
        return tx
            .select()
            .from(collectionOrganisationMappingTable)
            .where(
                and(
                    eq(
                        collectionOrganisationMappingTable.collection,
                        collectionEntityId
                    ),
                    eq(collectionOrganisationMappingTable.owner, true)
                )
            )
            .as('ownerOrganisation');
    }

    public async getOwnerOfCollection(
        tx: DatabaseConnection | DatabaseTransaction | undefined,
        collectionEntityId: CollectionEntityId
    ) {
        return this.onlySingle(
            await (tx ?? this.databaseConnection)
                .select()
                .from(collectionOrganisationMappingTable)
                .where(
                    and(
                        eq(
                            collectionOrganisationMappingTable.collection,
                            collectionEntityId
                        ),
                        eq(collectionOrganisationMappingTable.owner, true)
                    )
                )
        );
    }

    public async getLatestCollectionsForOrganisation(
        organisationId: OrganisationId,
        opts?: { allowDraftState?: boolean; archived?: boolean }
    ): Promise<ExtendedCollectionVersion[]> {
        return this.transaction(async (tx) => {
            const latestCollections = tx.latestCollections({
                allowDraftState: opts?.allowDraftState ?? true,
            });

            const elementCounts = tx.collectionElementCounts();

            const result = await tx.databaseConnection
                .with(latestCollections, elementCounts)
                .select({
                    ...getTableColumns(collectionTable),
                    elementCount: elementCounts.elementCount,
                    ownerOrganisationId:
                        sql<OrganisationId>`"ownerOrganisation"."organisationId"`.as(
                            'ownerOrganisationId'
                        ),
                    userCollectionRelationships: {
                        name: organisationTable.name,
                        id: organisationTable.id,
                    },
                })
                .from(collectionOrganisationMappingTable)
                .leftJoin(
                    organisationTable,
                    eq(
                        organisationTable.id,
                        collectionOrganisationMappingTable.organisationId
                    )
                )
                .innerJoin(
                    latestCollections,
                    eq(
                        latestCollections.entityId,
                        collectionOrganisationMappingTable.collection
                    )
                )
                .innerJoin(
                    collectionTable,
                    eq(collectionTable.versionId, latestCollections.versionId)
                )
                .leftJoin(
                    elementCounts,
                    eq(
                        elementCounts.collectionVersionId,
                        collectionTable.versionId
                    )
                )
                .leftJoin(
                    this.selectOwnerOfCollection(
                        tx.databaseConnection,
                        collectionOrganisationMappingTable.collection
                    ),
                    sql`true`
                )
                .where(
                    and(
                        eq(
                            collectionOrganisationMappingTable.organisationId,
                            organisationId
                        ),
                        eq(collectionTable.archived, opts?.archived ?? false)
                    )
                );

            const extendedCollections = extendedCollectionVersionReducer(
                await Promise.all(
                    result.map(async (collection) => {
                        const relationship =
                            await tx.getOrganisationRoleInCollection(
                                collection.entityId,
                                organisationId
                            );

                        return {
                            ...collection,
                            // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- it can be null if the collection has no elements (leftJoin)
                            elementCount: collection.elementCount ?? 0,
                            relationship: relationship!,
                            userCollectionRelationships:
                                collection.userCollectionRelationships
                                    ? [collection.userCollectionRelationships]
                                    : [],
                        } satisfies ExtendedCollectionVersion;
                    })
                )
            );

            return extendedCollections;
        });
    }

    public async getLatestPublicCollections() {
        return this.transaction(async (tx) => {
            const latestCollections = tx.latestCollections({
                allowDraftState: false,
            });

            const elementCounts = tx.collectionElementCounts();

            const result = await tx.databaseConnection
                .with(latestCollections, elementCounts)
                .select({
                    ...getTableColumns(collectionTable),
                    elementCount: elementCounts.elementCount,
                    userCollectionRelationships: {
                        name: organisationTable.name,
                        id: organisationTable.id,
                    },
                })
                .from(collectionTable)
                .innerJoin(
                    latestCollections,
                    eq(latestCollections.entityId, collectionTable.entityId)
                )
                .innerJoin(
                    elementCounts,
                    eq(
                        elementCounts.collectionVersionId,
                        collectionTable.versionId
                    )
                )
                .leftJoin(
                    collectionOrganisationMappingTable,
                    and(
                        eq(
                            collectionOrganisationMappingTable.collection,
                            collectionTable.entityId
                        )
                    )
                )
                .leftJoin(
                    organisationTable,
                    eq(
                        organisationTable.id,
                        collectionOrganisationMappingTable.organisationId
                    )
                )
                .where(
                    and(
                        inArray(collectionTable.visibility, [
                            'public',
                            'embedded',
                        ]),
                        eq(collectionTable.archived, false)
                    )
                );

            return extendedCollectionVersionReducer(
                await Promise.all(
                    result.map(
                        async (collection) =>
                            ({
                                ...collection,
                                relationship: 'viewer',
                                ownerOrganisationId: (
                                    await this.getOwnerOfCollection(
                                        tx.databaseConnection,
                                        collection.entityId
                                    )
                                )?.organisationId,
                                // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- it can be null if the collection has no elements (leftJoin)
                                elementCount: collection.elementCount ?? 0,
                                userCollectionRelationships:
                                    collection.userCollectionRelationships
                                        ? [
                                              collection.userCollectionRelationships,
                                          ]
                                        : [],
                            }) satisfies ExtendedCollectionVersion
                    )
                )
            );
        });
    }

    public async getElementsOfCollectionVersion(
        collectionVersionId: CollectionVersionId
    ) {
        return this.databaseConnection
            .select(getTableColumns(elementTable))
            .from(elementTable)
            .leftJoin(
                elementCollectionMappingTable,
                eq(
                    elementTable.versionId,
                    elementCollectionMappingTable.elementVersionId
                )
            )
            .where(
                eq(
                    elementCollectionMappingTable.collectionVersionId,
                    collectionVersionId
                )
            );
    }

    public async getLatestElementVersion(entityId: ElementEntityId) {
        const latestElements = this.latestElements();
        const result = await this.databaseConnection
            .with(latestElements)
            .select()
            .from(latestElements)
            .where(eq(latestElements.entityId, entityId));

        return this.onlySingle(result);
    }

    public async unmapElementFromCollection(
        elementEntityId: ElementEntityId,
        collectionVersionId: CollectionVersionId
    ) {
        await this.databaseConnection.transaction(async (tx) => {
            await tx
                .delete(elementCollectionMappingTable)
                .where(
                    and(
                        eq(
                            elementCollectionMappingTable.elementEntityId,
                            elementEntityId
                        ),
                        eq(
                            elementCollectionMappingTable.collectionVersionId,
                            collectionVersionId
                        )
                    )
                );
        });
    }

    public async deleteCollection(entityId: CollectionEntityId) {
        await this.databaseConnection
            .delete(collectionTable)
            .where(eq(collectionTable.entityId, entityId));
    }

    public async getElementVersions(entityId: ElementEntityId) {
        const result = await this.databaseConnection
            .select()
            .from(elementTable)
            .where(eq(elementTable.entityId, entityId))
            .orderBy(desc(elementTable.version));

        return result;
    }

    public async setCollectionVisibility(
        collectionEntityId: CollectionEntityId,
        visibility: CollectionVisibility
    ): Promise<CollectionVersion> {
        return this.onlySingleStrict(
            await this.databaseConnection
                .update(collectionTable)
                .set({
                    visibility,
                })
                .where(eq(collectionTable.entityId, collectionEntityId))
                .returning()
        );
    }

    public async getLatestCollectionByEntityId(
        collectionEntityId: CollectionEntityId,
        opts?: { allowDraftState?: boolean }
    ): Promise<CollectionVersion | null> {
        const latestCollections = this.latestCollections({
            allowDraftState: opts?.allowDraftState ?? true,
        });

        return this.onlySingle(
            await this.databaseConnection
                .with(latestCollections)
                .select()
                .from(latestCollections)
                .where(eq(latestCollections.entityId, collectionEntityId))
        );
    }

    public async getLatestCollectionOfElementEntity(
        elementEntityId: ElementEntityId
    ): Promise<CollectionVersion | null> {
        return this.onlySingle(
            await this.databaseConnection
                .select(getTableColumns(collectionTable))
                .from(collectionTable)
                .innerJoin(
                    elementCollectionMappingTable,
                    eq(
                        collectionTable.versionId,
                        elementCollectionMappingTable.collectionVersionId
                    )
                )
                .where(
                    eq(
                        elementCollectionMappingTable.elementEntityId,
                        elementEntityId
                    )
                )
                .orderBy(desc(collectionTable.version))
                .limit(1)
        );
    }

    public async archiveCollection(
        collectionEntityId: CollectionEntityId,
        unarchive = false
    ): Promise<CollectionVersion[] | null> {
        return this.databaseConnection
            .update(collectionTable)
            .set({
                archived: !unarchive,
            })
            .where(eq(collectionTable.entityId, collectionEntityId))
            .returning();
    }

    /**
     * This is marked as unsafe as to prevent its use in production code (apart from upgrading scripts)
     * as it it retrieves all elements regardless of their versions, collection mappings, etc.,
     * and thus can lead to unintended results if used incorrectly.
     */
    public async UNSAFE_getAllElements() {
        return this.databaseConnection.select().from(elementTable);
    }

    /**
     * This should only be used in upgrading scripts!
     *
     * It WILL break the integrity of collections and
     * exercises if used incorrectly
     */
    public async UNSAFE_overwriteElements(
        stateVersion: number,
        elementContents: TemplateVersionContent[]
    ): Promise<number> {
        return this.databaseConnection.transaction(async (tx) => {
            // from https://orm.drizzle.team/docs/guides/update-many-with-different-value
            if (elementContents.length === 0) {
                return 0;
            }

            const sqlChunks: SQL[] = [];
            const ids: ElementVersionId[] = [];

            sqlChunks.push(sql`(case`);

            for (const unsafeContent of elementContents) {
                const versionId = unsafeContent.entity?.versionId;
                if (versionId === undefined) {
                    console.error(
                        'versionId is required for UNSAFE_overwriteElements',
                        unsafeContent
                    );
                    continue;
                }

                const safeContent = { ...unsafeContent };
                delete safeContent.entity;

                sqlChunks.push(
                    sql`when ${elementTable.versionId} = ${versionId} then ${JSON.stringify(safeContent)}::jsonb`
                );
                ids.push(versionId);
            }

            sqlChunks.push(sql`end)`);

            const finalSql: SQL = sql.join(sqlChunks, sql.raw(' '));

            const result = await tx
                .update(elementTable)
                .set({ content: finalSql, stateVersion })
                .where(inArray(elementTable.versionId, ids))
                .returning();
            return result.length;
        });
    }

    public async getAllAccessibleElementsOfTypeOfUser<
        T extends TemplateVersionContent['type'],
    >(userId: string, elementType: T) {
        // User -belongs to-> Organisation -has-> Collection -has-> Element (-has property-> type)
        const elementsOfType = await this.databaseConnection
            .select(getTableColumns(elementTable))
            .from(organisationMembershipTable)
            .leftJoin(
                collectionOrganisationMappingTable,
                eq(
                    collectionOrganisationMappingTable.organisationId,
                    organisationMembershipTable.organisationId
                )
            )
            .leftJoin(
                elementCollectionMappingTable,
                eq(
                    elementCollectionMappingTable.collectionEntityId,
                    collectionOrganisationMappingTable.collection
                )
            )
            .innerJoin(
                elementTable,
                eq(
                    elementTable.versionId,
                    elementCollectionMappingTable.elementVersionId
                )
            )
            .where(
                and(
                    eq(organisationMembershipTable.userId, userId),
                    sql`${elementTable.content}->>'type' = ${elementType}`
                )
            );

        return elementsOfType as TypedTemplateVersion<
            TemplateVersionContent & { type: T }
        >[];
    }
}
