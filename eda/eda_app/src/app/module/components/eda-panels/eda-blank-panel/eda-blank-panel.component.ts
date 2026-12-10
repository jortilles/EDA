// Angular
import { Component, Input, Output, EventEmitter, ViewChild, OnInit, OnChanges, AfterViewChecked, SimpleChanges, inject, computed, CUSTOM_ELEMENTS_SCHEMA, ChangeDetectorRef, ElementRef, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, NgClass } from '@angular/common';
import { FormsModule, ReactiveFormsModule, UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { DragDropModule, CdkDrag, CdkDragDrop, moveItemInArray, transferArrayItem, copyArrayItem } from '@angular/cdk/drag-drop';
import { ActivatedRoute } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import * as _ from 'lodash';
import Swal from 'sweetalert2';
// PrimeNG
import { ButtonModule } from 'primeng/button';
import { Dropdown, DropdownModule } from 'primeng/dropdown';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmationService, SharedModule } from 'primeng/api';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { TreeModule } from 'primeng/tree';
// Eda config
import { AGG_TYPES, NULL_VALUE, EMPTY_VALUE, SHOW_LOCK_IN_PANEL_HEADER, SHOW_HIDDEN_FIELDS_BUTTON, SHOW_HIDDEN_FIELDS_BUTTON_ADMIN_ONLY, ALLOWED_QUERY_MODES, SHOW_WHAT_IF, ALLOWED_JOIN_TYPES, KPI_CONFIG } from '@eda/configs/customizable/customizable_merged';
import { resolveQueryMode } from '@eda/shared/utils/query-mode.util';

import {Column, EdaPanel, InjectEdaPanel } from '@eda/models/model.index';

import { PanelChart } from './panel-charts/panel-chart';
import { PanelOptions } from './panel-utils/panel-menu-options';
import { TableConfig } from './panel-charts/chart-configuration-models/table-config';
import { ChartConfig } from './panel-charts/chart-configuration-models/chart-config';
import { KpiConfig } from './panel-charts/chart-configuration-models/kpi-config';
import { DynamicTextConfig } from './panel-charts/chart-configuration-models/dynamicText-config';
import { LinkedDashboardProps } from '@eda/components/eda-panels/eda-blank-panel/link-dashboards/link-dashboard-props';
// Eda Services
import { EdaChartType, FilterType, OrdenationType, StyleProviderService, PanelStyleOverride } from '@eda/services/service.index';
import { DashboardService, ChartUtilsService, AlertService, SpinnerService, FileUtiles, QueryBuilderService, UserService } from '@eda/services/service.index';
import { GroupService } from '@eda/services/api/group.service';
import { QueryService } from '@eda/services/api/query.service';
import { IaFormStateService } from '@eda/services/shared/IaFormState.service'; 

// Standalone components
import { EdaDialog2Component, EdaDialogController, EdaContextMenu, EdaDialogCloseEvent, EdaContextMenuComponent, CodeEditorComponent} from '@eda/shared/components/shared-components.index';
import { rangeDateFormats } from '@eda/shared/components/date-picker/date-picker.index';
import { FocusOnShowDirective } from '@eda/shared/directives/autofocus.directive';
import { EdaInputText } from '@eda/shared/components/eda-input/eda-input-text';
import { PanelChartComponent } from './panel-charts/panel-chart.component';
import { DragDropComponent } from '@eda/components/drag-drop/drag-drop.component';
import { ColumnDialogComponent } from '@eda/components/component.index';
import { FilterDialogComponent } from '@eda/components/component.index';
import { WhatIfDialogComponent } from '@eda/components/component.index';
import { FilterMapperDialog } from '@eda/components/filter-mapper-dialog/filter-mapper.dialog';
import { FilterMapperComponent } from '@eda/components/filter-mapper/filter-mapper.component';
import { ChatEdaAIComponent } from '@eda/components/ebp-chatgpt/chat-eda-ai.component';
import { LinkDashboardsComponent } from '@eda/components/component.index';
import { DashboardPage } from 'app/module/pages/dashboard/dashboard.page';
import { EdadynamicTextComponent } from '@eda/components/component.index';
import { EdaTitlePanelComponent } from '@eda/components/component.index';
import { PanelMenuModule } from 'primeng/panelmenu';
import { OverlayPanelModule } from 'primeng/overlaypanel';
import { ChartTypeSelectorDialogComponent } from './chart-type-selector-dialog/chart-type-selector-dialog.component';
import { SourceFieldsDialogComponent } from './source-fields-dialog/source-fields-dialog.component';
import { PromptComponent } from '@eda/components/prompt/prompt.component';
import { FilterAndOrDialogComponent } from './filter-and-or-dialog/filter-and-or-dialog.component';
import { ClickFilterConfigDialog } from './click-filter-config-dialog/click-filter-config.dialog';
import { EdaFilterAndOrComponent } from '../../eda-filter-and-or/eda-filter-and-or.component';

// Panel Utils
import { TableUtils } from './panel-utils/tables-utils';
import { QueryUtils } from './panel-utils/query-utils';
import { GroupedSubtotalsUtils } from './panel-utils/grouped-subtotals-utils';
import { EbpUtils } from './panel-utils/ebp-utils';
import { ChartsConfigUtils, CUSTOM_CHART_CONFIG_FIELDS, readCustomFields } from './panel-utils/charts-config-utils';
import { PanelInteractionUtils } from './panel-utils/panel-interaction-utils';
import { NavigationUtils } from './panel-utils/navigation-utils';
import { ClickFilterUtils } from './panel-utils/click-filter-utils';

//
import { WarningDialogComponent } from '@eda/components/component.index';
import { IconComponent } from '@eda/shared/components/icon/icon.component';

// Tests
import { MapEditDialogComponent } from '@eda/components/component.index';
import { MapCoordDialogComponent } from '@eda/components/component.index';
import { ChartDialogComponent } from '@eda/components/component.index';
import { TreeTableDialogComponent } from '@eda/components/component.index';
import { dynamicTextDialogComponent } from '@eda/components/component.index';
import { TableDialogComponent } from '@eda/components/component.index';
import { TableGradientDialogComponent } from '@eda/components/component.index';
import { KpiEditDialogComponent } from '@eda/components/component.index';
import { PanelEditStyleDialogComponent } from './panel-edit-style-dialog/panel-edit-style-dialog.component';
import { CategoryChartType, getChartCategoryValues } from './panel-charts/chart-category-values.util';
import { resultColumnKey } from '@eda/services/utils/result-column-key';
export interface IPanelAction {
    code: string;
    data: any;
}

interface ChatMessage {
    id?: string | number;
    role: 'user' | 'assistant' | 'system' | 'error';
    content: string;
    timestamp?: number;
}

const DIALOGS_COMPONENTS = [
    ChartDialogComponent, MapCoordDialogComponent, MapEditDialogComponent,
    TreeTableDialogComponent, dynamicTextDialogComponent, TableDialogComponent,
    TableGradientDialogComponent, WarningDialogComponent, KpiEditDialogComponent
];
const ANGULAR_MODULES = [FormsModule, ReactiveFormsModule, CommonModule, NgClass];
const PRIMENG_MODULES = [ ButtonModule, DragDropModule, DropdownModule, TooltipModule, SharedModule, TreeModule, ProgressSpinnerModule, PanelMenuModule, OverlayPanelModule];
const STANDALONE_COMPONENTS = [
    EdaDialog2Component, WhatIfDialogComponent, ChatEdaAIComponent, FilterMapperComponent, EdadynamicTextComponent, EdaTitlePanelComponent,
    PanelChartComponent, EdaContextMenuComponent, FilterMapperDialog, ColumnDialogComponent, FilterDialogComponent, LinkDashboardsComponent,
    DragDropComponent, ChartTypeSelectorDialogComponent, SourceFieldsDialogComponent,
    IconComponent, FocusOnShowDirective, PromptComponent,
    FilterAndOrDialogComponent, CodeEditorComponent, ClickFilterConfigDialog, PanelEditStyleDialogComponent,
]
// Label for each possible query mode value. Not client-configurable — ALLOWED_QUERY_MODES (customizable_default.ts) decides which values are enabled and in what order.
export const QUERY_MODE_LABELS: any[] = [
    { label: $localize`:@@PanelModeSelectorEDA:Modo EDA`, value: 'EDA' },
    { label: $localize`:@@PanelModeSelectorSQL:Modo SQL`, value: 'SQL' },
    { label: $localize`:@@PanelModeSelectorTree:Modo Árbol`, value: 'TREE' },
]

@Component({
    standalone: true,
    imports : [ STANDALONE_COMPONENTS,PRIMENG_MODULES, ANGULAR_MODULES, DIALOGS_COMPONENTS],
    selector: 'eda-blank-panel',
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
    templateUrl: './eda-blank-panel.component.html',
    styleUrls: ['./eda-blank-panel.component.css'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EdaBlankPanelComponent implements OnInit, OnChanges, AfterViewChecked {
    /** Reference to the dashboard root element (used for image capture during Excel export) */
    public elRef = inject(ElementRef);

    @ViewChild('PanelChartComponent', { static: false }) panelChart: PanelChartComponent;
    @ViewChild('panelChartComponentPreview', { static: false }) panelChartPreview: PanelChartComponent;
    @ViewChild('op', { static: false }) op: any;
    @ViewChild(DragDropComponent) dragDrop: DragDropComponent;



    @Input() panelContent: any = {};
    @Input() panelText: any;
    /** panelContent/panelText merged with panel.styleOverride, without mutating the shared global objects. */
    public effectivePanelContent: any = {};
    public effectivePanelText: any = {};
    @Input() dashboard: DashboardPage;
    @Input() panel: EdaPanel;
    @Input() inject: InjectEdaPanel;
    @Input() availableChatGpt: any;
    @Output() remove: EventEmitter<any> = new EventEmitter();
    @Output() duplicate: EventEmitter<any> = new EventEmitter();
    @Output() action: EventEmitter<IPanelAction> = new EventEmitter<IPanelAction>();
    @Output() panelConfigChanged: EventEmitter<any> = new EventEmitter<IPanelAction>();
    @Output() rootTableFirstSet: EventEmitter<string> = new EventEmitter<string>();
    @Output() rootTableCleared: EventEmitter<void> = new EventEmitter<void>();

    /** Properties injected into the dialog with chart-specific properties. */
    public configController: EdaDialogController;
    public filterController: EdaDialogController;
    public chartController: EdaDialogController;
    public tableController: EdaDialogController;
    /** Read once by renderChart() then cleared — see PanelChart.groupedSubtotalsPreview. */
    private pendingGroupedSubtotalsPreview?: { cleanRows: any[], mergedRows: any[] };
    /** Read once by renderChart() then cleared — see PanelChart.groupedSubtotalsPreloadedLevels. */
    private pendingGroupedSubtotalsPreloadedLevels?: any[];
    public warningController: EdaDialogController;
    public mapController: EdaDialogController;
    public mapCoordController: EdaDialogController;
    public kpiController: EdaDialogController;
    public dynamicTextController: EdaDialogController;
    public panelStyleController: EdaDialogController;
    public linkDashboardController: EdaDialogController;
    public treeTableController: EdaDialogController;
    public contextMenu: EdaContextMenu;
    public lodash: any = _;

    // public screenWidth: number = window.innerWidth;  Used to display the screen width for debugging purposes.

    public dataSource: any;
    public isImported: boolean = false;
    public readonly: boolean = false;
    public extraStyles;
    public indextab = 0;

    public inputs: any = {};
    /**Dashbard emitter */
    // public actualSize : {litle:boolean, medium:boolean}

    /** Page variables */
    public titleClick: boolean = false;
    public descriptionClick: boolean = false;
    public title: string = '';
    // Display variables
    public display_v = {
        page_dialog: false, // page dialog
        saved_panel: false, // saved panel
        btnSave: false, // save button
        aggreg_dialog: false, // aggregation dialog
        whatIf_dialog: false,
        calendar: false, // calendars inputs
        between: false, // between inputs
        filterValue: true,
        joinType:true,
        filterButton: true,
        minispinner: false, // mini spinner panel
        responsive: false, // responsive option
        chart: '', // Change between chart or table
        disablePreview: true,
        disableQueryInfo: true,
        notSaved: false,
        minispinnerSQL: false,
        advancedSetting: 0,
        filterMapperDialog: false,
        showQueryContainer: false,
        filterAndOr_dialog: false,
        clickFilterConfigDialog: false,
    };

    public index: number;
    public description: string;
    public chartForm: UntypedFormGroup;
    public previousChartForm: UntypedFormGroup;
    public userSelectedTable: string;

    /**Strings */
    public editQuery: string = $localize`:@@EditQuery:Editar consulta`;
    public editSQLQuery: string = $localize`:@@EditSQLQuery:EDITAR CONSULTA SQL`;

    public limitRowsInfo: string = $localize`:@@limitRowsInfo:Establece un Top n para la consulta`;
    public draggFields: string = $localize`:@@dragFields:Arrastre aquí los atributos que quiera ver en su panel`;
    public draggFilters: string = $localize`:@@draggFilters:Arrastre aquí los atributos sobre los que quiera filtrar`;
    public draggResultSorting: string = $localize`:@@draggFilters:Arrastre aquí los atributos sobre los que quiere ordenar`;
    public ptooltipSQLmode: string = $localize`:@@sqlTooltip:Al cambiar de modo perderás la configuración de la consulta actual`;
    public ptooltipViewQuery: string = $localize`:@@ptooltipViewQuery:Ver consulta SQL`
    public ptooltipOrderByControl: string = $localize`:@@ptooltipOrderByControl:Arrastra aquí los atributos por los que quieres ordenar los resultados y colócalos en el orden que prefieras. En cada uno puedes elegir ascendente (ASC), descendente (DESC) o dejarlo sin indicar.`
    public aggregationText: string = $localize`:@@aggregationText:Agregación`;
    public textBetween: string = $localize`:@@textBetween:Entre`
    public yesText: string = $localize`:@@si:Si`;
    public noText: string = $localize`:@@no:No`;
    public emptyStringString: string = $localize`:@@emptyStringTxt:Vacío`
    /** Query Variables */
    public tables: any[] = [];
    public tablesToShow: any[] = [];
    public tablesToShowBase: any[] = [];
    public assertedTables: any[] = [];
    public columns: any[] = [];
    public aggregationsTypes: any[] = [];
    public filtredColumns: Column[] = [];
    public resultSortingColumns: any[] = [];
    public ordenationTypes: OrdenationType[];
    public currentQuery: any[] = [];
    public currentSQLQuery: string = '';
    public queryLimit: number = 5000; // 5.000 by default
    public groupByEnabled: boolean = true;
    public dynamicFilters: boolean = true;
    public dynamicFiltersAvailable: boolean; // True when the dashboard has at least one EDA panel. Set in ngOnInit.

    public queryModes: any[] = ALLOWED_QUERY_MODES.map(v => QUERY_MODE_LABELS.find(l => l.value === v));

    public selectedQueryMode: string = ALLOWED_QUERY_MODES[0];

    /** Keeps PrimeNG's keyboard focus on the selected mode so it doesn't look like two modes are selected. */
    public syncQueryModeFocus(dropdown: Dropdown): void {
        dropdown.focusedOptionIndex.set(dropdown.findSelectedOptionIndex());
    }

    // Depreacted use selectedQueryMode instead of
    // public modeSQL: boolean;
    public sqlOriginTables: any[];
    public sqlOriginTable: any;
    public sqlIndicationOpenSection = 'general';

    /** Chart Variables */
    public chartTypes: EdaChartType[]; // All posible chartTypes
    public chartData: any[] = [];  // Data for Charts
    public chartLabels: string[] = []; // Labels for Charts
    public graficos: any = {}; // Inject for Charts
    public filterTypes: FilterType[];
    public selectedFilters: any[] = [];
    public globalFilters: any[] = [];
    public sortedFilters: any[] = [];
    public globalFiltersBackup: any[];
    public temporalSortedFilters: any[] = [];
    public filterValue: any = {};
    public tableInput: string;
    public columnInput: string;

    public loadingNodes: boolean = false;
    public rootTable: any;
    public tableNodes: any = [];
    public displayedTableNodes: any[] = [];
    public selectedTableNode: any;
    public nodeJoins: any[] = [];

    public color: any = { r: 255, g: 0, b: 0.3 };

    /*Deep copies for panel and color configuration to recover panel when edit changes are cancelled*/
    public panelDeepCopy: any = {};
    public colorsDeepCopy: any = {};

    public queryFromServer: string = '';
    
    // Message history.
    public promptMessages: ChatMessage[] = []; 

    // join types 
    joinTypeOptions: any[] = [
        { icon: 'pi pi-align-left', label: 'Left', joinType: 'left' },
        { icon: 'pi pi-align-center', label: 'Inner', joinType: 'inner' },
        { icon: 'pi pi-align-right', label: 'Right', joinType: 'right' }
    ].filter(option => ALLOWED_JOIN_TYPES.includes(option.joinType));

    public joinType = (this.joinTypeOptions.find(o => o.joinType === 'inner') ?? this.joinTypeOptions[0])?.joinType; // default init in Inner, or first allowed type

    
    /**panel chart component configuration */
    public panelChartConfig: PanelChart = new PanelChart();

    /* Navigation state is not saved at runtime. */
    public navState: Array<{
        rootKey: string;
        navPath: any[];
        currentIndex: number;
        navFilters: any[];
    }> = [];

    /* Date-based navigation state (runtime year → month → day) */
    public dateNavState: Array<{
        columnKey: string;
        initialFormat: string;
        formatChain: string[];
        currentFormatIndex: number;
        navFilters: any[];
    }> = [];

    
    public connectionProperties: any;

    // ChatGPT dialog
    public isVisibleEbpChatGpt = false;
    public dataChatGpt: any;
    public chartTypeSelectorController: EdaDialogController;
    public sourceFieldsController: EdaDialogController;

    // for the drag-drop component
    public axes:any[]=[]; 
    public newAxesChanged: boolean = false;
    public graphicType: string; // We extract the chart type at initialization and at runtime execution.
    public copyConfigCrossTable: any = {};
    public dragAndDropAvailable: boolean = false;

    private route = inject(ActivatedRoute);
    private formBuilder = inject(UntypedFormBuilder);
    private iaFormStateService = inject(IaFormStateService);

    public editingTitle: boolean = false;
    public promptAvailable = computed(() => this.iaFormStateService.formData().AVAILABLE);

    readonly showLockInHeader = SHOW_LOCK_IN_PANEL_HEADER;
    readonly showHiddenFieldsButton = SHOW_HIDDEN_FIELDS_BUTTON;
    readonly showHiddenFieldsButtonAdminOnly = SHOW_HIDDEN_FIELDS_BUTTON_ADMIN_ONLY;
    public showHiddenColumn: boolean = false;


    constructor(
        public queryBuilder: QueryBuilderService,
        public fileUtiles: FileUtiles,
        public dashboardService: DashboardService,
        public queryService: QueryService,
        public chartUtils: ChartUtilsService,
        public styleProviderService: StyleProviderService,
        public alertService: AlertService,
        public spinnerService: SpinnerService,
        public groupService: GroupService,
        public userService: UserService,
        private confirmationService: ConfirmationService,
        private cdr: ChangeDetectorRef,
    ) {
        this.initializeBlankPanelUtils();
        this.initializeInputs();
        this.connectionProperties = computed(() => this.route.snapshot.paramMap.get('cnproperties'));

        this.dashboardService.notSaved.subscribe(
            (data) => { this.display_v.notSaved = data; this.cdr.markForCheck(); },
            (err) => this.alertService.addError(err)
        );
    }

    /** Marca este panel para revisión bajo OnPush. Necesario porque el dashboard padre (y
     *  utilidades externas como query-utils.ts/panel-menu-options.ts) mutan el estado de este
     *  panel fuera de cualquier evento de su propia plantilla (tras un await, desde otro
     *  componente, etc.), lo cual OnPush no detecta por sí solo. */
    public markDirty(): void {
        this.cdr.markForCheck();
    }

    public async setPanelDataSource() {
        if (!this.dataSource) {
            const panelDataSource = this.panel.dataSource?._id;

            if (panelDataSource && panelDataSource !== this.inject.dataSource._id) {
                this.dataSource = await lastValueFrom(this.dashboardService.getDataSource(panelDataSource));
                this.isImported = true;
            } else {
                this.dataSource = this.inject.dataSource;
            }
        }
    }

    async ngOnInit() {
        this.index = 0;
        this.readonly = this.panel.readonly;
        this.dynamicFiltersAvailable = this.dashboard.dynamicFiltersAvailable();
        if (this.panel.description === undefined) this.panel.description = '';
        this.recomputeEffectiveStyles();

        await this.setTablesData();

        /**If panel comes from server */
        if (this.panel.content) {
            try {
                const contentQuery = this.panel.content.query;

                // resolveQueryMode ensures compatibility with legacy dashboards where queryMode is not provided.
                const modeSQL = contentQuery.query.modeSQL;
                const queryMode = contentQuery.query.queryMode;
                this.selectedQueryMode = resolveQueryMode(queryMode, modeSQL);

                if (this.selectedQueryMode == 'TREE') {
                    this.rootTable = contentQuery.query.rootTable;
                }

                this.sortedFilters = contentQuery.query.sortedFilters || [];

            if (modeSQL || queryMode == 'SQL') {
                this.currentSQLQuery = contentQuery.query.SQLexpression;
                // Fields may arrive empty (saved that way, or stripped by the server for tables
                // forbidden to the user); only resolve the origin table when a first field exists.
                const firstField = contentQuery.query.fields?.[0];
                this.sqlOriginTable = firstField ? this.sqlOriginTables.find(t => t.value === firstField.table_id) : undefined;
                this.cdr.detectChanges();
            }
            this.loadChartsData(this.panel.content);
            this.dynamicFilters = this.panel.content.dynamicFilters ?? true;
            this.resultSortingColumns = this.panel.content.resultSortingColumns ?? [];
            } catch(e){
                console.error('Error loading panel conent: ');
                throw e;
            }
        }

        this.contextMenu = new EdaContextMenu({
            header: $localize`:@@panelOptions0:OPCIONES DEL PANEL`,
            contextMenuItems: PanelOptions.generateMenu(this)
        });

        this.extraStyles =
            ['knob', 'radar'].includes(this.panel.content?.chart) ? { minHeight: '55vh', minWidth: '55vw', display: 'inline-block', alignItems: 'center' } :
            ['kpi'].includes(this.panel.content?.chart) ? {height: '100%', width: '100%', alignContent: 'center'} : 
            {height: '100%', width: '100%'};
        
        if(this.sortedFilters === undefined) this.sortedFilters = []; // Si se trata de un informe antiguo, definimos el informe como vacío.

        this.cdr.markForCheck();
    }

    public openContextMenu(event: MouseEvent): void {
        this.contextMenu.contextMenuItems = PanelOptions.generateMenu(this);
        this.contextMenu.showContextMenu(event);
    }

    ngOnChanges(changes: SimpleChanges): void {
        // panelContent/panelText are the shared global style objects (dashboard.page.ts assignStyles());
        // re-merge with this panel's own override whenever the global style changes.
        if ((changes.panelContent || changes.panelText) && this.panel) {
            this.recomputeEffectiveStyles();
        }
    }

    /** Merges panelContent/panelText (global, shared by reference across every panel) with
     * panel.styleOverride, without mutating the shared objects. */
    public recomputeEffectiveStyles(): void {
        const override = this.panel?.styleOverride;

        this.effectivePanelContent = {
            ...this.panelContent,
            background: this.styleProviderService.resolvePanelColor(override),
        };

        const align = this.styleProviderService.resolvePanelTitleAlign(override);
        this.effectivePanelText = {
            ...this.panelText,
            color: this.styleProviderService.resolvePanelTitleFontColor(override),
            'font-family': this.styleProviderService.resolvePanelTitleFontFamily(override),
            'font-size': (20 + this.styleProviderService.resolvePanelTitleFontSize(override) * 3) + 'px',
            'justify-content': align === 'center' ? 'center' : align === 'flex-end' ? 'right' : 'flex-start',
        };
    }

    public onClosePanelStyleProperties(event: EdaDialogCloseEvent, response: PanelStyleOverride | null): void {
        if (event !== EdaDialogCloseEvent.NONE) {
            this.panel.styleOverride = response || undefined;
            this.recomputeEffectiveStyles();
            // Rebuilds panelChartConfig (new PanelChart reference) so PanelChartComponent picks up
            // the fresh panelStyleOverride and re-creates the underlying chart/table/KPI component.
            if (this.panel.content) this.reloadContent();
            this.dashboardService.setNotSaved(true);
        }
        this.panelStyleController = undefined;
    }

    /**
     * When selecting a node from the tree, it loads the columns to display.
     * @param event selected node. Can be rootNode (table_id) or childNode (child_id).
     */
    public tableNodeSelect(event: any): void {
        // TODO
        // clean columns filter.
        // this.inputs.findColumn.reset();

        if (this.currentQuery.length == 0) {
            this.nodeJoins = [];
            this.rootTable = undefined;
        }

        const node = event?.node;
        if (node) {
            this.selectedTableNode = event.node;
            let table_id = node.table_id || node.child_id //.split('.')[0];

            PanelInteractionUtils.loadColumns(this, this.findTable(table_id));

            if (node.joins) {
                // Add the sourceJoins from this node.
                // When select a column then will add this join to this column for generate the query
                this.nodeJoins.push(node.joins);
            }
        }
    }

    /**
     * Expand table relations
     * @param event node to expand. Empty for nodes without more paths.
    */
public tableNodeExpand(event: any): void {
  const node = event?.node;
  if (!node) return;

  this.loadingNodes = true;

  const targetNode = this.tableInput ? (this.findOriginalNode(node) || node) : node;
  PanelInteractionUtils.expandTableNode(this, targetNode);

  setTimeout(() => {
    // If the expansion did not produce children, we remove the expandable folder properties.
    if (targetNode.children?.length === 0) {
      delete targetNode.children;
      delete targetNode.expandedIcon;
      delete targetNode.collapsedIcon;
    }
    this.loadingNodes = false;
    // Reapply the filter after expansion to include the newly loaded children.
    if (this.tableInput) {
      this.displayedTableNodes = this.filterTreeNodes(this.tableNodes, this.tableInput.toLowerCase());
    }
    this.cdr.markForCheck();
  });
}




    public checkNodeSelected(node: any) {
        // If it is the parent, it will always have a selected value.
        if(node?.parent === undefined)
            return true

        if (node?.child_id) {
            const nodeJoins = JSON.stringify((node.joins || ['root'])[0]);
            const nodeTableId = node.child_id;


            return this.currentQuery.some((query: any) => {
                const queryJoins = JSON.stringify((query.joins || ['root'])[0]);
                return query.table_id === nodeTableId && queryJoins === nodeJoins;
            }) || this.filtredColumns.some((filter: any) => {
                const filterJoins = JSON.stringify((filter.joins || ['root'])[0]);
                return filter.table_id === nodeTableId && filterJoins === nodeJoins;
            });
        } else {
            return false;
        }
    }

    isEditable() {
        const user = localStorage.getItem('user');
        const userName = JSON.parse(user)._id;
        const userRole = JSON.parse(user).role;
        const isAdmin = userRole.includes('135792467811111111111110');
        const imProperty = userName === this.dashboard.dashboard.user;
        return (userName !== '135792467811111111111112' && !this.inject.isObserver) && !this.readonly && (!this.dashboard.dashboard.config.onlyIcanEdit || imProperty || isAdmin);
    }

    isRemovable() {
        const user = localStorage.getItem('user');
        const userName = JSON.parse(user).name;
        return (userName !== 'edaanonim' && !this.inject.isObserver);
    }

    // Toggles whether columns marked as hidden are shown (with reduced opacity) in the attributes list.
    public async changeHiddenMode(): Promise<void> {
        this.showHiddenColumn = !this.showHiddenColumn;
        const selectedTable = this.getUserSelectedTable();
        // Reload without clearing the attribute search, then re-apply the typed text
        PanelInteractionUtils.loadColumns(this, selectedTable);
        this.applyColumnSearch(this.columnInput);
    }

    /** Filters the attribute list by the search text, ignoring case and accents (e.g. "pub" matches "Público"). */
    private applyColumnSearch(search: string): void {
        if (!search) return;
        const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        const term = normalize(search);
        this.columns = this.columns.filter(col => normalize(col.display_name.default).includes(term));
    }
    readonly showWhatIf = SHOW_WHAT_IF;

    isPanelLocked(): boolean {
        return (this.panel as any).dragEnabled === false;
    }

    togglePanelLock(): void {
        const panel = this.panel as any;
        const locked = this.isPanelLocked();
        panel.dragEnabled = locked;
        panel.resizeEnabled = locked;
        this.dashboard.gridsterOptions.api?.optionsChanged();
        this.dashboardService.setNotSaved(true);
        this.refreshKpiResizeControls();
    }

    ngAfterViewChecked(): void {
        this.refreshKpiResizeControls();
    }

    /**
     * forks mode only (KPI_CONFIG.USE_EDALITICS_SIZE_LOGIC === false): keeps the KPI's hover +/- resize
     * buttons visible only while the panel is editable and unlocked.
     */
    private refreshKpiResizeControls(): void {
        if (KPI_CONFIG.USE_EDALITICS_SIZE_LOGIC) return;
        const chartType = this.panelChartConfig?.chartType;
        if (!chartType?.startsWith('kpi')) return;
        const instance = this.panelChart?.componentRef?.instance;
        if (!instance?.inject) return;
        const desired = this.isEditable() && !this.isPanelLocked();
        if (instance.inject.showResizeControls !== desired) {
            instance.inject.showResizeControls = desired;
        }
    }

    isClickFiltersEnabled(): boolean {
        // Click-to-filter never fires for SQL panels (onPanelAction requires EDA mode), so
        // report it as disabled regardless of the saved flag.
        if (this.selectedQueryMode === 'SQL') return false;
        return (this.panel as any).clickFiltersEnabled ?? true;
    }

    toggleClickFilters(): void {
        if (this.selectedQueryMode === 'SQL') return;
        const panel = this.panel as any;
        panel.clickFiltersEnabled = !this.isClickFiltersEnabled();
        this.dashboardService.setNotSaved(true);
    }

    /** Panels whose click currently affects this one (bilateral click-filter config). */
    getAffectingPanels(): any[] {
        return ClickFilterUtils.getAffectingPanels(this.dashboard?.panels || [], this.panel.id);
    }

    public onClickFilterConfig(): void {
        this.display_v.clickFilterConfigDialog = true;
    }

    public onCloseClickFilterConfigDialog(): void {
        this.display_v.clickFilterConfigDialog = false;
        this.dashboardService.setNotSaved(true);
    }

    public showWhatIfSection(): boolean {
        return this.currentQuery.some((query: any) => query.whatif_column);
    }

    public getWhatIfColumns(): any[] {
        return this.currentQuery.filter((query: any) => query.whatif_column);
    }

    public async runWhatIfQuery(column?: any): Promise<void> {
        try {
            await this.runQueryFromDashboard(true);
        } catch (err) {
            console.log(err);
            throw err;
        }
    }

    private initializeBlankPanelUtils(): void {

        this.chartForm = this.formBuilder.group({ chart: [null, Validators.required] });

        this.chartTypes = this.chartUtils.chartTypes; // Loading all disponibles chart type from a chartUtilService

        this.filterTypes = this.chartUtils.filterTypes;

        this.ordenationTypes = this.chartUtils.ordenationTypes;

    }

    private initializeInputs(): void {
        this.inputs = {
            findTable: new EdaInputText({
                name: 'find_table',
                divClass: 'p-input-icon-left input-icons',
                inputClass: 'input-field',
                icon: 'fa fa-search',
                onKeyUp: (event) => this.onTableInputKey(event)
            }),
            findColumn: new EdaInputText({
                name: 'find_column',
                divClass: 'p-input-icon-left input-icons',
                inputClass: 'input-field',
                icon: 'fa fa-search',
                onKeyUp: (event) => this.onColumnInputKey(event)
            })
        };
    }

    /**
     * Merge dashboard and panel filters
     * @param localFilters panel filters
     * @param globalFilters  dashboard filters
     * @return  merged filters
     */
    mergeFilters(localFilters: any[], globalFilters: any[]) {
        const out = localFilters.filter(f => f.isGlobal !== true);
        globalFilters
            .filter(f => !EdaBlankPanelComponent.isValuelessFilter(f))
            .forEach(f => out.push(f));
        return out;
    }

    /**
     * A global filter with no value selected (e.g. cleared on the dashboard, or never set) must not
     * be sent to the API as an active filter: building an `in`/`like`/... clause from an empty value
     * list generates invalid SQL such as `in ()`.
     */
    private static isValuelessFilter(f: any): boolean {
        if (['not_null', 'not_null_nor_empty', 'null_or_empty', 'is_null'].includes(f.filter_type)) return false;
        if (!f.filter_elements || f.filter_elements.length === 0) return true;
        return f.filter_elements.every((fe: any) =>
            (!fe.value1 || fe.value1.length === 0) && (!fe.value2 || fe.value2.length === 0)
        );
    }

    public async setTablesData()  {
        await this.setPanelDataSource();

        const tables = TableUtils.getTablesData(this.dataSource.model.tables, this.inject.applyToAllfilter);
        this.tables = [].concat(_.cloneDeep(tables.allTables), this.assertedTables);
        this.tablesToShow = [].concat(_.cloneDeep(tables.tablesToShow), this.assertedTables);
        this.tablesToShowBase = [...this.tablesToShow];
        this.sqlOriginTables = _.cloneDeep(tables.sqlOriginTables);
        this.cdr.markForCheck();
    }

    /**
     * reLoad tables from model (called from dashboard component)
     */
    public reloadTablesData() {
        this.setTablesData();
    }

    /**
     * Runs a query and sets global config for this panel
     * @param panelContent Panel content with query to execute
     */
    async loadChartsData(panelContent: any) {
        try {
            if (!panelContent?.query) return;

            this.display_v.minispinner = true;
            this.cdr.markForCheck();

            PanelInteractionUtils.handleGlobalFilterMapper(this);
            this.setupQueryContext(panelContent);          // 1. build currentQuery + navState
            if (NavigationUtils.panelHasNavigation(panelContent)) {
                this.restoreDateNavState(panelContent);    // 2. restore date nav (uses currentQuery to update formats)
            }
            PanelInteractionUtils.handleFilters(this, panelContent.query.query); // 3. populate selectedFilters (reads dateNavState)

            // panelContent.query.query.filters is the persisted snapshot — when there are no nav
            // children, it's sent to the backend as-is (see queryToRun below), bypassing the live
            // global filter bar entirely. Heal its joins so a filter whose join path was never
            // resolved at save time doesn't silently drop its table from the query.
            QueryUtils.healGlobalFilterJoins(this, panelContent.query.query.filters);
            // Duplicated panel: skip this initial query run (the inherited global filters are
            // still being attached asynchronously by the dashboard) — buildGlobalconfiguration
            // triggers the real, filter-aware query run once that's done. Everything above this
            // point still needs to run, since it builds currentQuery/navState/selectedFilters.
            if (this.panel._isDuplicate) {
                this.buildGlobalconfiguration(panelContent);
                return;
            }

            const hasNavChildren = this.currentQuery.some((col: any) => col.downChild);
            const baseQuery = panelContent.query;
            const queryToRun = hasNavChildren
                ? QueryUtils.initEdaQuery(this)
                : {
                    ...baseQuery,
                    dashboard: baseQuery.dashboard ?? {
                        dashboard_id: this.inject.dashboard_id,
                        panel_id: this.panel.id,
                        connectionProperties: this.connectionProperties
                    }
                };
            const response = await QueryUtils.switchAndRun(this, queryToRun);
            
            const [labels, values] = response;
            
            this.chartLabels = this.chartUtils.uniqueLabels(labels);
                this.chartData = this.chartUtils.sortByRangeOrder(response[1].map(item => item.map(a => {
                
                        if(a === null  && NULL_VALUE != 'LEAVE_THE_NULL'){
                          return NULL_VALUE;
                        }
                        if(a === ''){
                          return EMPTY_VALUE;
                        }
                
                        return a;
                
                })), this.currentQuery); // We replace nulls and empty strings with a customizable value.
            
            await this.buildGlobalconfiguration(panelContent);
            this.cdr.markForCheck();
        } catch (err) {
            this.alertService.addError(err);
            this.display_v.minispinner = false;
            this.cdr.markForCheck();
            throw err;
        }
    }

    /**
     * Sets configuration dialog and chart
     * @param panelContent Panel content to build configuration
     */
    public async buildGlobalconfiguration(panelContent: any): Promise<void> {
        const { query, chart, edaChart } = panelContent;
        const { modeSQL, fields, filters, queryLimit, groupByEnabled, config } = query.query;
        const queryMode = this.selectedQueryMode;
        const isEdaMode = queryMode && queryMode !== 'SQL';
        const isModeSqlDisabled = modeSQL === false;

        // Only process if we are not in SQL mode or read-only mode!
        if (isEdaMode || isModeSqlDisabled) {
            if (queryMode === 'TREE') {
            this.rootTable = this.tables.find(t => t.table_name === this.rootTable);

            for (const column of fields) {
                    PanelInteractionUtils.assertTable(this, column);
                }

                PanelInteractionUtils.handleCurrentQuery2(this);
                if (NavigationUtils.panelHasNavigation(panelContent)) { this.restoreNavigationLinks(panelContent); }
                this.reloadTablesData();
                PanelInteractionUtils.loadTableNodes(this);

                this.displayedTableNodes = this.tableNodes;

                this.userSelectedTable = undefined;
                this.columns = [];
            } else {
                this.rootTable = null; // No root table in EDA mode.
                PanelInteractionUtils.handleCurrentQuery(this);
                if (NavigationUtils.panelHasNavigation(panelContent)) { this.restoreNavigationLinks(panelContent); }
                this.columns = this.columns.filter(c => !c.isdeleted);
            }
        }

        // Global panel configuration
        this.queryLimit = queryLimit;
        this.joinType = panelContent.query.query.joinType || 'inner';
        this.groupByEnabled = groupByEnabled ?? true;
        PanelInteractionUtils.handleFilters(this, query.query);
        PanelInteractionUtils.handleFilterColumns(this, filters, fields);

        PanelInteractionUtils.verifyData(this);

        // Configure chart type
        const chartOption = this.chartUtils.chartTypes.find(c => c.subValue === edaChart);
        this.chartForm.patchValue({ chart: chartOption });

        const recoveredConfig = ChartsConfigUtils.recoverConfig(chart, panelContent.query.output.config);

        // Pre-fetch grouped subtotals so the table never paints without them first. Numeric
        // columns are always read from the current query, never from the saved config.
        const groupByCols = recoveredConfig.getConfig()?.['groupBySubtotalColumns'];
        if (chart === 'table' && groupByCols?.length) {
            try {
                this.pendingGroupedSubtotalsPreloadedLevels = await GroupedSubtotalsUtils.fetchLevels(
                    this,
                    groupByCols,
                    GroupedSubtotalsUtils.numericColumnsFromFields(this.currentQuery)
                );
            } catch (err) {
                console.error('No se pudieron precargar los subtotales agrupados', err);
            }
        }

        this.changeChartType(chart, edaChart, recoveredConfig, true);

        // Show panel and configure chart type
        this.display_v.saved_panel = true;
        this.display_v.minispinner = false;

        this.graphicType = chartOption?.value;

        // Check if the chart is a pivot table.
        const crossTableChart = this.chartTypes.find(g => g.subValue === 'crosstable');
        this.dragAndDropAvailable = !crossTableChart?.ngIf;
        this.cdr.markForCheck();

        if (this.panel._isDuplicate) {
            delete this.panel._isDuplicate;
            // runQuery touches the panelChart ViewChild (static: false), which only
            // resolves after ngAfterViewInit. We're still inside ngOnInit here, so defer
            // to the next macrotask instead of failing with a silent unhandled rejection.
            setTimeout(() => QueryUtils.runQuery(this, true));
        }
    }


    /**
     * Updates panel content with actual state
     */
    public savePanel() {
        this.indextab = 0;

        if (this.panel?.content) {
            this.panel.content.query.query.queryMode = this.selectedQueryMode;
            this.panel.content.query.query.rootTable = this.rootTable;
        }

        if (!_.isEmpty(this.graficos) || this.selectedQueryMode == 'SQL') {

            this.display_v.saved_panel = true;

            const query = this.initObjectQuery();
            // Nav filters are runtime-only — strip before saving so they don't pollute
            // the saved filters. They are restored via navActiveNodes.navFilters on reload.
            query.query.filters = (query.query.filters || []).filter((f: any) => !f.isNavFilter);
            const formChart = this.chartForm?.value.chart?.value ? this.chartForm?.value.chart?.value : this.chartForm?.value.chart;
            const chart = formChart || this.graficos?.chartType;
            const edaChart = this.panelChart?.props.edaChart || this.graficos?.edaChart;
            const navigationLinks: any[] = this.buildNavigationLinks(query);
            const navActiveNodes = (this.navState || []).map((entry: any) => ({
                parentKey: entry.rootKey,
                currentIndex: entry.currentIndex,
                navFilters: entry.navFilters || []
            }));
            const savedDateNavState = (this.dateNavState || []).map((entry: any) => ({
                columnKey: entry.columnKey,
                initialFormat: entry.initialFormat,
                formatChain: entry.formatChain,
                currentFormatIndex: entry.currentFormatIndex,
                navFilters: entry.navFilters
            }));
            this.panel.content = { query, chart, edaChart, dynamicFilters: this.dynamicFilters, navigationLinks, navActiveNodes, savedDateNavState, fullCurrentQuery: this.currentQuery, resultSortingColumns: this.resultSortingColumns };

            /**This is to repaint on panel redimension */
            if (['parallelSets', 'kpi','dynamicText', 'treeMap', 'scatterPlot', 'knob', 'funnel','bubblechart', 'sunburst','radar', 'raceBar'].includes(chart)) {
                this.renderChart(this.currentQuery, this.chartLabels, this.chartData, chart, edaChart, this.panelChartConfig.config);
            }
        } else {
            this.display_v.saved_panel = false;
        }
        this.display_v.page_dialog = false;


        //not saved alert message
        this.dashboardService.setNotSaved(true);

        // Reset the prompt chat.
        this.promptMessages = [];

        this.cdr.markForCheck();
    }

    public initObjectQuery() {
        if (this.selectedQueryMode == 'SQL') {
            return QueryUtils.initSqlQuery(this);
        } else {
            return QueryUtils.initEdaQuery(this)
        }
    }

    /**
     * Reloads panels chart when runQuery() is called with globalFilters
     */
    public reloadContent() {
        const content = this.panel.content;
        const output = this.panel.content.query.output;
        PanelInteractionUtils.verifyData(this);
        const config = output.styles ? new ChartConfig(output.styles) : new ChartConfig(output.config);
        // If using styles (legacy), carry over coloredBarsConfig from output.config
        if (output.styles && output.config?.coloredBarsConfig) {
            (config.getConfig() as any)['coloredBarsConfig'] = output.config.coloredBarsConfig;
        }
        if (output.config?.showUniqueColors != null) {
            (config.getConfig() as any)['showUniqueColors'] = output.config.showUniqueColors;
            (config.getConfig() as any)['uniqueBarColors'] = output.config.uniqueBarColors ?? [];
        }
        this.changeChartType(content.chart, content.edaChart, config, true);
        this.chartForm.patchValue({ chart: this.chartUtils.chartTypes.find(o => o.subValue === content.edaChart) });
    }

    /**
     * Triggers PanelChartComponent.ngOnChanges() 
     * @param query Query object.
     * @param chartLabels data labels.
     * @param chartData data values.
     * @param type chart type.
     * @param layout chart layout.
     */
    private renderChart(query: any, chartLabels: any[], chartData: any[], type: string, subType: string, config: ChartConfig) {
        const chartConfig = config || new ChartConfig(ChartsConfigUtils.setVoidChartConfig(type));
        this.panelChartConfig = new PanelChart({
            query: QueryUtils.getEffectiveFields(this),
            data: { labels: chartLabels, values: chartData },
            chartType: type,
            config: chartConfig,
            edaChart: subType,
            maps: this.dataSource.model.maps,
            linkedDashboardProps: this.panel.linkedDashboardProps,
            predictionConfig: this.panel.content?.query?.query?.predictionConfig,
            childNavConfig: NavigationUtils.hasNavigation(this) ? this.computeChildNavConfig() : { parentFields: [], childFieldMap: {}, navColumnSubstitution: {} },
            // Takes the config the caller is about to merge with, instead of reading
            // chartConfig.getConfig() itself — that closure-captured reference is the
            // PERSISTED config, which panel-chart's live-preview callers (table-dialog's
            // picker, before Confirm) don't update; fetching against it instead of the config
            // actually being merged is what left picker changes fetching stale data.
            fetchGroupedSubtotals: type === 'table' ? (liveConfig: TableConfig) => {
                return GroupedSubtotalsUtils.fetchLevels(
                    this,
                    liveConfig.groupBySubtotalColumns || [],
                    GroupedSubtotalsUtils.numericColumnsFromFields(this.currentQuery)
                );
            } : undefined,
            groupedSubtotalsPreview: type === 'table' ? this.pendingGroupedSubtotalsPreview : undefined,
            groupedSubtotalsPreloadedLevels: type === 'table' ? this.pendingGroupedSubtotalsPreloadedLevels : undefined,
            panelStyleOverride: this.panel.styleOverride,
        });
        this.pendingGroupedSubtotalsPreview = undefined;
        this.pendingGroupedSubtotalsPreloadedLevels = undefined;
        this.cdr.markForCheck();
    }

    /**
     * Updates chart configuration properties
     */
    public setChartProperties(config?: any) {
        config = config || this.panelChart?.getCurrentConfig();

        if (config
            && ['bar', 'line', 'area', 'horizontalBar', 'polarArea', 'doughnut', 'pyramid', 'radar'].includes(config.chartType)
            && config.edaChart === this.graficos.edaChart ) {
            this.graficos = config;
        }
    }

    /**
     * Chart click event
    */
    public onChartClick(event: any): void {
        if (['doughnut', 'polarArea', 'bar', 'radar', 'line', 'area', 'treeMap', 'sunburst', 'scatterPlot', 'funnel', 'bubblechart', 'parallelSets', 'raceBar', 'kpibar', 'kpiline', 'kpiarea'].includes(this.panelChart.props.chartType) || //D3 CHARTS
            'geoJsonMap'.includes(this.panelChart.props.chartType) || //Leaflet 
            ['table', 'crosstable', 'treetable'].includes(this.panelChart.props.chartType)) // tables
        {
            this.action.emit({ code: 'ADDFILTER', data: {...event, panel: this.panel} });
        } else {
            console.log('No filter here... yet');
        }
    }

    

    public changeChartTypeCheck(type: string, subType: string, config?: ChartConfig) {
        // Child navigation makes sense in tables and pivot tables — only clear it when switching to another chart type.
        const isTableType = type === 'table' || subType === 'crosstable' || subType === 'table';
        const hadChildNav = !isTableType && this.currentQuery.some((col: any) => col.downChild);
        if (hadChildNav) {
            NavigationUtils.clearChildNavigation(this);
        }

        if (subType=='tableanalized') {
            Swal.fire({
                title: $localize`:@@chartTypesTableAnalized:Tabla DataQuality`,
                text: $localize`:@@SureDataQuality:¿Estás seguro de que deseas continuar con la visualización de DataQuality? Esta acción puede tomar un poco de tiempo.`,
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: $localize`:@@ContinueTablaQuality:Continuar`,
                cancelButtonText: $localize`:@@cancelarBtn:Cancelar`,
            }).then( (borrado) => {
                if(borrado.value){
                    try {
                        this.changeChartType(type, subType, config);
                        this.dashboardService.setNotSaved(true);
                        if (hadChildNav) { QueryUtils.runQuery(this, false); }
                        this.cdr.markForCheck();
                    } catch (err) {
                        this.alertService.addError(err);
                        throw err;
                    }
                }
            })

            this.closeEditarConsulta();
        } else {
            this.changeChartType(type, subType, config);
            this.dashboardService.setNotSaved(true);
            if (hadChildNav) { QueryUtils.runQuery(this, false); }
        }
    }


    /**
     * Changes chart type
     * @param type chart type
     * @param content panel content
     * @param allowTooManyData render a saved chart even with too many rows: PanelChartComponent shows it as a table
     */
    public async changeChartType(type: string, subType: string, config?: ChartConfig, allowTooManyData: boolean = false) {
        const allow = _.find(this.chartTypes, c => c.value === type && c.subValue == subType);

        // Not allowed for the current data shape: warn and leave the active chart untouched.
        if (_.isEqual(this.display_v.chart, 'no_data') || !allow || allow.ngIf || (allow.tooManyData && !allowTooManyData)) {
            if (allow) {
                this.alertService.addWarning(allow.tooManyData ? this.getTooManyDataDescription() : this.getOptionDescription(subType));
            }
            this.cdr.detectChanges();
            return;
        }

        // We update the variable type for the drag-and-drop component.
        this.graphicType = type;
        this.graficos = {};
        this.display_v.chart = type;
        this.graficos.chartType = type;
        this.graficos.edaChart = subType;
        // Review for dashboards with chart type changes followed by duplication.
        if (this.panel.content) {
            this.panel.content.chart = type;
            this.panel.content.edaChart = subType;
        }
        this.graficos.addTrend = config && config.getConfig() ? config.getConfig()['addTrend'] : false;
        this.graficos.showPredictionLines = config && config.getConfig() ? config.getConfig()['showPredictionLines'] : false;
        this.graficos.numberOfColumns = config && config.getConfig() ? config.getConfig()['numberOfColumns'] : null;
        this.graficos.assignedColors = config && config.getConfig() ? config.getConfig()['assignedColors'] : null;

        // We want to preserve the prediction across chart type changes.
        // If the chart is line/area and there is an active prediction in the query, force showPredictionLines.
        if (['line', 'area'].includes(type)) {
            const prediction = this.panel?.content?.query?.query?.prediction;
            // If a prediction exists, we enforce it.
            if (prediction && prediction !== 'None') {
                if (config && config.getConfig()) {
                    config.getConfig()['showPredictionLines'] = true;
                }
                this.graficos.showPredictionLines = true;
            }
        }

        const _config = new ChartConfig(ChartsConfigUtils.setVoidChartConfig(type));

        // Preserve every custom field (same list setConfig() uses to save them) before
        // merging - setVoidChartConfig() builds a fresh blank config without them, and
        // _.merge() isn't trusted to carry them over correctly either.
        const savedCustomFields: Record<string, any> = {};
        CUSTOM_CHART_CONFIG_FIELDS.forEach(field => {
            savedCustomFields[field.name] = config && config.getConfig() ? config.getConfig()[field.name] : null;
        });

        _.merge(_config, config||{});

        // Restore every custom field after merging.
        CUSTOM_CHART_CONFIG_FIELDS.forEach(field => {
            const saved = savedCustomFields[field.name];
            if (saved != null) {
                _config.getConfig()[field.name] = saved;
            }
        });

        // Ensure that showPredictionLines is propagated to _config (keep the prediction line when switching between chart types).
        if (['line', 'area'].includes(type) && this.graficos.showPredictionLines) {
            _config.getConfig()['showPredictionLines'] = true;
        }

        if (subType=='tableanalized') {
            try {
                if (!this.display_v.minispinner) this.spinnerService.on();
                const data = await QueryUtils.analizedQuery(this);
                const transformedData = QueryUtils.transformAnalizedQueryData(this, data);
                this.renderChart(this.currentQuery, transformedData.labels, transformedData.values, type, subType, _config);
            } catch(err) {
                console.log(err)
                throw err;
            } finally {
                this.spinnerService.off();
            }
        } else {
            this.renderChart(this.currentQuery, this.chartLabels, this.chartData, type, subType, _config);
        }

        // Check whether a pivot table should be executed
        // This is determined by the length of the axes variable
        // Reference to config
        if(subType === 'crosstable'){
            const configCrossTable = this.panelChartConfig.config.getConfig()
            // Excluir nav-children para que no aparezcan en los ejes del editor drag-drop
            const _navChildKeysCT = new Set<string>();
            this.currentQuery.forEach((col: any) => { if (col.downChild) _navChildKeysCT.add(`${col.downChild.table_id}.${col.downChild.column_name}`); });
            const _queryForAxesCT = this.currentQuery.filter((col: any) => !_navChildKeysCT.has(`${col.table_id}.${col.column_name}`));

            if(config===null){
                if(Object.keys(this.copyConfigCrossTable).length !== 0) {
                    // The copy may predate columns added to (or removed from) the query since
                    this.axes = this.syncAxesWithQuery(this.copyConfigCrossTable['ordering']?.[0]?.axes, _queryForAxesCT);
                    if(configCrossTable) configCrossTable['ordering'] = [{axes: this.axes}];
                } else {
                    this.axes = this.initAxes(_queryForAxesCT);
                    configCrossTable['ordering'] = [{axes: this.axes}];
                }
            } else {
                if(config['config']['ordering'] === undefined) {
                    this.axes = this.initAxes(_queryForAxesCT);
                } else {
                    if(config['config']['ordering'].length === 0) {
                        this.axes = this.initAxes(_queryForAxesCT);
                    } else {
                        // Columns added to the query after the axes were set must get an axis too
                        this.axes = this.syncAxesWithQuery(config['config']['ordering'][0]['axes'], _queryForAxesCT);
                        if(configCrossTable) configCrossTable['ordering'] = [{axes: this.axes}];
                    }
                }
            }
        }

        this.cdr.detectChanges();
    }

    /**
     * @return current chart layout
     */
    public getChartStyles( chart: string) {
        if (this.panel.content && this.panel.content.chart === chart) {

            if(chart === 'crosstable' && Object.keys(this.copyConfigCrossTable).length !== 0) {
                return new ChartConfig(this.copyConfigCrossTable);
            } else {
                return new ChartConfig(this.panel.content.query.output.config);
            }

        } else {
            return null;
        }
    }

    public getUserSelectedTable(): any {
        let selectedTable: any;
        if (this.selectedQueryMode !== 'TREE') {
          selectedTable = this.tablesToShow.filter(table => table.table_name === this.userSelectedTable)[0];
          if (!selectedTable) selectedTable = this.tablesToShow.filter(table => table.table_name === this.userSelectedTable.split('.')[0])[0];
        } else {
          selectedTable = this.tables.find((table) => table.table_name === this.userSelectedTable);
        }

        return selectedTable;
    }

    // Filter the entity searcher based on the active query mode.
    // EDA mode (standard): filters the flat tablesToShow list.
    // TREE mode with active query: recursively filters displayedTableNodes.
    public onTableInputKey(event: any) {
        if (this.selectedQueryMode === 'TREE' && this.currentQuery.length > 0) {
            const term = event.target.value?.toLowerCase();
            this.displayedTableNodes = term
                ? this.filterTreeNodes(this.tableNodes, term)
                : this.tableNodes;
        } else {
            if (event.target.value) {
                this.tablesToShow = this.tablesToShowBase
                    .filter(table => table.display_name.default.toLowerCase().includes(event.target.value.toLowerCase()));
            } else {
                this.tablesToShow = [...this.tablesToShowBase];
            }
        }
    }

    // Recursively filter a tree node array by search term.
    private filterTreeNodes(nodes: any[], term: string): any[] {
        const result: any[] = [];
        for (const node of nodes) {
            if (node.label?.toLowerCase().includes(term)) {
                result.push(node);
            } else {
                const hasExpandedChildren = node.expanded === true
                    && node.children?.length > 0
                    && node.children[0]?.label !== undefined;
                if (hasExpandedChildren) {
                    const filtered = this.filterTreeNodes(node.children, term);
                    if (filtered.length > 0) {
                        result.push({ ...node, children: filtered });
                    }
                }
            }
        }
        return result;
    }

    /**
     * Finds the original node in tableNodes (full tree) that corresponds to
     * the target node received from the expansion event.
     * This is necessary because filtering creates cloned objects with reduced children;
     * expansion must operate on the real node so that tableNodes is properly updated.
     * The node is identified by table_id (root nodes) or child_id (child nodes).
     */
    private findOriginalNode(target: any, nodes: any[] = this.tableNodes): any {
        for (const node of nodes) {
            if (target.table_id && node.table_id === target.table_id) return node;
            if (target.child_id && node.child_id === target.child_id) return node;
            const hasChildren = node.children?.length > 0 && node.children[0]?.label !== undefined;
            if (hasChildren) {
                const found = this.findOriginalNode(target, node.children);
                if (found) return found;
            }
        }
        return null;
    }


    public onColumnInputKey(event: any) {
        if (!_.isNil(this.userSelectedTable)) {
            const selectedTable = this.getUserSelectedTable();
            PanelInteractionUtils.loadColumns(this, selectedTable) ;
            this.applyColumnSearch(event.target.value);
        }
    }

    /**
     * Move column with drag and drop
     * @param event 
     */
    public drop(event: any, list?: any) {
        if (event.previousContainer === event.container) {
            //Reordering
            moveItemInArray(event.container.data, event.previousIndex, event.currentIndex);
        } else {
            transferArrayItem(event.previousContainer.data, event.container.data, event.previousIndex, event.currentIndex);
            //Open dialog or filter
            const column = <Column><unknown>event.container.data[event.currentIndex];
            const className = list || event.container.element.nativeElement.className.toString() || '';

            if(className.includes('select-list')) {
                this.moveItem(column);
                this.openColumnDialog(column);
            } else {
                this.openColumnDialog(column, true);
                // Remove aggregation if possible.
                try{
                    const c:Column = <Column><unknown>event.container.data[event.currentIndex];
                    c.aggregation_type.forEach( e=> e.selected = false);
                    c.aggregation_type.map( e=> e.value == 'none'? e.selected = true:true );
                }catch(e){
                    throw e;
                }
            }
        }
    }



    public dropToResultSorting(event: CdkDragDrop<any[]>) {

        if (event.previousContainer === event.container) {
            moveItemInArray(event.container.data, event.previousIndex, event.currentIndex);
        } else {
            const draggedColumn = event.previousContainer.data[event.previousIndex];

            // Si no tenemos ordenation_type, añadimos
            draggedColumn.ordenation_type ??= 'No';

            // A column of a related table keeps its join path (same as moveItem does).
            // Without it the API cannot join that table to sort by it, and the ORDER BY
            // would reference a table that is not part of the query.
            if (draggedColumn.table_id !== this.rootTable?.table_name
                && (!draggedColumn.joins || draggedColumn.joins.length === 0)
                && this.nodeJoins?.length) {
                draggedColumn.joins = this.nodeJoins[this.nodeJoins.length - 1];
            }

            const alreadyAdded = this.resultSortingColumns
                .some(col => col.column_name === draggedColumn.column_name);
            if (!alreadyAdded) {
                copyArrayItem(
                    event.previousContainer.data,
                    event.container.data,
                    event.previousIndex,
                    event.currentIndex
                );
            }
        }

    }

    public changeResultSortingValue(column: any) {

        if (column.ordenation_type === 'Asc') {
            column.ordenation_type = 'No';
        } else if (column.ordenation_type === 'No') {
            column.ordenation_type = 'Desc';
        } else if (column.ordenation_type === 'Desc') {
            column.ordenation_type = 'Asc';
        }

        const newValue = column.ordenation_type;
        const syncOrdenation = (arr: any[]) => {
            const match = arr.find(c => c.column_name === column.column_name && c.table_id === column.table_id);
            if (match) match.ordenation_type = newValue;
        };
        syncOrdenation(this.currentQuery);
        syncOrdenation(this.resultSortingColumns);
    }

    public removeResultSorting(column: any) {
        this.resultSortingColumns = this.resultSortingColumns
            .filter(col => col.column_name !== column.column_name);
    }

    /* Condicions Drag&Drop */
    public isAllowed = (drag?: CdkDrag, drop?) => false;

    /**
     * Opens columnDialog
     * @param column 
     * @param isFilter is filter column or normal column
     */
    public openColumnDialog(column: Column, isFilter?: boolean): void {

        this.disableBtnSave();

        if (column.table_id !== this.rootTable?.table_name) {
            column.joins = (column.joins||[]).length == 0 ? this.nodeJoins[this.nodeJoins.length-1] : column.joins;
        }

        const p = {
            selectedColumn: _.cloneDeep(column),
            currentQuery: this.currentQuery,
            inject: this.inject,
            panel: this.panel,
            table: this.findTable(column.table_id)?.display_name?.default,
            filters: this.selectedFilters,
            connectionProperties: this.connectionProperties,
            chartSubType: this.graficos?.edaChart || ''
        };

        if (!isFilter) {
            this.configController = new EdaDialogController({
                params: p,
                close: (event, response) => {
                    if (response.duplicated) {
                        this.currentQuery.push(response.column);
                        this.configController = undefined;
                        setTimeout(() => { this.openColumnDialog(response.column); this.cdr.markForCheck(); }, 100);
                    } else if (response.length > 0) {
                        for (const f of response) {
                            if (_.isNil(this.selectedFilters.find(o => o.filter_id === f.filter_id))) {
                                this.selectedFilters.push(f);
                            }
                            if (f.removed) {
                                this.selectedFilters = _.filter(this.selectedFilters, o => o.filter_id !== f.filter_id);
                            }
                        }
                        this.configController = undefined;
                    }

                    for (const field of this.currentQuery) {
                        const aggregationSelected = field.aggregation_type.find((agg: any) => agg.selected)
                        if (aggregationSelected?.value) {
                            if (field.column_type === 'text' && aggregationSelected.value !== 'none') {
                                field.old_column_type = 'text';
                                field.column_type = 'numeric';
                            }

                            if (field.old_column_type === 'text' && aggregationSelected.value === 'none') {
                                field.column_type = 'text';
                                field.old_column_type = 'numeric';
                            }

                            if (field.column_type === 'date' && aggregationSelected.value !== 'none') {
                                field.old_column_type = 'date';
                                field.column_type = 'numeric';
                            }

                            if (field.old_column_type === 'date' && aggregationSelected.value === 'none') {
                                field.column_type = 'date';
                                field.old_column_type = 'numeric';
                            }
                        } 
                    }

                    for (const sortCol of this.resultSortingColumns) {
                        const match = this.currentQuery.find(c =>
                            c.column_name === sortCol.column_name && c.table_id === sortCol.table_id
                        );
                        if (match) sortCol.ordenation_type = match.ordenation_type;
                    }

                    if (event === EdaDialogCloseEvent.NONE) {
                        this.configController = undefined;
                    }
                    this.configController = undefined;
                    this.cdr.markForCheck();

                }
            });
        } else {
            this.filterController = new EdaDialogController({
                params: p,
                close: (event, response) => {
                    if (response.length > 0) {
                        response.forEach(f => {
                            if (_.isNil(this.selectedFilters.find(o => o.filter_id === f.filter_id))) {
                                this.selectedFilters.push(f);
                            }
                            if (f.removed) {
                                this.selectedFilters = _.filter(this.selectedFilters, o => o.filter_id !== f.filter_id);
                            }
                        });
                    }

                    this.filterController = undefined;
                    this.cdr.markForCheck();
                }
            });
        }
    }

    /**
     * find table by name
     * @param t table name
     */
    private findTable(t: string): any {
        return this.tables.find(table => table.table_name === t);
    }

    /**
     * Adds or Updates a globalFilter (called from dashboardComponent)
     * @param filter filter so set
     */
    public assertGlobalFilter(_filter: any) {
        const globalFilter = _.cloneDeep(_filter);

        if (_filter.pathList && _filter.pathList[this.panel.id]) {
            globalFilter.joins = _filter.pathList[this.panel.id].path
            globalFilter.filter_table = _filter.pathList[this.panel.id].table_id;
        }
        const filterInx = this.globalFilters.findIndex((gf: any) => gf.filter_id === globalFilter.filter_id)

        if (filterInx != -1) {
            this.globalFilters.splice(filterInx, 1);
            this.globalFilters.push(globalFilter);
        } else {
            this.globalFilters.push(globalFilter);
            // New filter: if advanced (AND/OR) filters are configured, register it there too,
            // otherwise the backend builds the WHERE clause from sortedFilters alone and this
            // filter would never reach the query even though it shows up as a global filter.
            this.addingGlobalFilterEbp(globalFilter);
        }
        this.cdr.markForCheck();
    }

    /** Registers a global filter (even if empty) so it appears in the AND/OR dialog without triggering a query */
    public assertGlobalEmptyFilter(_filter: any) {
        const globalFilter = _.cloneDeep(_filter);

        if (_filter.pathList && _filter.pathList[this.panel.id]) {
            globalFilter.joins = _filter.pathList[this.panel.id].path;
            globalFilter.filter_table = _filter.pathList[this.panel.id].table_id;
        }
        const filterInx = this.globalFilters.findIndex((gf: any) => gf.filter_id === globalFilter.filter_id);

        if (filterInx !== -1) {
            this.globalFilters.splice(filterInx, 1);
            this.globalFilters.push(globalFilter);
        } else {
            this.globalFilters.push(globalFilter);
        }
        this.cdr.markForCheck();
    }

    public addingGlobalFilterEbp(_filter: any) {

        if(this.sortedFilters.length !==0 && !this.sortedFilters.some((sf: any) => sf.filter_id === _filter.filter_id)){
            const lastElement = this.sortedFilters[this.sortedFilters.length-1];

            const newSortedFilter = {
                cols: 3,
                rows: 1,
                y: lastElement.y+1,
                x: 0,
                filter_table: _filter.filter_table,
                filter_column: _filter.filter_column,
                filter_type: _filter.filter_type,
                filter_column_type: _filter.filter_column_type,
                filter_elements: _filter.filter_elements,
                filter_codes: _filter.filter_codes,
                filter_id: _filter.filter_id,
                isGlobal: _filter.isGlobal,
                value: "and",
            }

            this.sortedFilters.push(newSortedFilter);
            this.savePanel();
            this.dashboardService.setNotSaved(true);
        }
    }

    public rebootGlobalFilter(_filter: any){

        const targetIndex = this.sortedFilters.findIndex((sortedFilter: any) => _filter.id === sortedFilter.filter_id);
        if (targetIndex === -1) return; // This filter isn't part of the advanced (AND/OR) config, nothing to do

        const target = this.sortedFilters[targetIndex];
        const nextItem = this.sortedFilters.find((sortedFilter: any) => sortedFilter.y === target.y + 1);
        const hasChildren = !!nextItem && nextItem.x > target.x;

        // Removing an AND at root level with no nested children below it doesn't change the
        // logical result of the remaining tree, so we can drop just that entry. Anything else
        // (OR, nested item, or an item with children) would break the AND/OR tree structure,
        // so we fall back to a full reset.
        const canRemoveInPlace = target.x === 0 && target.value === 'and' && !hasChildren;

        if (canRemoveInPlace) {
            this.sortedFilters = this.sortedFilters
                .filter((sortedFilter: any) => sortedFilter.filter_id !== _filter.id)
                .sort((a: any, b: any) => a.y - b.y)
                .map((sortedFilter: any, i: number) => ({ ...sortedFilter, y: i }));
        } else {
            this.alertService.addWarning($localize`:@@globalFilterSettingsReboot:La configuración de filtros del panel involucrado se ha reiniciado`);
            this.sortedFilters = [];
        }

        this.savePanel(); // Panel setting saved
        this.dashboardService.setNotSaved(true);

    }

    /* General page functions */
    public disableBtnSave = () => this.display_v.btnSave = true;

    public ableBtnSave = () => this.display_v.btnSave = false;

    onTopChange() {
        this.display_v.btnSave = true;
    }


    onJoinTypeChange(type?: any) {
        this.joinType = type.joinType;
        this.display_v.joinType = true;
    }

    public openEditarConsulta(): void {
        this.display_v.page_dialog = true;
        this.ableBtnSave();
        PanelInteractionUtils.verifyData(this);
        this.temporalSortedFilters = _.cloneDeep(this.sortedFilters);
    }

    /**
     * Reset state when panel edition is cancelled
     */
    public closeEditarConsulta(): void {
        // Reset all the variables
        this.display_v.saved_panel = false;
        this.columns = [];
        this.currentQuery = [];
        this.navState = [];
        this.dateNavState = [];
        this.indextab = 0;
        this.sortedFilters = _.cloneDeep(this.temporalSortedFilters);
        EdaFilterAndOrComponent.reiniciarDashboard();

        if (this.panelDeepCopy.query) {
            this.panelDeepCopy.query.query.filters = this.mergeFilters(this.panelDeepCopy.query.query.filters, this.globalFilters);

            this.filtredColumns = [];

            this.currentSQLQuery = this.panelDeepCopy.query.query.SQLexpression;

            this.selectedQueryMode = resolveQueryMode(this.panelDeepCopy.query.query.queryMode, this.panelDeepCopy.query.query.modeSQL);

            if(this.selectedQueryMode == 'TREE'){
                this.rootTable = this.panelDeepCopy.rootTable;
            }
            
            
        }

        this.loadChartsData(this.panelDeepCopy);
        this.userSelectedTable = undefined;
        this.tablesToShow = this.tables;
        this.tablesToShowBase = [...this.tables];
        this.display_v.chart = '';
        this.display_v.page_dialog = false;

        // Reset the prompt chat.
        this.promptMessages = [];

    }

    /**
     * Set new chart properties when editionChartPanel is closed
     * @param event 
     * @param properties properties to set
     */
 public onCloseChartProperties(event, response): void {
        // The unified chart dialog tags its response with `family`: 'live' (D3 category charts +
        // knob) carries a ready-made config patch; 'axis' carries the small custom-fields patch.
        if (response?.family === 'live') {
            this.onCloseLiveChartProperties(event, response);
            return;
        }
        if (!_.isEqual(event, EdaDialogCloseEvent.NONE) && response?.panelTitle !== undefined) {
            this.panel.title = response.panelTitle;
        }
        this.applyDialogChartConfig(event, readCustomFields(response, CUSTOM_CHART_CONFIG_FIELDS), 'chartController');
}


    public onCloseTableProperties(event, properties: TableConfig, groupedSubtotalsPreview?: { cleanRows: any[], mergedRows: any[] }): void {
        if (!_.isEqual(event, EdaDialogCloseEvent.NONE)) {
            if (properties) {
                this.panel.content.query.output.config = properties;
                const config = new ChartConfig(properties);

                this.pendingGroupedSubtotalsPreview = groupedSubtotalsPreview;
                this.renderChart(this.currentQuery, this.chartLabels, this.chartData, this.graficos.chartType, this.graficos.edaChart, config);

            }
            //not saved alert message
            this.dashboardService.setNotSaved(true);
        }
        this.tableController = undefined;
        this.cdr.markForCheck();
    }

    public onCloseMapProperties(event, response: {
        logarithmicScale: boolean,
        legendPosition: string,
        baseLayer: boolean,
        draggable: boolean,
        zoom: number,
        coordinates: Array<Array<number>>,
        assignedColors: any[],
        color?: string
    }): void {
        if (!_.isEqual(event, EdaDialogCloseEvent.NONE)) {
            this.panel.content.query.output.config = {
                ...this.panel.content.query.output.config,
                assignedColors: response.assignedColors,
                color: response.color, // legacy
                logarithmicScale: response.logarithmicScale,
                legendPosition: response.legendPosition,
                baseLayer: response.baseLayer,
                draggable: response.draggable,
                zoom: response.zoom,
                coordinates: response.coordinates
            };

            const config = new ChartConfig(this.panel.content.query.output.config);
            this.renderChart( this.currentQuery, this.chartLabels, this.chartData, this.graficos.chartType, this.graficos.edaChart, config);
            this.dashboardService.setNotSaved(true);
        }
        this.mapController = undefined;
        this.cdr.markForCheck();
    }
        
    public onCloseMapCoordProperties(event, response: { 
        assignedColors: any[],
        initialColor?: string,  // For legacy compatibility.
        finalColor?: string,    // For legacy compatibility.
        logarithmicScale: boolean, 
        draggable: boolean, 
        zoom: number, 
        coordinates: Array<Array<number>> 
    }): void {
        if (!_.isEqual(event, EdaDialogCloseEvent.NONE)) {
            this.panel.content.query.output.config = {
                ...this.panel.content.query.output.config,
                assignedColors: response.assignedColors, 
                logarithmicScale: response.logarithmicScale,
                draggable: response.draggable,
                zoom: response.zoom,
                coordinates: response.coordinates
            };
            
            const config = new ChartConfig(this.panel.content.query.output.config);
            this.renderChart(this.currentQuery, this.chartLabels, this.chartData, 
                this.graficos.chartType, this.graficos.edaChart, config);
            this.dashboardService.setNotSaved(true);
        }
        this.mapCoordController = undefined;
        this.cdr.markForCheck();
    }

    /** Shared tail for every onClose*Properties handler: merges into the existing config (not a wholesale replace), re-renders, clears the controller. */
    private applyDialogChartConfig(event: EdaDialogCloseEvent, configPatch: any, controllerField: 'chartController'): void {
        if (!_.isEqual(event, EdaDialogCloseEvent.NONE)) {
            this.panel.content.query.output.config = {
                ...this.panel.content.query.output.config,
                ...configPatch
            };
            const config = new ChartConfig(this.panel.content.query.output.config);
            this.renderChart(this.currentQuery, this.chartLabels, this.chartData, this.graficos.chartType, this.graficos.edaChart, config);
            this.dashboardService.setNotSaved(true);
        }
        (this as any)[controllerField] = undefined;
    }

    /** Matches bubblechart/scatter/treeMap/sunburst/parallelSets' positional `colors` array back onto assignedColors by chart value. */
    private recolorLegacyAssignedColors(chartValues: (string | number)[], response: any): any[] {
        const instance = this.panelChart.componentRef.instance;
        instance.assignedColors.forEach((e: any) => {
            if (chartValues.includes(e.value)) {
                const indexColor = chartValues.findIndex((v: string | number) => v === e.value);
                e.color = response.colors[indexColor];
            }
        });
        return instance.assignedColors;
    }

    private static readonly RECOLOR_CHART_TYPES: (CategoryChartType | string)[] = ['treeMap', 'bubblechart', 'scatterPlot', 'parallelSets', 'sunburst', 'raceBar'];

    /**
     * Close handler for the 'live' family (D3 category charts + knob). The dialog already built a
     * ready-to-merge config patch; here we only re-match the positional colors[] for the few types
     * that store colours per-row, then merge-patch (never wholesale replace) and re-render.
     */
    public onCloseLiveChartProperties(event, response): void {
        if (_.isEqual(event, EdaDialogCloseEvent.NONE)) { this.chartController = undefined; this.cdr.markForCheck(); return; }

        const { family, chartType, panelTitle, ...patch } = response ?? {};
        if (panelTitle !== undefined) this.panel.title = panelTitle;
        if (EdaBlankPanelComponent.RECOLOR_CHART_TYPES.includes(chartType)) {
            const chartValues = getChartCategoryValues(chartType, this.panelChart.componentRef.instance);
            patch.assignedColors = this.recolorLegacyAssignedColors(chartValues, response);
        }
        this.applyDialogChartConfig(event, patch, 'chartController');
    }

    public onCloseTreeTableProperties(event, response) {

        if(!_.isEqual(event, EdaDialogCloseEvent.NONE)) {
            this.panel.content.query.output.config = response;
            const config = new ChartConfig(response);
            this.renderChart(this.currentQuery, this.chartLabels, this.chartData, this.graficos.chartType, this.graficos.edaChart, config);
        }

        this.treeTableController = undefined;
        this.cdr.markForCheck();

    }

    public onCloseLinkDashboardProperties(event, response: LinkedDashboardProps): void {

        if (!_.isEqual(event, EdaDialogCloseEvent.NONE)) {

            this.panel.linkedDashboard = response ? true : false;
            this.panel.linkedDashboardProps = response;
            this.renderChart(
                this.currentQuery, this.chartLabels, this.chartData,
                this.graficos.chartType, this.graficos.edaChart, ChartsConfigUtils.setConfig(this)
            );


            this.dashboardService.setNotSaved(true);
        }

        this.linkDashboardController = undefined;
        this.cdr.markForCheck();
    }

    public onCloseKpiProperties(event, response): void {
    if (!_.isEqual(event, EdaDialogCloseEvent.NONE)) {

        if (response.chartType === 'kpideviation') {
            this.panel.content.query.output.config = {
                ...this.panel.content.query.output.config,
                backgroundColor: response.backgroundColor || '',
                kpiColor: response.kpiColor || '',
                prefixImage: response.prefixImage || '',
                sufix: response.sufix || '',
                valueFontScale: response.valueFontScale ?? KPI_CONFIG.DEFAULT_FONT_SCALE,
                alertLimits: response.alerts || [],
                roundedBars: response.roundedBars ?? true,
                imageScale: response.imageScale,
                sufixFontScale: response.sufixFontScale,
                auxFontScale: response.auxFontScale,
                deltaFontScale: response.deltaFontScale,
            };
            const config = new ChartConfig(new KpiConfig({
                backgroundColor: response.backgroundColor || '',
                kpiColor: response.kpiColor || '',
                prefixImage: response.prefixImage || '',
                sufix: response.sufix || '',
                valueFontScale: response.valueFontScale ?? KPI_CONFIG.DEFAULT_FONT_SCALE,
                alertLimits: response.alerts || [],
                roundedBars: response.roundedBars ?? true,
                imageScale: response.imageScale,
                sufixFontScale: response.sufixFontScale,
                auxFontScale: response.auxFontScale,
                deltaFontScale: response.deltaFontScale,
            }));
            this.renderChart(this.currentQuery, this.chartLabels, this.chartData, 'kpideviation', 'kpideviation', config);
            this.dashboardService.setNotSaved(true);
            this.kpiController = undefined;
            this.cdr.markForCheck();
            return;
        }

        // Usar spread operator para mantener el config existente
        // Use the spread operator to preserve the existing config.
        this.panel.content.query.output.config = {
            ...this.panel.content.query.output.config,
            assignedColors: response.assignedColors,
            alertLimits: response.alerts,
            sufix: response.sufix,
            modifiedFontPoints: response.modifiedFontPoints || 0,
            backgroundColor: response.backgroundColor || '',
            kpiColor: response.kpiColor || '',
            prefixImage: response.prefixImage || '',
            imageScale: response.imageScale,
            valueFontScale: response.valueFontScale,
            sufixFontScale: response.sufixFontScale,
            // kpitrend only (harmless/unused for kpibar/kpiline/kpiarea): auxiliary/delta text scales.
            auxFontScale: response.auxFontScale,
            deltaFontScale: response.deltaFontScale,
        };

        if (response.edaChart) {
            this.panel.content.query.output.config.chartType = response.chartType;
            this.panel.content.query.output.config.chartSubType = response.chartSubType;
        }

        // graphOptions is present for kpibar/kpiline/kpiarea/kpitrend (see kpi-dialog.component.ts's
        // showGraphTab) - the compact mini-chart's own bar/line/area/axis options tab, same one for
        // all four.
        const graphOptions = response.graphOptions;
        const layout: any = graphOptions ? {
            chartType: response.chartSubType,
            assignedColors: response.assignedColors,
            ...graphOptions,
        } : undefined;

        const config = new ChartConfig(
            new KpiConfig({
                sufix: response.sufix,
                alertLimits: response.alerts,
                edaChart: layout,
                assignedColors: response.assignedColors,
                modifiedFontPoints: response.modifiedFontPoints || 0,
                backgroundColor: response.backgroundColor || '',
                kpiColor: response.kpiColor || '',
                prefixImage: response.prefixImage || '',
                imageScale: response.imageScale,
                valueFontScale: response.valueFontScale,
                sufixFontScale: response.sufixFontScale,
                auxFontScale: response.auxFontScale,
                deltaFontScale: response.deltaFontScale,
            })
        );

        this.renderChart(
            this.currentQuery,
            this.chartLabels,
            this.chartData,
            response.chartType,
            response.chartSubType,
            config
        );
        this.dashboardService.setNotSaved(true);
    }
    this.kpiController = undefined;
    this.cdr.markForCheck();
}

    public onClosedynamicTextProperties(event, response): void {
        if (!_.isEqual(event, EdaDialogCloseEvent.NONE)) {
            const config = new ChartConfig(new DynamicTextConfig(response.color, response.modifiedFontPoints || 0));
            this.renderChart(this.currentQuery, this.chartLabels, this.chartData, this.graficos.chartType, this.graficos.edaChart, config);

            this.dashboardService.setNotSaved(true);
        }
        this.dynamicTextController = undefined;
        this.cdr.markForCheck();
    }

    public handleTabChange(event: any): void {
        this.index = event.index;
        if (this.index === 1) {
            const content = this.panel.content;
            /**Reload  to render, needs timeOut for whatever reason :/  */
            if (content &&
                (
                    content.chart === 'coordinatesMap'
                    || content.chart === 'geoJsonMap'
                    || content.chart === 'parallelSets'
                    || content.chart === 'treeMap'
                    || content.chart === 'scatterPlot'
                    || content.chart === 'funnel'
                    || content.chart === 'knob'
                    || content.chart === 'sunburst'
                    || content.chart === 'bubblechart'
                    || content.chart === 'raceBar'
                    || content.chart === 'dynamicText')
            ) {

                setTimeout(() => {
                    const config = ChartsConfigUtils.recoverConfig(content.chart, content.query.output.config);
                    this.changeChartType(content.chart, content.edaChart, config);
                })
            }
        }

    }

    public onResize(event) {
        this.display_v.responsive = event.currentTarget.innerWidth <= 1440;
        //this.screenWidth = event.currentTarget.innerWidth;
    }

    /** Run query From dashboard component */
    public runQueryFromDashboard = (globalFilters: boolean) => QueryUtils.runQuery(this, globalFilters);

    /**
    * Function that initializes axes in their basic form → basic pivot table.
    */
    public initAxes(currenQuery) {

        // column_name holds the result key (table_id.column_name when repeated): the crosstable engine
        // matches axis items against the table fields, which are keyed by it
        const toAxisItem = (v: any) => ({ column_name: resultColumnKey(v, currenQuery), column_type: v.column_type, description: v.display_name.default });

        // itemX = "Vertical axis" (rows), itemY = "Horizontal axis" (columns), itemZ = numeric measures.
        // Every non-numeric column but the last goes to the rows, the last one to the columns
        // and every numeric column to the measures.
        const dimensions = currenQuery.filter((v: any) => v.column_type !== 'numeric').map(toAxisItem);
        let itemZ = currenQuery.filter((v: any) => v.column_type === 'numeric').map(toAxisItem);
        let itemX = [];
        let itemY = [];

        if (dimensions.length === 0) {
            // Only numeric columns: the first one acts as the row dimension
            itemX = itemZ.slice(0, 1);
            itemZ = itemZ.slice(1);
        } else if (dimensions.length === 1) {
            itemX = dimensions;
        } else {
            itemX = dimensions.slice(0, -1);
            itemY = dimensions.slice(-1);
        }

        if(itemY.length===0 && itemZ.length > 0){
            itemY.push(itemZ[0]);
            itemZ.shift();
        }

        // Columns with downChild (parent-child families) must always be on the vertical axis (itemX).
        // Any that remain in itemY (horizontal) are moved to itemX.
        const navParentNames = new Set(currenQuery.filter((c: any) => c.downChild).map((c: any) => resultColumnKey(c, currenQuery)));
        const toMoveToVertical: any[] = [];
        itemY = itemY.filter((item: any) => {
            if (navParentNames.has(item.column_name)) { toMoveToVertical.push(item); return false; }
            return true;
        });
        itemX.push(...toMoveToVertical);

        // Columns flagged with _forceItemX (previously nav-children detached in pivot mode)
        // must also be moved to itemX to prevent itemY from expanding excessively and causing a potential OOM in the pivot table.
        const forceXNames = new Set(currenQuery.filter((c: any) => c._forceItemX).map((c: any) => resultColumnKey(c, currenQuery)));
        if (forceXNames.size > 0) {
            const toForceVertical: any[] = [];
            itemY = itemY.filter((item: any) => {
                if (forceXNames.has(item.column_name)) { toForceVertical.push(item); return false; }
                return true;
            });
            itemX.push(...toForceVertical);
            // Clear flags so they don't persist across subsequent initAxes calls
            for (const col of currenQuery) {
                if (col._forceItemX) delete col._forceItemX;
            }
        }

        // If itemY is now empty, promote the first numeric measure as a column axis
        if (itemY.length === 0 && itemZ.length > 0) {
            itemY.push(itemZ[0]);
            itemZ.shift();
        }

        return [{ itemX: itemX, itemY: itemY, itemZ: itemZ }]

    }

    /**
    * Reconciles previously saved crosstable axes with the current query: drops the axis items
    * whose column is no longer in the query and adds the new query columns (non-numeric ones
    * to the rows, numeric ones to the measures), keeping the user's own arrangement for the rest.
    */
    public syncAxesWithQuery(axes: any[], currenQuery: any[]): any[] {
        if (!axes?.[0]) return this.initAxes(currenQuery);

        const sameColumn = (item: any, col: any) =>
            item.column_name === resultColumnKey(col, currenQuery) && item.description === col.display_name.default;
        const inQuery = (item: any) => currenQuery.some((col: any) => sameColumn(item, col));

        const itemX = (axes[0].itemX || []).filter(inQuery);
        const itemY = (axes[0].itemY || []).filter(inQuery);
        const itemZ = (axes[0].itemZ || []).filter(inQuery);
        const placed = [...itemX, ...itemY, ...itemZ];

        currenQuery
            .filter((col: any) => !placed.some((item: any) => sameColumn(item, col)))
            .forEach((col: any) => {
                const item = { column_name: resultColumnKey(col, currenQuery), column_type: col.column_type, description: col.display_name.default };
                (col.column_type === 'numeric' ? itemZ : itemX).push(item);
            });

        // Any axis left empty means the saved layout no longer fits the query: start over
        if (itemX.length === 0 || itemY.length === 0 || itemZ.length === 0) return this.initAxes(currenQuery);

        return [{ itemX, itemY, itemZ }];
    }

    /**
    * Runs actual query when execute button is pressed to check for heavy queries
    */
    public runManualQuery = () => {

        if(!this.groupByEnabled) {
            let isAnAggregation: boolean = false;
            isAnAggregation = this.currentQuery.some((column: any) =>
                column.aggregation_type.some((at: any) =>
                    at.selected && at.value !== 'none'
                )
            );
            if(isAnAggregation) {
                this.alertService.addWarning($localize`:@@mustAddTheGroupingsToRunWithAggregations:Debe activar las agrupaciones para ejecutar con agregaciones configuradas en los atributos`);
                return;
            }
        }

        const chartType = this.panelChart?.props?.chartType || '';

        if (chartType == 'crosstable' && this.indextab === 1) {
            this.makeNewCrosstable();
        } else {
            QueryUtils.runManualQuery(this);
        }

        this.indextab = 1;
    };

    public moveItem = (column: any) => {
        PanelInteractionUtils.moveItem(this, column);

        // First column of a new panel (query never executed): let the dashboard try to
        // inherit an existing TREE global filter's path for this rootTable.
        if (this.selectedQueryMode === 'TREE' && this.currentQuery.length === 1 && _.isNil(this.panel.content) && this.rootTable) {
            this.rootTableFirstSet.emit(this.rootTable.table_name);
        }

        const sortingMatch = this.resultSortingColumns.find(
            c => c.column_name === column.column_name && c.table_id === column.table_id
        );
        if (sortingMatch?.ordenation_type) {
            const queryMatch = this.currentQuery.find(
                c => c.column_name === column.column_name && c.table_id === column.table_id
            );
            if (queryMatch) queryMatch.ordenation_type = sortingMatch.ordenation_type;
        }

        if (this.selectedQueryMode == 'TREE' && this.currentQuery.length === 1) {
            PanelInteractionUtils.loadTableNodes(this);
            this.displayedTableNodes = this.tableNodes;
            this.rootTableFirstSet.emit(this.rootTable?.table_name);
       }
    }

    public searchRelations = (c: Column) => PanelInteractionUtils.searchRelations(this, c);

    public loadColumns = (table: any) => PanelInteractionUtils.loadColumns(this, table, true);

    public removeColumn = (c: Column, list?: string) => {
        // The root table restriction only applies in TREE mode.
        const isTreeMode = this.selectedQueryMode === 'TREE';

        const rootTableName = this.rootTable?.table_name;
        const isNotRootColumn = !!c?.joins?.length || (!!rootTableName && c?.table_id !== rootTableName);
        const rootColumnElements = this.currentQuery.filter(col => !col?.joins?.length && (!rootTableName || col?.table_id === rootTableName)).length;
        const currentQueryLength = this.currentQuery.length;

        if (!isTreeMode || isNotRootColumn || rootColumnElements > 1 || currentQueryLength === 1) {
            const columnHadFilter = this.selectedFilters.some((sf: any) => sf.filter_column === c.column_name);

            // Last column of a new panel (query never executed): reset global filter config before utils runs.

            if (currentQueryLength === 1 && _.isNil(this.panel.content)) {
                this.rootTableCleared.emit();
                this.globalFilters = [];
            }

            const removed = PanelInteractionUtils.removeColumn(this, c, list);
            if (removed !== false) {
                // We check whether a field being removed had a filter in selectedFilters (this is verified before removeColumn deletes it).
                if (columnHadFilter) {
                    if (this.sortedFilters.length !== 0) {
                        this.alertService.addWarning($localize`:@@filterSettingsReboot:La configuración de filtros se ha reiniciado`);
                    }
                    this.sortedFilters = []; // resets the values because one or more filters were deleted
                }
                // Clean up downChild references to the removed column
                const removedKey = `${c.table_id}.${c.column_name}`;
                for (const col of this.currentQuery) {
                    if (col.downChild &&
                        `${col.downChild.table_id}.${col.downChild.column_name}` === removedKey) {
                        delete col.downChild;
                    }
                }
                // Clean up any nav state for this column
                this.navState = this.navState.filter(d => d.rootKey !== removedKey);
            }
        }
        else {
            // We stop event propagation to prevent the attributes panel from opening.
            event.stopPropagation();
            this.alertService.addError($localize`:@@cannotRemoveLastColumn:No se puede eliminar todas las columnas de la tabla raíz sin eliminar las columnas dependientes.`);
        }
    }
    
    public getOptionDescription = (value: string): string => EbpUtils.getOptionDescription(value);

    public getOptionIcon = (value: string): string => EbpUtils.getOptionIcon(value);

    public chartType = (type: string): number => EbpUtils.chartType(type);

    public getTooManyDataDescription = ():
        string => $localize`:@@tooManyValuestext:Hay demasiados valores para este gráfico. Agrega o filtra los datos para poder visualizarlos mejor.`

    public getChartType() {
        if (this.panel.content) {
            return this.panel.content.chart;
        } else return null;
    }

    /** It duplicates a dashboard panel and positions it one step below the original.*/
    public duplicatePanel(): void {
        const sourcePanelId = this.panel.id;
        let duplicatedPanel = _.cloneDeep(this.panel, true);
        duplicatedPanel.id = this.fileUtiles.generateUUID();
        duplicatedPanel.y = duplicatedPanel.y + 1;
        duplicatedPanel._isDuplicate = true;
        this.duplicate.emit({ panel: duplicatedPanel, sourcePanelId });
    }

    
    public removePanel(): void {
        this.remove.emit(this.panel.id);
    }



    public async getQuery($event: MouseEvent) {

        if(!this.groupByEnabled) {
            let isAnAggregation: boolean = false;
            isAnAggregation = this.currentQuery.some((column: any) =>
                column.aggregation_type.some((at: any) =>
                    at.selected && at.value !== 'none'
                )
            );
            if(isAnAggregation) {
                this.alertService.addWarning($localize`:@@mustAddTheGroupingsToRunWithAggregations:Debe activar las agrupaciones para ejecutar con agregaciones configuradas en los atributos`);
                return;
            }
        }

        this.display_v.showQueryContainer = true;
        this.display_v.minispinnerSQL = true;
        this.queryFromServer = null;

        // this.op.toggle($event);

        const query = QueryUtils.initEdaQuery(this);
        let serverQuery = await QueryUtils.getQueryFromServer(this, query);

        let whereIndex = serverQuery.lastIndexOf('where 1 = 1');
        const TO_REPLACE_SIZE = 16;
        if (whereIndex >= 0) {
            serverQuery = serverQuery.substring(0, whereIndex - 1) + '\nwhere ' + serverQuery.substring(whereIndex + TO_REPLACE_SIZE, serverQuery.length);
        }
        let length = serverQuery.length;

        for (let i = 0; i < length; i++) {
            if (serverQuery[i] === '\n') {
                serverQuery = serverQuery.slice(0, i) + " " + serverQuery.slice(i);
                length++;
                i++;
            }
        }
        this.display_v.minispinnerSQL = false;
        this.queryFromServer = serverQuery;
        this.cdr.markForCheck();
    }

    public migrateQuery() {
        this.currentSQLQuery = this.queryFromServer;
        this.queryFromServer = '';
        this.currentQuery = [];
        this.filtredColumns = [];
        this.selectedQueryMode = 'SQL';
    }

    public changeQueryMode(): void {
        this.index = 0;
        this.currentSQLQuery = '';
        this.currentQuery = [];
        this.filtredColumns = [];
        this.display_v.btnSave = true;
        this.rootTable = undefined;
        this.action.emit({ code: 'QUERYMODE', data: { queryMode: this.selectedQueryMode, panel: this.panel } })
    }


    private _panelInfoOverlayTimeout: ReturnType<typeof setTimeout> | null = null;

    public showPanelInfoOverlay(event: Event, overlay: any): void {
        this._panelInfoOverlayTimeout = setTimeout(() => { this.cdr.markForCheck(); overlay.show(event); }, 1000);
    }

    public hidePanelInfoOverlay(overlay: any): void {
        if (this._panelInfoOverlayTimeout) {
            clearTimeout(this._panelInfoOverlayTimeout);
            this._panelInfoOverlayTimeout = null;
        }
        overlay.hide();
    }

    /** This funciton return the display name for a given table. Its used for the query resumen      */
    public getNiceTableName(table: any) {
        return this.tables.find( t => t.table_name === table)?.display_name?.default;
    }


    public onWhatIfDialog(): void {
        this.display_v.whatIf_dialog = true;
    }

    
    public getColumnJoins(column: Column) {
        let pathStr = '';
        if (column.joins?.length > 0) {


            for (const path of column.joins) {
                const table = (path[0]||'');
                let tableName = this.getNiceTableName(table);
                if (!tableName) tableName = this.getNiceTableName(table.split('.')[0]);

                pathStr += ` ${tableName} <i class="pi pi-angle-right"></i> `;
            }
        } else if (column.valueListSource) {
            const tableName = this.getNiceTableName(column.valueListSource.target_table);
            if (tableName) pathStr += ` ${tableName} → `;
        }


        return pathStr
    }

    public getFilterJoins(filter: any) {
        let pathStr = '';
        if (filter.joins?.length > 0) {

            for (const path of filter.joins) {
                const table = (path[0]||'');
                let tableName = this.getNiceTableName(table);
                if (!tableName) tableName = this.getNiceTableName(table.split('.')[0]);

                pathStr += ` ${tableName} <i class="pi pi-angle-right"></i> `;
            }
        } else if (filter.valueListSource) {
            const tableName = this.getNiceTableName(filter.valueListSource.target_table);
            if (tableName) pathStr += ` ${tableName} → `;
        }

        return pathStr
    }

    public getDisplayAggregation(aggregation: any) {
        let str = '';
        const aggregationText = AGG_TYPES.filter(agg => agg.value === aggregation.value)[0].label
        str = `&nbsp<strong>( ${aggregationText} )</strong>&nbsp`;
        return str;
    }

    public getDisplayFilterStr(filter: any) {
        let str = '';

        const table = this.findTable(filter.filter_table.split('.')[0]);

        if (table && table.table_name) {
            const tableName = table.display_name?.default;
            const columnName = table.columns.find((c) => c.column_name == filter.filter_column)?.display_name?.default;

            const values = filter.filter_elements[0]?.value1;
            const values2 = filter.filter_elements[1]?.value2;

            const whereMessage: string = $localize`:@@whereMessage: Filtro sobre todos los registros`;
            const havingMessage: string = $localize`:@@havingMessage: Filtro sobre los resultados`;

            // Naming convention: WHERE => Filter on all records | HAVING => Filter on results
            const filterBeforeGroupingText = filter.filterBeforeGrouping ? whereMessage : havingMessage
            // Aggregation
            const aggregation = filter.aggregation_type;
            let valueStr = '';

            if (filter.selectedRange) {
                // Dynamic date range (e.g. "Aquesta setmana") — show its label instead of the
                // literal dates it currently resolves to, which change every time the query runs.
                valueStr = `"${rangeDateFormats.find(r => r.value === filter.selectedRange)?.label || filter.selectedRange}"`;
            } else if (values) {
                if (values.length == 1 && !['in', 'not_in'].includes(filter.filter_type)) {
                    valueStr = `"${values[0]}"`;
                }  else if (values.length > 1 || ['in', 'not_in'].includes(filter.filter_type)) {
                    valueStr = `[${values.map((v: string) => (`"${v}"`) ).join(', ')}]`;
                    valueStr = valueStr.replace('emptyString', this.emptyStringString); // This is done in case nulls are filtered out from the dashboard that can be internationalised.
                }

                if (values2) {
                    if (values2.length == 1) {
                        valueStr = `"${values[0]}" - "${values2[0]}"`;
                    }  else if (values2.length > 1) {
                        valueStr = `AND [${values2.map((v: string) => (`"${v}"`) ).join(', ')}]`;
                    }
                }

            }


            let aggregationLabel = '';
            if(AGG_TYPES.filter(agg => agg.value === aggregation).length !== 0) aggregationLabel = AGG_TYPES.filter(agg => agg.value === aggregation)[0].label;

            // display_filter_type carries the operator the user actually picked (e.g. 'in' -> "Dentro de"),
            // already resolved to its label — filter_type may have been remapped for the backend's sake
            // (e.g. a dynamic 'in' range becomes 'between' since the backend can't range over 'in').
            // Fall back to resolving filter_type's own label (not just the raw value) for filters
            // persisted before display_filter_type existed — e.g. a static 'in' still reads 'in' as
            // its wire type (only a dynamic range gets remapped to 'between'), so the lookup still works.
            let filterType = filter.display_filter_type
                || this.chartUtils.filterTypesLabels.find(f => f.value === filter.filter_type)?.label
                || filter.filter_type;

            str = `<strong>${tableName}</strong>&nbsp[${columnName}]&nbsp<strong>${filterType}</strong>&nbsp${valueStr}  &nbsp<strong>${filterBeforeGroupingText}</strong>&nbsp${aggregationLabel ? ` - ${this.aggregationText}: &nbsp<strong>${aggregationLabel}</strong>` : ''}&nbsp`;
        }

        return str;
    }

    /** False for a filter that's been cleared (no value, no dynamic range) — it applies no real
     * constraint and shouldn't be listed as an active filter in the summary overlay/dialog. */
    public isFilterActive(filter: any): boolean {
        const noValueTypes = ['not_null', 'not_null_nor_empty', 'null_or_empty'];
        if (noValueTypes.includes(filter.filter_type)) return true;
        if (filter.selectedRange) return true;

        const value1 = filter.filter_elements?.[0]?.value1;
        const value2 = filter.filter_elements?.[1]?.value2;
        return (Array.isArray(value1) && value1.length > 0) || (Array.isArray(value2) && value2.length > 0);
    }

    public hasActiveFilters(filters: any[]): boolean {
        return (filters || []).some(f => this.isFilterActive(f));
    }

    public onCloseWhatIfDialog(): void {
        this.display_v.whatIf_dialog = false;
    }

    public closeChatGpt(event: any) {
        this.isVisibleEbpChatGpt = false;
    } 

    public onFilterMapper() {
        this.display_v.filterMapperDialog = true;
    }

    public onCloseFilterMapperDialog(response?: any): void {
        if (response) {
            this.panel.globalFilterMap = response.connections || [];
            this.dashboardService.setNotSaved(true);
        }

        this.display_v.filterMapperDialog = false;
    }

    public isSpecialChart(type: string): boolean {
        return ['kpi', 'knob', 'dynamicText'].includes(type);
    }

    public disableRunQuery(): boolean {
        let disable = false;
        if (this.selectedQueryMode !== 'SQL') {
            if (this.currentQuery.length === 0 && this.index === 0) {
                disable = true;
            }
        } else {
            if (_.isNil(this.sqlOriginTables)) {
                disable = true;
            }
        }

        if (this.panelChart?.props?.chartType == 'crosstable' && this.indextab === 1) {
            if (!this.isCrosstableValid()) return true;
        }

        return disable;
    }

    /**
    * Function that reorders the currentQuery array according to the new sort order of the axes variable returned by the drag-and-drop component.
    */
    public newCurrentQuery(currenQuery, axes) {

        let newCurrentQuery = []

        // Each axis item takes ONE query column: the one with its result key and display name,
        // falling back to the display name alone for items saved before keys were stored
        const pickColumn = (e: any) => {
            const free = currenQuery.filter(cq => !newCurrentQuery.includes(cq));
            const cq = free.find(c => e.column_name === resultColumnKey(c, currenQuery) && e.description === c.display_name.default)
                || free.find(c => e.description === c.display_name.default);
            if (cq) newCurrentQuery.push(cq);
        };

        axes[0].itemX.forEach(pickColumn);
        axes[0].itemY.forEach(pickColumn);
        axes[0].itemZ.forEach(pickColumn);

        // Nav-child columns are excluded from axes (drag-drop never shows them) but must
        // remain in currentQuery so the navigation hierarchy stays intact.
        const navChildKeys = new Set(
            newCurrentQuery
                .filter((col: any) => col.downChild)
                .map((col: any) => `${col.downChild.table_id}.${col.downChild.column_name}`)
        );
        currenQuery.forEach((col: any) => {
            const key = `${col.table_id}.${col.column_name}`;
            if (navChildKeys.has(key) && !newCurrentQuery.find((c: any) => c.table_id === col.table_id && c.column_name === col.column_name)) {
                newCurrentQuery.push(col);
            }
        });

        return newCurrentQuery;

    }

    // Function that receives the axes variable modified by the drag-and-drop component.
    public newAxesOrdering(newAxes) {
        // itemX = vertical axis. If the user drags a parent with children into itemY (horizontal)
        // or itemZ (numeric), we move it back to itemX to enforce the restriction.
        if (newAxes[0]) {
            const navParentNames = new Set(
                this.currentQuery.filter((col: any) => col.downChild).map((col: any) => resultColumnKey(col, this.currentQuery))
            );
            const toMoveToVertical: any[] = [];
            newAxes[0].itemY = newAxes[0].itemY.filter((item: any) => {
                if (navParentNames.has(item.column_name)) { toMoveToVertical.push(item); return false; }
                return true;
            });
            newAxes[0].itemZ = newAxes[0].itemZ.filter((item: any) => {
                if (navParentNames.has(item.column_name)) { toMoveToVertical.push(item); return false; }
                return true;
            });
            if (toMoveToVertical.length) newAxes[0].itemX.push(...toMoveToVertical);
        }

        this.axes = newAxes;
        this.newAxesChanged = true; // Indicates that the generic pivot table will be used.
        const config = this.panelChartConfig.config.getConfig(); // Acquire the config configuration.
        this.currentQuery = this.newCurrentQuery(this.currentQuery, newAxes); // Reorder currentQuery.
        config['ordering'] = [{axes: newAxes}]; // Add the new axes to the config.
        this.copyConfigCrossTable = JSON.parse(JSON.stringify(config));
        QueryUtils.runManualQuery(this) // Executing with the new currentQuery configuration.
    }


    getAttributeTypeIcon(type: string) {
        const icons = {
            numeric: 'mdi-numeric',
            date: 'mdi-calendar-text',
            coordinate: 'mdi-map-marker',
            text: 'mdi-alphabetical',
            html: 'mdi-language-html5'
        };
        return icons[type as keyof typeof icons] || '';
    }

    // New method to control which section is open.
    toggleSection(section: string): void {
        this.sqlIndicationOpenSection = this.sqlIndicationOpenSection === section ? '' : section
    }

    // Method to check if a section is open.
    isSectionOpen(section: string): boolean {
        return this.sqlIndicationOpenSection === section
    }

    // Method that compares the original table with the current one (cross table only).
    isCrosstableModified(): boolean {
        if (this.panelChart?.props?.chartType == 'crosstable' && this.indextab === 1) {
            if(this.dragDrop?.newAxesOrdering.length !== 0)
                return this.dragDrop?.newAxesOrdering!=this.axes;
        }
        return false;
    }

    // Method that executes the apply action for the crosstable.
    makeNewCrosstable() {
        this.dragDrop.temporalExecution();
    }

    // Method that checks whether the crosstable is valid or not.
    isCrosstableValid():boolean {
        return this.dragDrop?.validated;
    }

    toggleGroupBy(): void {        
        if(this.groupByEnabled) {
            const currentQueryLength = this.currentQuery.length
            let isAnAggregation: boolean = false;

            isAnAggregation = this.currentQuery.some((column: any) =>
                column.aggregation_type.some((at: any) =>
                    at.selected && at.value !== 'none'
                )
            );

            if(currentQueryLength !== 0){
                if(isAnAggregation) {
                    this.alertService.addWarning($localize`:@@noAttributeShouldHaveAggregation:Ningún Atributo debe tener agregación`);
                    return;
                }
            } else {
                this.alertService.addWarning($localize`:@@mustConfigureAtLeastOneAttribute:Debe configurar un atributo como mínimo para habilitar esta opción`);
                return
            }
        }
        
        this.groupByEnabled = !this.groupByEnabled;
    }

    dynamicFiltersInteraction(): void {
        this.dynamicFilters = !this.dynamicFilters;
    }

    newCurrentQueryUpdate(event: any) {
        this.currentQuery = event;
    }

    onChartSuggestionSelected(event: { type: string, subType: string }): void {
        const chartType = this.chartUtils.chartTypes.find(
            o => o.value === event.type && o.subValue === event.subType
        );
        if (chartType) {
            this.chartForm.patchValue({ chart: chartType });
        }
        QueryUtils.runManualQuery(this);
        this.indextab = 1;
    }

    principalTableUpdate(event: any) {

        const {principalTable, currentQuery, queryLimit} = event

        this.queryLimit = queryLimit;

        const rootTable = this.tables.find((table: any) => {
            return table.table_name === principalTable;
        })
        
        this.rootTable = _.cloneDeep(rootTable);
        this.userSelectedTable = principalTable;
                
        let columns: any[] = []
        columns = rootTable.columns.filter((col: any) => {
            if(col.visible) return !currentQuery.some((e: any) => e.column_name === col.column_name)
        })

        this.columns = columns;
    }

    newSelectedFiltersUpdate(event: any) {
        const {filteredColumns, selectedFilters} = event
        this.selectedFilters = _.cloneDeep(selectedFilters)
        this.filtredColumns = _.cloneDeep(filteredColumns)
    }

    trackByTable(_index: number, table: any): any {
        return table.value;
    }

    startEditTitle() {
        this.editingTitle = true;
        this.titleClick=true;
    }

    // ─── AND/OR Filter Dialog ────────────────────────────────────────────────

    public filterAndOrDialog(): void {
        const numFilters = this.selectedFilters.length + this.globalFilters.length;
        if (numFilters === 0) {
            this.alertService.addWarning($localize`:@@withoutFilters:Aún no has configurado filtros. Usa el panel de filtros o los filtros globales`);
            return;
        }
        this.display_v.filterAndOr_dialog = true;
    }

    public onCloseFilterAndOrDialog(): void {
        this.display_v.filterAndOr_dialog = false;
    }

    public newSortedFiltersFunction(event: any[]): void {
        this.sortedFilters = event;
        this.display_v.btnSave = true;
        this.dashboardService.setNotSaved(true);
    }

    public updateSortedFiltersColumnDialogFunction(e: any): void {
        if (e.add) {
            if (this.sortedFilters.length !== 0) {
                const lastElement = this.sortedFilters[this.sortedFilters.length - 1];
                const newSortedFilter = {
                    cols: 3, rows: 1,
                    y: lastElement.y + 1, x: 0,
                    filter_table: e.filter.filter_table,
                    filter_column: e.filter.filter_column,
                    filter_type: e.filter.filter_type,
                    filter_column_type: e.filter.filter_column_type,
                    filter_elements: e.filter.filter_elements,
                    filter_codes: e.filter.filter_codes,
                    filter_id: e.filter.filter_id,
                    value: 'and',
                };
                this.sortedFilters.push(newSortedFilter);
                this.dashboardService.setNotSaved(true);
            }
        } else {
            if (this.sortedFilters.length !== 0) {
                this.alertService.addWarning($localize`:@@filterSettingsReboot:La configuración de filtros se ha reiniciado`);
            }
            this.sortedFilters = [];
            this.dashboardService.setNotSaved(true);
        }
    }

    public updateSortedFiltersFilterDialogFunction(e: any): void {
        if (e.add) {
            if (this.sortedFilters.length !== 0) {
                const lastElement = this.sortedFilters[this.sortedFilters.length - 1];
                const newSortedFilter = {
                    cols: 3, rows: 1,
                    y: lastElement.y + 1, x: 0,
                    filter_table: e.filter.filter_table,
                    filter_column: e.filter.filter_column,
                    filter_type: e.filter.filter_type,
                    filter_column_type: e.filter.filter_column_type,
                    filter_elements: e.filter.filter_elements,
                    filter_codes: e.filter.filter_codes,
                    filter_id: e.filter.filter_id,
                    value: 'and',
                };
                this.sortedFilters.push(newSortedFilter);
                this.dashboardService.setNotSaved(true);
            }
        } else {
            if (this.sortedFilters.length !== 0) {
                this.alertService.addWarning($localize`:@@filterSettingsReboot:La configuración de filtros se ha reiniciado`);
            }
            this.sortedFilters = [];
            this.dashboardService.setNotSaved(true);
        }
    }

    // ─── NAVIGATION FEATURE ────────────────────────────────────────────────────
    // The logic is in NavigationUtils—these are thin wrappers that pass this.
    public buildNavigationLinks(query: any): any[] {
        return NavigationUtils.buildNavigationLinks(this, query);
    }

    public handleNavEvent(event: any): void {
        if (event.navType === 'in') NavigationUtils.handleNavIn(this, event);
        else if (event.navType === 'out') NavigationUtils.handleNavOut(this, event);
    }

    public computeChildNavConfig(): {
        parentFields: string[],
        childFieldMap: { [k: string]: string },
        navColumnSubstitution: { [originalName: string]: string }
    } {
        return NavigationUtils.computeChildNavConfig(this);
    }

    private restoreNavigationLinks(panelContent: any): void {
        NavigationUtils.restoreNavigationLinks(this, panelContent);
    }

    private restoreDateNavState(panelContent: any): void {
        NavigationUtils.restoreDateNavState(this, panelContent);
    }

    private setupQueryContext(panelContent: any): void {
        const { modeSQL } = panelContent.query.query;
        const queryMode = this.selectedQueryMode;
        const isEdaMode = queryMode && queryMode !== 'SQL';
        if (isEdaMode || modeSQL === false) {
            if (queryMode === 'TREE') {
                this.rootTable = this.tables.find((t: any) => t.table_name === this.rootTable);
                for (const column of panelContent.query.query.fields) {
                    PanelInteractionUtils.assertTable(this, column);
                }
                PanelInteractionUtils.handleCurrentQuery2(this);
            } else {
                this.rootTable = null;
                PanelInteractionUtils.handleCurrentQuery(this);
            }
            this.restoreNavigationLinks(panelContent);
        }
    }

    // ─── END NAVIGATION FEATURE ────────────────────────────────────────────────
}
