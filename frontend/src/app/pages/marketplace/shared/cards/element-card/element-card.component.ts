import {
    Component,
    computed,
    inject,
    Injector,
    input,
    ChangeDetectionStrategy,
} from '@angular/core';
import {
    TemplateVersion,
    gatherAllCollectionElements,
    VersionedCollectionPartial,
    MarketplaceElementContent,
    CollectionElements,
} from 'fuesim-digital-shared';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { NgComponentOutlet } from '@angular/common';
import {
    GenericElementCardComponent,
    GenericElementCardIndicator,
    GenericElementCardOutputInjectionToken,
} from '../generic-element-card/generic-element-card.component';
import { ConfirmationModalService } from '../../../../../core/confirmation-modal/confirmation-modal.service';
import { CollectionService } from '../../../../../core/collection.service';
import { EditingVersionedElementModalData } from '../../modals/editor-modals/base-versioned-element-submodal';
// it's a necessary evil
// eslint-disable-next-line import-x/no-cycle
import { openSelectCollectionModal } from '../../modals/marketplace-select-collection-modal/select-collection-modal';
import { openVersionedElementModal } from '../../modals/editor-modals/versioned-element-modal/open-versioned-element-model';
import { getMarketplaceComponentDefinition } from '../../definitions';

@Component({
    selector: 'app-element-card',
    imports: [NgComponentOutlet],
    templateUrl: './element-card.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './element-card.component.scss',
})
export class ElementCardComponent {
    private readonly ngbModalService = inject(NgbModal);
    private readonly collectionService = inject(CollectionService);
    private readonly confirmationService = inject(ConfirmationModalService);

    public readonly collectionElements = input<CollectionElements | null>(null);

    public readonly collection = input<VersionedCollectionPartial>();
    public readonly element = input.required<TemplateVersion>();
    public readonly mode = input<
        EditingVersionedElementModalData<any>['mode'] | 'static'
    >('static');
    public readonly hideVersionHistory = input<boolean>(false);
    public readonly showIndicator = input.required<
        GenericElementCardIndicator | undefined
    >();

    public readonly effectiveIndicator = computed(() => this.showIndicator());

    public readonly small = input<boolean>(false);

    public readonly genericElementCardComponent = GenericElementCardComponent;

    public readonly availableCollectionElements = computed(() => {
        const collectionElements = this.collectionElements();
        if (!collectionElements) return [];
        return gatherAllCollectionElements(collectionElements);
    });

    public readonly genericElementCardInput = computed(() => {
        const definition = getMarketplaceComponentDefinition(
            this.element().content
        );
        const elementCard = definition.elementCard(this.element());
        return {
            ...elementCard,
            imageUrl: elementCard.image
                ? this.collectionService.getImageUrl(
                      elementCard.image,
                      this.availableCollectionElements()
                  )
                : '',
            editable: this.mode() === 'edit',
            showIndicator: this.effectiveIndicator(),
            small: this.small(),
            showSecondaryActions: this.mode() !== 'static',
        };
    });

    public readonly genericElementCardOutputInjector = Injector.create({
        providers: [
            {
                provide: GenericElementCardOutputInjectionToken,
                useValue: {
                    click: () => this.openEditor(),
                    delete: async () => this.deleteElement(),
                    duplicate: async () => this.duplicateElement(),
                    duplicateExternal: async () =>
                        this.duplicateElementExternal(),
                    restore: async () => this.restoreElement(),
                },
            },
        ],
    });

    private getCollection(): VersionedCollectionPartial {
        const collection = this.collection();
        if (!collection) {
            throw new Error('Collection input is required for this action');
        }
        return collection;
    }

    public openEditor() {
        const mode = this.mode();
        if (mode === 'static') return;

        const collection = this.getCollection();

        openVersionedElementModal(
            this.ngbModalService,
            this.confirmationService,
            {
                mode: this.showIndicator() === 'ghost' ? 'view' : mode,
                type: this.element().content.type,
                onSubmit: async (data, conflictResolution) => {
                    this.collectionService.updateElement(
                        this.element().entityId,
                        data,
                        collection.entityId,
                        conflictResolution
                    );
                },
                collection,
                element: this.element(),
                availableCollectionElements: this.availableCollectionElements(),
                hideVersionHistory: this.hideVersionHistory(),
            } satisfies EditingVersionedElementModalData<MarketplaceElementContent>,
            {
                size: this.hideVersionHistory() ? 'lg' : 'xl',
            }
        );
    }

    public async deleteElement() {
        const collection = this.getCollection();

        const confirmation = await this.confirmationService.confirm({
            title: 'Element löschen',
            description: `Möchten Sie das Element "${this.element().title}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`,
            confirmationButtonText: 'Unwiderruflich löschen',
        });
        if (!confirmation) return;
        const result = await this.collectionService.deleteElement(
            this.element().entityId,
            collection.entityId
        );
        if (result.requiresConfirmation.length > 0) {
            const cascadingConfirmation =
                await this.confirmationService.confirm({
                    title: 'Element in weiteren Elementen verwendet',
                    description: `Das Element "${this.element().title}" wird in folgenden Elementen verwendet: ${result.requiresConfirmation.map((e) => `"${e.title}"`).join(', ')}. Wenn Sie es jetzt löschen, wird es auch aus diesen weiteren Elemente entfernt. Möchten Sie es trotzdem löschen?`,
                    confirmationButtonText: `Unwiderruflich aus ${result.requiresConfirmation.length} Elementen löschen`,
                });

            if (!cascadingConfirmation) return;
            await this.collectionService.deleteElement(
                this.element().entityId,
                collection.entityId,
                result.requiresConfirmation.map((e) => e.versionId)
            );
        }
    }

    public async restoreElement() {
        const collection = this.getCollection();

        await this.collectionService.restoreDeletedElement(
            collection.entityId,
            this.element().entityId,
            this.element().versionId
        );
    }

    public async duplicateElement() {
        const collection = this.getCollection();

        await this.collectionService.duplicateElement({
            originCollectionEntity: collection.entityId,
            element: this.element(),
        });
    }

    public async duplicateElementExternal() {
        const result = await openSelectCollectionModal(this.ngbModalService, {
            allowCreate: true,
            title: 'Element in andere Sammlung duplizieren',
            restrictToEditable: true,
            selectionInfoText:
                'Möchten Sie das Element in diese Sammlung duplizieren?',
        });

        if (result === null) return;
        await this.collectionService.duplicateElement({
            originCollectionEntity: this.getCollection().entityId,
            element: this.element(),
            targetCollectionEntity: result.entityId,
        });
    }
}
