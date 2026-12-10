import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';
import { lastValueFrom } from 'rxjs';
import { saveAs } from 'file-saver';
import Swal from 'sweetalert2';
import { Router } from '@angular/router';
import { AlertService, DashboardService } from '@eda/services/service.index';
import { SpinnerService } from '@eda/services/shared/spinner.service';
import { DashboardSaveAsDialog } from '@eda/components/dashboard-save-as/dashboard-save-as.dialog';

@Component({
    standalone: true,
    selector: 'app-dashboard-version-viewer',
    templateUrl: './dashboard-version-viewer.dialog.html',
    styleUrls: ['./dashboard-version-viewer.dialog.css'],
    imports: [CommonModule, DialogModule, TooltipModule, DashboardSaveAsDialog]
})
export class DashboardVersionViewerDialog implements OnChanges {

    @Input() versionId: string | null = null;
    @Output() closed = new EventEmitter<void>();

    public visible: boolean = false;
    public loading: boolean = false;
    public version: any = null;
    public jsonText: string = '';
    public isSaveAsDialogVisible: boolean = false;

    public dialogHeader: string = $localize`:@@dashboardVersionViewerTitle:Versión del informe`;

    public actionLabels: { [key: string]: string } = {
        created: $localize`:@@dashboardVersionActionCreated:Creado`,
        updated: $localize`:@@dashboardVersionActionUpdated:Actualizado`,
        deleted: $localize`:@@dashboardVersionActionDeleted:Eliminado`,
    };

    public downloadTooltip: string = $localize`:@@dashboardVersionDownloadTooltip:Descarga esta versión como archivo JSON`;
    public saveAsTooltip: string = $localize`:@@dashboardVersionSaveAsTooltip:Crea un nuevo informe a partir de esta versión`;
    public overwriteEnabledTooltip: string = $localize`:@@dashboardVersionOverwriteEnabledTooltip:Sobrescribe el informe actual con el contenido de esta versión`;
    public overwriteDisabledTooltip: string = $localize`:@@dashboardVersionOverwriteDisabledTooltip:Esta ya es la versión actual del informe; no hay nada que sobrescribir`;

    public get canOverwrite(): boolean {
        return !!this.version?.snapshot && !this.version?.isLatest;
    }

    public get overwriteTooltip(): string {
        return this.canOverwrite ? this.overwriteEnabledTooltip : this.overwriteDisabledTooltip;
    }

    constructor(
        private dashboardService: DashboardService,
        private alertService: AlertService,
        private spinnerService: SpinnerService,
        private router: Router,
    ) { }

    ngOnChanges(): void {
        if (this.versionId) {
            this.visible = true;
            this.loadVersion();
        }
    }

    private loadVersion() {
        this.loading = true;
        this.version = null;
        this.jsonText = '';
        this.spinnerService.on();
        this.dashboardService.getVersionDetail(this.versionId).subscribe(
            (resp: any) => {
                this.version = resp;
                this.jsonText = JSON.stringify(resp?.snapshot ?? null, null, 2);
                this.loading = false;
                this.spinnerService.off();
            },
            (err) => {
                this.alertService.addError(err);
                this.loading = false;
                this.spinnerService.off();
                this.onHide();
            }
        );
    }

    public onHide() {
        this.visible = false;
        this.version = null;
        this.jsonText = '';
        this.closed.emit();
    }

    public downloadJson() {
        if (!this.version?.snapshot) return;
        const blob = new Blob([this.jsonText], { type: 'application/json;charset=utf-8;' });
        const safeTitle = (this.version.dashboardTitle || 'dashboard').replace(/[^a-z0-9_-]+/gi, '_');
        const dateStr = this.version.date ? new Date(this.version.date).toISOString().slice(0, 19).replace(/[:T]/g, '-') : Date.now();
        saveAs(blob, `${safeTitle}_${dateStr}.json`);
    }

    public overwriteCurrentDashboard() {
        if (!this.canOverwrite) return;

        Swal.fire({
            title: $localize`:@@Sure:¿Estás seguro?`,
            text: $localize`:@@dashboardVersionOverwriteWarning:Vas a sobrescribir el informe actual con esta versión. Se perderán los cambios posteriores.`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: $localize`:@@dashboardVersionOverwriteConfirm:Sí, sobrescribir`,
            cancelButtonText: $localize`:@@cancelarBtn:Cancelar`
        }).then(async (result) => {
            if (!result.value) return;
            try {
                this.spinnerService.on();
                const body = {
                    config: { ...this.version.snapshot.config, modifiedAt: new Date().toISOString() },
                    group: this.version.snapshot.group,
                };
                await lastValueFrom(this.dashboardService.updateDashboard(this.version.dashboardId, body));
                this.spinnerService.off();
                this.alertService.addSuccess($localize`:@@dashboardVersionOverwriteSuccess:Informe restaurado correctamente`);
                this.onHide();
                window.location.reload();
            } catch (err) {
                this.spinnerService.off();
                this.alertService.addError(err);
            }
        });
    }

    public openSaveAs() {
        if (!this.version?.snapshot) return;
        this.isSaveAsDialogVisible = true;
    }

    public async saveAsNewDashboard(newDashboard: any) {
        this.isSaveAsDialogVisible = false;
        if (!newDashboard) return;

        try {
            this.spinnerService.on();
            const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
            const bodyNew = {
                config: {
                    ...this.version.snapshot.config,
                    title: newDashboard.name,
                    visible: newDashboard.visible,
                    author: currentUser?.name,
                    createdAt: new Date().toISOString(),
                    modifiedAt: new Date().toISOString(),
                },
                group: (newDashboard.group || []).map((g: any) => g._id ?? g),
            };
            const res: any = await lastValueFrom(this.dashboardService.addNewDashboard(bodyNew));
            this.spinnerService.off();
            this.alertService.addSuccess($localize`:@@dahsboardSaved:Informe guardado correctamente`);
            this.onHide();
            this.router.navigate(['/dashboard/', res.dashboard._id]).then(() => {
                window.location.reload();
            });
        } catch (err) {
            this.spinnerService.off();
            this.alertService.addError(err);
        }
    }
}
