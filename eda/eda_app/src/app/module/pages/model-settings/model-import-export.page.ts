
import { Component, inject, OnInit, signal, Type, ViewEncapsulation } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';

import { FormsModule } from '@angular/forms';
import { DashboardService, DataSourceService } from '@eda/services/service.index';
import { DataSourceNamesService } from '@eda/services/shared/datasource-names.service';
import { DropdownModule } from 'primeng/dropdown';
import { lastValueFrom } from 'rxjs/internal/lastValueFrom';
import { IconComponent } from '@eda/shared/components/icon/icon.component';
import { AlertService } from '@eda/services/service.index';
import { MondrianImportComponent } from '../../../plugins/mondrian-import/mondrian-import.component';
import { RemoteTransferType } from '@eda/services/api/remote-transfer.service';
import { RemoteSendDialogComponent } from './remote-send-dialog/remote-send-dialog.component';
import { describeTransferReport } from './transfer-report';
import { ImportConflictDialogComponent } from '@eda/shared/components/eda-dialogs/import-conflict-dialog/import-conflict-dialog.component';
import { ImportConflictDecision, ImportConflictType, runImportWithConflicts } from '@eda/services/api/import-conflict';

/** A model importer contributed by a plugin, shown as a collapsible panel on this page. */
interface ImportPlugin {
  key: string;
  label: string;
  description?: string;
  icon: string;
  component: Type<any>;
}

@Component({
  selector: 'app-model-import-export',
  templateUrl: './model-import-export.page.html',
  standalone: true,
  imports: [FormsModule, DropdownModule, IconComponent, NgComponentOutlet, RemoteSendDialogComponent, ImportConflictDialogComponent],
  styleUrls: ['./model-import-export.page.css'],
  encapsulation: ViewEncapsulation.None
})
export class ModelImportExportPage implements OnInit {
  private dataSourceNamesService = inject(DataSourceNamesService);
  private dashboardService = inject(DashboardService);
  private dataSourceService = inject(DataSourceService);
  private alertService = inject(AlertService);

  /** Importers provided by plugins (e.g. Mondrian), each one in a collapsible panel */
  importPlugins: ImportPlugin[] = [
    {
      key: 'mondrian-import',
      label: $localize`:@@mondrianTitle:Importar modelos de datos de Mondrian`,
      description: $localize`:@@mondrianSubtitle:Traduce un esquema OLAP de Mondrian (Pentaho) a una nueva fuente de datos de Edalitics`,
      component: MondrianImportComponent,
      icon: 'import'
    }
  ];
  /** Keys of the expanded plugin panels; all collapsed by default */
  expandedPlugins = signal<Set<string>>(new Set());

  // State signals
  modelTab = signal<'export' | 'import'>('export');
  dashboardTab = signal<'export' | 'import'>('export');
  selectedModel = signal<string>('');
  selectedDashboard = signal<string>('');
  modelFile = signal<File | null>(null);
  modelFileName = signal<string>('');
  dashboardFile = signal<File | null>(null);
  dashboardFileName = signal<string>('');
  dashboardData = signal<any>(null);
  isDraggingDashboard = signal<boolean>(false);
  isDraggingModel = signal<boolean>(false);
  // Object being sent to another Edalitics instance (null = send dialog closed)
  remoteSend = signal<{ type: RemoteTransferType; id: string; name: string } | null>(null);
  // Name conflict of an import waiting for the user's decision (null = dialog closed)
  importConflict = signal<{ type: ImportConflictType; name: string; resolve: (d: ImportConflictDecision | null) => void } | null>(null);

  private globalDSRoute = '/datasource';
  public downloadJsonDashboardHref: any;
  public dataSources: any[] = [];
  public dashboards: any[] = [];

  ngOnInit(): void {
    this.loadData();
  }

  private async loadData() {
    const data = await lastValueFrom(this.dataSourceNamesService.getModelsNames());
    this.dataSources = data.ds
      .map(elem => ({ label: elem.model_name, value: elem._id }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    const data2 = await lastValueFrom(this.dashboardService.getDashboards());
    const dashboards = [].concat.apply([], [data2.private, data2.group, data2.open, data2.common]);

    this.dashboards = dashboards
      .map(elem => ({ label: elem.config.title, value: elem }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
  }

  isPluginExpanded(key: string): boolean {
    return this.expandedPlugins().has(key);
  }

  togglePlugin(key: string) {
    const expanded = new Set(this.expandedPlugins());
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    this.expandedPlugins.set(expanded);
  }

  // Methods to switch tabs
  setModelTab(tab: 'export' | 'import') {
    this.modelTab.set(tab);
  }

  setDashboardTab(tab: 'export' | 'import') {
    this.dashboardTab.set(tab);
  }

  // Methods to select models/dashboards
  setSelectedModel(value: string) {
    this.selectedModel.set(value);
  }

  setSelectedDashboard(value: string) {
    this.selectedDashboard.set(value);
  }

  // Methods to handle drag & drop events
  handleDrag(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  handleDragIn(e: DragEvent, type: 'model' | 'dashboard') {
    e.preventDefault();
    e.stopPropagation();
    if (type === 'model') {
      this.isDraggingModel.set(true);
    } else {
      this.isDraggingDashboard.set(true);
    }
  }

  handleDragOut(e: DragEvent, type: 'model' | 'dashboard') {
    e.preventDefault();
    e.stopPropagation();
    if (type === 'model') {
      this.isDraggingModel.set(false);
    } else {
      this.isDraggingDashboard.set(false);
    }
  }

  handleDrop(e: DragEvent, type: 'model' | 'dashboard') {
    e.preventDefault();
    e.stopPropagation();

    if (type === 'model') {
      this.isDraggingModel.set(false);
    } else {
      this.isDraggingDashboard.set(false);
    }

    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFiles(files[0], type);
    }
  }

  handleFileSelect(e: Event, type: 'model' | 'dashboard') {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (files && files.length > 0) {
      this.handleFiles(files[0], type);
      input.value = '';
    }
  }

  handleFiles(file: File, type: 'model' | 'dashboard') {
    if (type === 'model') {
      this.modelFileName.set(file.name);
      this.modelFile.set(file);
    } else {
      this.dashboardFileName.set(file.name);
      this.dashboardFile.set(file);
    }
  }

  // Methods to send models/dashboards to another Edalitics instance
  openModelSend() {
    const id = this.selectedModel();
    if (!id) {
      this.alertService.addError($localize`:@@selectModelToExport:Por favor selecciona un modelo para exportar`);
      return;
    }
    const name = this.dataSources.find(ds => ds.value === id)?.label || id;
    this.remoteSend.set({ type: 'datasource', id, name });
  }

  openDashboardSend() {
    const dashboard = this.selectedDashboard() as any;
    if (!dashboard?._id) {
      this.alertService.addError($localize`:@@selectDashboardToExport:Por favor selecciona un dashboard para exportar`);
      return;
    }
    this.remoteSend.set({ type: 'dashboard', id: dashboard._id, name: dashboard.config?.title || dashboard._id });
  }

  closeRemoteSend() {
    this.remoteSend.set(null);
  }

  // Methods to handle export/import
handleModelExport() {
  const selected = this.selectedModel();
  if (!selected) {
    this.alertService.addError($localize`:@@selectModelToExport:Por favor selecciona un modelo para exportar`)
    return;
  }

  const id = selected; 
  // Export version: password masked and permissions labelled with user / group names and emails
  this.dataSourceService.exportDataSource(id).subscribe(
    (data: any) => {
      const theJSON = JSON.stringify(data.dataSource);
      const blob = new Blob([theJSON], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = 'modelo.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      this.alertService.addSuccess($localize`:@@modelExportedSucessfully:Modelo exportado correctamente`)
    },
    err => {
      this.alertService.addError($localize`:@@problemExportingModel:Ocurrió un problema al exportar el modelo`)
    }
  );
}


handleDashboardExport() {
  const dashboardId = this.selectedDashboard()['_id'];
  if (!dashboardId) {
    this.alertService.addError($localize`:@@selectDashboardToExport:Por favor selecciona un dashboard para exportar`)
    return;
  }

  // Export version: labelled with the names of its groups and owner
  this.dashboardService.exportDashboard(dashboardId).subscribe(
    data => {
      const theJSON = JSON.stringify(data.dashboard);
      const blob = new Blob([theJSON], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = this.selectedDashboard()['config'].title + '.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      this.alertService.addSuccess($localize`:@@dashboardExportedSuccessfully:Dashboard exportado correctamente`)
    },
    err => {
      this.alertService.addError($localize`:@@selectDashboardToExport:Por favor selecciona un dashboard para exportar`)
    }
  );
}




handleModelImport() {
  if (!this.modelFile()) {
      this.alertService.addError($localize`:@@selectFileImport:Por favor selecciona un archivo para importar`)
    return;
  }

  // Old onModelFilesAdded() modified, separate logic?
  const fileReader = new FileReader();
  fileReader.onload = () => {
    try {
      const json = JSON.parse(fileReader.result as string);
      const modelId = json._id;
      const tables = json.ds.model.tables;
      const modelInconsistencies: string[] = [];
      let isInconsistentDM = true;
      

      // Iterate dashboards to check integrity
      this.dashboards.forEach(({ value }) => {
        this.dashboardService.getDashboard(value._id).subscribe({
          next: ({ dashboard }) => {
            if (modelId === dashboard.config.ds._id) {
              dashboard.config.panel.forEach(panel => {
                panel.content.query.query.fields.forEach(field => {
                  const table = tables.find(t => t.table_name === field.table_id);
                  if (!table) {
                    isInconsistentDM = false;
                    if (!modelInconsistencies.includes(dashboard.config.title)) {
                      modelInconsistencies.push(dashboard.config.title);
                    }
                  } else {
                    const column = table.columns.find(c => c.column_name === field.column_name);
                    if (!column) {
                      isInconsistentDM = false;
                      if (!modelInconsistencies.includes(dashboard.config.title)) {
                        modelInconsistencies.push(dashboard.config.title);
                      }
                    }
                  }
                });
              });
            }
          },
          error: () => this.alertService.addError($localize`:@@errorVerifyingModelIntegrity:Error al verificar integridad del modelo`)
        });
      });

      // Import keeping the _id; users and groups are matched by email / name in this instance.
      // A model with the same id or name is only overwritten (or the import renamed) when the user decides it
      runImportWithConflicts(
        decision => lastValueFrom(this.dataSourceService.importDataSource(json, decision)),
        conflict => this.askImportConflict('datasource', conflict.name)
      ).then((res: any) => {
        if (!res) {
          this.alertService.addInfo($localize`:@@importCancelled:Importación cancelada`);
          return;
        }
        this.alertService.addSuccess($localize`:@@modelImportedSuccessfully:Modelo importado correctamente`);
        if (res?.passwordRequired) {
          this.alertService.addWarning($localize`:@@importSetPasswordReminder:Es un modelo nuevo: la contraseña no se importa, establece la contraseña de la conexión del modelo.`);
        }
        this.showTransferReport('datasource', res);
        this.loadData();
      }).catch(() => this.alertService.addError($localize`:@@errorImportModel:Ha ocurrido un error al importar el modelo`));
    } catch {
      this.alertService.addError($localize`:@@noCorrectJsonFormat:El archivo no tiene un formato JSON válido`);
    }
  };
  fileReader.readAsText(this.modelFile());

  // Clean fields
  this.modelFileName.set('');
  this.modelFile.set(null);
}



handleDashboardImport() {
  if (!this.dashboardFile()) {
    this.alertService.addError($localize`:@@selectFileImport:Por favor selecciona un archivo para importar`);
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const importedDashboard = JSON.parse(reader.result as string);

      // Save the imported dashboard in memory
      this.dashboardFile.set(importedDashboard);

      // Import keeping the _id; groups are matched by name and the owner by email in this instance.
      // A dashboard with the same id or title is only overwritten (or the import renamed) when the user decides it
      runImportWithConflicts(
        decision => lastValueFrom(this.dashboardService.importDashboard(importedDashboard, decision)),
        conflict => this.askImportConflict('dashboard', conflict.name)
      ).then((res: any) => {
        if (!res) {
          this.alertService.addInfo($localize`:@@importCancelled:Importación cancelada`);
          return;
        }
        if (res?.created) {
          this.alertService.addSuccess($localize`:@@dashboardCreatedSuccessfully:Dashboard creado correctamente`);
        } else {
          this.alertService.addSuccess($localize`:@@dashboardUpdatedSuccessfully:Dashboard actualizado correctamente`);
        }
        if (res?.dataSourceMissing) {
          this.alertService.addWarning($localize`:@@importDataSourceMissing:El modelo de datos de este dashboard no existe. Importa también el modelo de datos.`);
        }
        this.showTransferReport('dashboard', res);
        this.loadData();
      }).catch(err => {
        this.alertService.addError($localize`:@@notPossibleImportDashboard:No se pudo importar el dashboard:` + ' ' + (err?.text || ''))
      });
    } catch (e) {
      this.alertService.addError($localize`:@@noValidJsonFormat:El archivo no tiene un formato JSON válido:` + e.message + 'error')
    }
  };

  reader.onerror = () => {
    this.alertService.addError($localize`:@@notPossibleReadFile:No se pudo leer el archivo seleccionado`)
  };
  reader.readAsText(this.dashboardFile());

  // Clean fields
  this.dashboardFile.set(null);
  this.dashboardFileName.set('');
}

  /** Opens the name conflict dialog and waits for the user's decision (null = import cancelled) */
  private askImportConflict(type: ImportConflictType, name: string): Promise<ImportConflictDecision | null> {
    return new Promise(resolve => this.importConflict.set({ type, name, resolve }));
  }

  onImportConflictDecided(decision: ImportConflictDecision | null) {
    const pending = this.importConflict();
    this.importConflict.set(null);
    pending?.resolve(decision);
  }

  /** Shows which users / groups were matched or not found in this instance */
  private showTransferReport(type: RemoteTransferType, res: any) {
    const { info, warnings } = describeTransferReport(type, res?.permissions, res?.ownerMatched, res?.maps);
    info.forEach(line => this.alertService.addInfo(line));
    warnings.forEach(line => this.alertService.addWarning(line));
  }

  // Method to show notifications
  showToast(title: string, message: string, type: 'success' | 'error') {
    // Simple toast implementation
    const toast = document.createElement('div');
    const bgColor = type === 'success' ? 'bg-[#00BFB3]' : 'bg-red-500';
    toast.className = `fixed bottom-4 right-4 ${bgColor} text-white p-4 rounded-md shadow-lg z-50 flex flex-col`;
    toast.innerHTML = `
      <h4 class="font-semibold">${title}</h4>
      <p>${message}</p>
    `;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('opacity-0', 'transition-opacity', 'duration-300');
      setTimeout(() => document.body.removeChild(toast), 300);
    }, 3000);
  }
}