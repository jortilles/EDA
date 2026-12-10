import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DropdownModule } from 'primeng/dropdown';
import { LogService, DashboardService, AlertService } from '@eda/services/service.index';
import { SpinnerService } from '@eda/services/shared/spinner.service';
import { IconComponent } from '@eda/shared/components/icon/icon.component';
import { LogPeriodFilterComponent, LogDateRangeChange } from '../../pages/logs/log-period-filter/log-period-filter.component';
import { DashboardVersionViewerDialog } from '../dashboard-version-viewer/dashboard-version-viewer.dialog';

const ACTION_LABELS: { [key: string]: string } = {
    created: $localize`:@@dashboardVersionActionCreated:Creado`,
    updated: $localize`:@@dashboardVersionActionUpdated:Actualizado`,
    deleted: $localize`:@@dashboardVersionActionDeleted:Eliminado`,
};

@Component({
    standalone: true,
    selector: 'app-dashboard-version-log',
    templateUrl: './dashboard-version-log.component.html',
    styleUrls: ['./dashboard-version-log.component.css'],
    imports: [
        CommonModule, FormsModule,
        DropdownModule, IconComponent,
        LogPeriodFilterComponent, DashboardVersionViewerDialog
    ]
})
export class DashboardVersionLogComponent {

    // When set, scopes the whole component to a single dashboard (the sidebar's "Gestor de versiones")
    // and hides the dashboard filter. Left undefined for the global admin tab.
    @Input() lockedDashboardId?: string;

    public versions: any[] = [];
    public selectedVersionId: string | null = null;

    public searchTerm: string = '';
    public selectedDashboardId: string | null = null;
    public dashboardOptions: { label: string, value: string }[] = [];

    public sortConfig: { field: string, direction: 'asc' | 'desc' } | null = { field: 'date', direction: 'desc' };
    public currentPage: number = 1;
    public itemsPerPage: number = 20;
    public readonly pageSizeOptions = [10, 20, 50, 100, 500];

    public searchPlaceholder: string = $localize`:@@FilterColumn:Buscar...`;
    public dashboardFilterPlaceholder: string = $localize`:@@dashboardVersionFilterByDashboard:Filtrar por informe`;

    public readonly cols: any[] = [
        { field: 'date', header: $localize`:@@Date:Fecha` },
        { field: 'dashboardTitle', header: $localize`:@@dashboardVersionReportName:Informe` },
        { field: 'action', header: $localize`:@@LogsAction:Acción` },
        { field: 'author', header: $localize`:@@LogsAuthor:Autor` },
    ];

    constructor(
        private logService: LogService,
        private dashboardService: DashboardService,
        private alertService: AlertService,
        private spinnerService: SpinnerService,
    ) { }

    // The first load is triggered by app-log-period-filter's own initial emit (onDateRangeChange),
    // for both the locked (single dashboard) and global modes.

    public actionLabel(action: string): string {
        return ACTION_LABELS[action] || action || '-';
    }

    public onDateRangeChange(change: LogDateRangeChange) {
        this.currentPage = 1;
        const params: any = change.useExactDate
            ? { date: change.date }
            : { startDate: change.startDate, endDate: change.endDate };
        this.loadVersions(params);
    }

    private loadVersions(dateParams: any = {}) {
        this.spinnerService.on();
        const request$ = this.lockedDashboardId
            ? this.dashboardService.getVersionsForDashboard(this.lockedDashboardId, dateParams)
            : this.logService.getDashboardVersions(dateParams);

        request$.subscribe(
            (resp: any[]) => {
                this.versions = resp || [];
                this.rebuildDashboardOptions();
                this.spinnerService.off();
            },
            (err) => {
                this.alertService.addError(err);
                this.spinnerService.off();
            }
        );
    }

    private rebuildDashboardOptions() {
        if (this.lockedDashboardId) return;
        const seen = new Map<string, string>();
        this.versions.forEach(v => {
            if (v.dashboardId && !seen.has(v.dashboardId)) {
                seen.set(v.dashboardId, v.dashboardTitle || v.dashboardId);
            }
        });
        this.dashboardOptions = Array.from(seen.entries()).map(([value, label]) => ({ label, value }));
    }

    get dashboardFilteredVersions(): any[] {
        if (!this.selectedDashboardId) return this.versions;
        return this.versions.filter(v => v.dashboardId === this.selectedDashboardId);
    }

    get searchedVersions(): any[] {
        const term = this.searchTerm.trim().toLowerCase();
        if (!term) return this.dashboardFilteredVersions;
        return this.dashboardFilteredVersions.filter(v =>
            ['dashboardTitle', 'action', 'author'].some(field => (v?.[field] || '').toString().toLowerCase().includes(term))
        );
    }

    get sortedVersions(): any[] {
        if (!this.sortConfig) return this.searchedVersions;
        const { field, direction } = this.sortConfig;
        const order = direction === 'asc' ? 1 : -1;
        return [...this.searchedVersions].sort((a, b) => {
            if (field === 'date') {
                return (new Date(a?.date).getTime() - new Date(b?.date).getTime()) * order;
            }
            const first = (a?.[field] ?? '').toString().toLowerCase();
            const second = (b?.[field] ?? '').toString().toLowerCase();
            if (first < second) return -1 * order;
            if (first > second) return 1 * order;
            return 0;
        });
    }

    get paginatedVersions(): any[] {
        const start = (this.currentPage - 1) * this.itemsPerPage;
        return this.sortedVersions.slice(start, start + this.itemsPerPage);
    }

    get pageNumbers(): number[] {
        return Array.from({ length: this.totalPages() }, (_, i) => i + 1);
    }

    totalPages(): number {
        return Math.max(1, Math.ceil(this.sortedVersions.length / this.itemsPerPage));
    }

    setPage(page: number) {
        this.currentPage = page;
    }

    onSearchChange() {
        this.currentPage = 1;
    }

    onDashboardFilterChange() {
        this.currentPage = 1;
    }

    handleSort(field: string) {
        this.sortConfig = this.sortConfig?.field === field && this.sortConfig.direction === 'asc'
            ? { field, direction: 'desc' }
            : { field, direction: 'asc' };
    }

    openVersion(version: any) {
        this.selectedVersionId = version._id;
    }

    onViewerClosed() {
        this.selectedVersionId = null;
    }
}
