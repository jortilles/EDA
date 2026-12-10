import { Component, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { DragDropModule, CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { EdaDialog2Component, EdaDialogCloseEvent } from '@eda/shared/components/shared-components.index';
import { DashboardPrivacy } from '@eda/models/dashboard-models/eda-tabs-panel';

interface DashboardOption {
    id: string;
    title: string;
    tags: string[];
    privacy: DashboardPrivacy;
}

@Component({
    standalone: true,
    selector: 'app-edit-tabs-dialog',
    templateUrl: './edit-tabs-dialog.component.html',
    styleUrls: ['./edit-tabs-dialog.component.css'],
    imports: [
    FormsModule,
    DialogModule,
    EdaDialog2Component,
    DropdownModule,
    InputTextModule,
    DragDropModule
]
})
export class EditTabsDialogComponent implements OnInit {
    @Input() controller: any;

    public header = $localize`:@@TabsPanelConfig:Configuración de pestañas`;

    public allDashboards: DashboardOption[] = [];
    public availableTags: any[] = [];

    public filterTag: string = null;
    public filterPrivacy: DashboardPrivacy | 'all' = 'open';
    public selectedDashboardIds: string[] = [];

    public isOpeningNewTab: boolean = false;

    public privacyOptions = [
        { label: $localize`:@@privacyOptionAll:Todos`, value: 'all' as const },
        { label: $localize`:@@privacyOptionOpen:Público`, value: 'open' as DashboardPrivacy },
        { label: $localize`:@@privacyOptionCommon:Común`, value: 'common' as DashboardPrivacy },
        { label: $localize`:@@privacyOptionPrivate:Privado`, value: 'private' as DashboardPrivacy },
        { label: $localize`:@@privacyOptionGroup:Grupo`, value: 'group' as DashboardPrivacy }
    ];

    public get availableDashboards(): DashboardOption[] {
        if (!this.filterTag && !this.filterPrivacy) return [];

        return this.allDashboards.filter(db => {
            if (this.selectedDashboardIds.includes(db.id)) return false;

            if (this.filterTag) {
                if (this.filterTag === 'all') return true;
                return db.tags.includes(this.filterTag);
            }
            if (this.filterPrivacy === 'all') {
                return true;
            }
            return db.privacy === this.filterPrivacy;
        });
    }

    public get selectedDashboards(): DashboardOption[] {
        return this.selectedDashboardIds
            .map(id => this.allDashboards.find(db => db.id === id))
            .filter(db => !!db);
    }

    ngOnInit(): void {
        this.allDashboards = this.controller.params.allDashboards || [];
        const tags = (this.controller.params.availableTags || []).map(tag => ({
            label: tag,
            value: tag
        }));
        this.availableTags = [{ label: $localize`:@@privacyOptionAll:Todos`, value: 'all' }, ...tags];
        this.selectedDashboardIds = [...(this.controller.params.selectedDashboardIds || [])];
        this.isOpeningNewTab = this.controller.params.isOpeningNewTab || false;
    }

    public onPrivacyChange(): void {
        if (this.filterPrivacy) {
            this.filterTag = null;
        }
    }

    public onTagChange(): void {
        if (this.filterTag) {
            this.filterPrivacy = null;
        }
    }

    public addDashboard(db: DashboardOption): void {
        if (!this.selectedDashboardIds.includes(db.id)) {
            this.selectedDashboardIds.push(db.id);
        }
    }

    public removeDashboard(db: DashboardOption): void {
        this.selectedDashboardIds = this.selectedDashboardIds.filter(id => id !== db.id);
    }

    public drop(event: CdkDragDrop<string[]>): void {
        moveItemInArray(this.selectedDashboardIds, event.previousIndex, event.currentIndex);
    }

    public getPrivacyLabel(privacy: DashboardPrivacy): string {
        return this.privacyOptions.find(o => o.value === privacy)?.label || privacy;
    }

    public onClose(event: EdaDialogCloseEvent, response?: any): void {
        return this.controller.close(event, response);
    }

    public saveConfig(): void {
        this.onClose(EdaDialogCloseEvent.UPDATE, {
            selectedDashboardIds: this.selectedDashboardIds,
            isOpeningNewTab: this.isOpeningNewTab
        });
    }

    public closeConfig(): void {
        this.onClose(EdaDialogCloseEvent.NONE);
    }

    switchMode(): void {
        this.isOpeningNewTab = !this.isOpeningNewTab;
    }
}
