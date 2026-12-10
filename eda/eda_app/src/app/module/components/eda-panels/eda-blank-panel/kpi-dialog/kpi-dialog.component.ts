import { EdaDialogCloseEvent, EdaDialog2Component } from '@eda/shared/components/shared-components.index';
import { AfterViewChecked, AfterViewInit, Component, ElementRef, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { KpiMailConfigModal } from '@eda/components/kpi-mail-config/kpi-mail-config.modal';
import { PanelChartComponent } from '../panel-charts/panel-chart.component';
import { PanelChart } from '../panel-charts/panel-chart';
import { UserService, FileUtiles } from '@eda/services/service.index';
import { KPI_CONFIG } from '@eda/configs/customizable/customizable_merged';
import { StyleProviderService, ChartUtilsService } from '@eda/services/service.index';
import * as _ from 'lodash';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ColorPickerModule } from 'primeng/colorpicker';
import { DropdownModule } from 'primeng/dropdown';
import { InputSwitchModule } from 'primeng/inputswitch';
import { MediaLibraryComponent } from '@eda/components/media-library/media-library.component';
import { MediaSrcPipe } from '@eda/pipes/media-src.pipe';


@Component({
    standalone: true,
    selector: 'app-kpi-dialog',
    templateUrl: './kpi-dialog.component.html',
    styleUrls: ['./kpi-dialog.component.css'],
    imports: [FormsModule, CommonModule, EdaDialog2Component, ColorPickerModule, PanelChartComponent, KpiMailConfigModal, DropdownModule, MediaLibraryComponent, MediaSrcPipe, InputSwitchModule]
})
export class KpiEditDialogComponent implements OnInit, AfterViewInit, AfterViewChecked, OnDestroy {
    @Input() controller: any;
    @ViewChild('PanelChartComponent', { static: false }) panelChartComponent: PanelChartComponent;
    @ViewChild('mailConfig', { static: false }) mailConfig: any;
    @ViewChild('previewContainer', { static: false }) previewContainer: ElementRef;
    public mailConfigOpen: boolean = false;
    public dashboardId: string = '';
    public panelId: string = '';
    public kpiPanels: any[] = [];

    public panelChartConfig: PanelChart = new PanelChart();
    
    // Use assignedColors instead of series
    public assignedColors: Array<{value: string, color: string, opacity?: number}> = [];
    private originalAssignedColors: Array<{value: string, color: string, opacity?: number}> = [];

    public value: number;
    public operand: string;
    public color: string = '#ff0000';
    public alerts: Array<any> = [];
    private originalAlerts: Array<any> = [];
    public alertInfo: string = $localize`:@@alertsInfo: Cuando el valor del kpi sea (=, <,>) que el valor definido cambiará el color del texto`;
    public ptooltipViewAlerts: string = $localize`:@@ptooltipViewAlerts:Configurar alertas`;

    /** Legacy single numeric "Tamaño" input - kpitrend/kpideviation only (unchanged, different components). */
    public modifiedFontPoints: number = 0;
    /** true → Edalitics mode (numeric inputs below) | false → forks mode (hover +/- buttons on the KPI itself) */
    public readonly useHoverResize: boolean = !KPI_CONFIG.USE_EDALITICS_SIZE_LOGIC;
    /** Edalitics mode only (plain kpi / kpi+chart); imageScale also reused as-is by kpideviation (both modes). */
    public imageScale: number = KPI_CONFIG.IMAGE_DEFAULT_SCALE;
    public valueFontScale: number = KPI_CONFIG.DEFAULT_FONT_SCALE;
    public sufixFontScale: number = KPI_CONFIG.DEFAULT_FONT_SCALE;
    /** kpitrend/kpideviation only: auxiliary texts and the increment/decrement row, each independently
     *  resizable - both modes, no hover equivalent (the texts are too small to hover individually).
     *  Same percentage-scale mechanism as the Edalitics image/value/suffix scales below. */
    public auxFontScale: number = KPI_CONFIG.DEFAULT_FONT_SCALE;
    public deltaFontScale: number = KPI_CONFIG.DEFAULT_FONT_SCALE;
    public readonly fontScaleMin = KPI_CONFIG.MIN_FONT_SCALE;
    public readonly fontScaleMax = KPI_CONFIG.MAX_FONT_SCALE;
    public readonly imageScaleMin = KPI_CONFIG.IMAGE_MIN_SCALE;
    /** kpideviation's image lives in a fixed-width column and only its own fill fraction scales -
     *  capped at 250% of its default fill so it can't dwarf the number; plain kpi/kpi+chart keep the
     *  full configured max. */
    public get imageScaleMax(): number {
        return this.isKpiDeviation ? Math.min(0.5, KPI_CONFIG.IMAGE_MAX_SCALE) : KPI_CONFIG.IMAGE_MAX_SCALE;
    }
    public readonly scaleStep = 0.1;
    public previewAspectRatio: string = '4/3';
    public previewBoxStyle: any = {};
    public panelTitle: string = '';
    private panelWidth: number = 400;
    private panelHeight: number = 300;
    private resizeObserver: ResizeObserver;

    public kpiBackgroundColor: string = '';
    private kpiBackgroundColorTouched: boolean = false;
    private originalKpiBackgroundColor: string = '';
    public kpiTextColor: string = '';
    public prefixImage: string = '';  // base64 data URI (legacy) or media library url
    public mediaPickerOpen: boolean = false;
    /** kpitrend/kpideviation only: corner roundness of the bars. */
    public roundedBars: boolean = true;

    public currentAlert = null;
    public canIRunAlerts: boolean = false;
    public edaChart: any;
    public chartContent: any;
    public display: boolean = false;
    public activeTab: "aspecto" | "grafico" | "alerts" = "aspecto";
    /** Collapsible "Tamaño"/"Estilo visual" cards, forks mode only (useHoverResize) - Edalitics mode always renders them expanded. */
    public isSizeExpanded: boolean = true;
    public isAppearanceExpanded: boolean = true;
    public isKpiTrend: boolean = false;
    public isKpiDeviation: boolean = false;
    public selectedPalette: { name: string; paleta: any } | null = null;
    public allPalettes: any = this.stylesProviderService.ChartsPalettes;
    public title: string = $localize`:@@ChartProps:PROPIEDADES DEL GRAFICO`;
    private colorsLoaded: boolean = false;

    // Chart tab (kpibar/kpiline/kpiarea only) - same fields as chart-dialog.component.ts's
    // bar/line/area family, applied to the compact mini-chart.
    public showGraphTab: boolean = false;
    public isKpiBar: boolean = false;
    public showTrendComparative: boolean = false;
    public showLineStyleControls: boolean = false;
    public showComparative: boolean = false;
    public chartLegend: boolean = true;
    public showGridLines: boolean = true;
    public showXAxis: boolean = true;
    public showXAxisLabels: boolean = true;
    public xAxisLabelCount: number = 0;
    public labelBackgroundColor: string = '';
    public lineWidth: number = 2;
    public lineStyle: 'solid' | 'dashed' | 'dotted' = 'solid';
    public chartLineColor: string = '';
    public chartFillColor: string = '';
    public useGradient: boolean = true;
    public useRoundedBars: boolean = true;
    public chartAnimation: boolean = true;
    public showLabels: boolean = false;
    public showLabelsPercent: boolean = false;
    public labelColorMode: string = 'series';
    public labelCustomColor: string = '#000000';
    public showPointLines: boolean = false;
    public addTrend: boolean = false;
    public addComparative: boolean = false;

    // Getter for template compatibility (keep series to avoid breaking the HTML)
    get series() {
        return this.assignedColors;
    }

    get tabCount(): number {
        return 2 + (this.showGraphTab ? 1 : 0);
    }

    /** Live suffix value, to only show its size control once there's actually a suffix to size. */
    get currentSufix(): string {
        return this.panelChartComponent?.componentRef?.instance?.inject?.sufix || '';
    }

    /** Image + suffix size: plain kpi / kpi+chart, both modes — always adjusted from the dialog. */
    get showImageSufixSizeControls(): boolean {
        return !this.isKpiTrend && !this.isKpiDeviation;
    }

    /** Value size: plain kpi / kpi+chart and kpideviation (both use valueFontScale), Edalitics mode only — forks adjusts it via the hover +/- on the KPI itself instead. */
    get showValueSizeControl(): boolean {
        return !this.useHoverResize && !this.isKpiTrend;
    }

    /** Old single numeric "Tamaño" input: kpitrend only (kpideviation moved to valueFontScale, same as plain kpi), Edalitics mode only. */
    get showLegacySizeControl(): boolean {
        return !this.useHoverResize && this.isKpiTrend;
    }

    /** kpideviation only, both modes: prefix image width-share and suffix size - reuses plain kpi's imageScale/sufixFontScale fields/controls. */
    get showDeviationImageSufixControls(): boolean {
        return this.isKpiDeviation;
    }

    /** kpitrend/kpideviation only, both modes: auxiliary texts and the increment/decrement row. */
    get showAuxDeltaControls(): boolean {
        return this.isKpiTrend || this.isKpiDeviation;
    }

    /** kpideviation only: bar corner roundness toggle - no edaChart/Gráfico tab there (plain CSS
     *  bar, not a D3 chart), unlike kpitrend, which reuses the same useRoundedBars field/control as
     *  kpibar (see the Gráfico tab's "isKpiBar || isKpiTrend" section). */
    get showRoundedBarsControl(): boolean {
        return this.isKpiDeviation;
    }

    /** Alerts: kpitrend and kpideviation both threshold a percentage (vsPercent), not a plain value. */
    get isPercentThreshold(): boolean {
        return this.isKpiTrend || this.isKpiDeviation;
    }

    constructor(
        private userService: UserService,
        private stylesProviderService: StyleProviderService,
        private ChartUtilsService: ChartUtilsService,
        private fileUtils: FileUtiles
    ) {
        this.canIRunAlerts = this.userService.user.name !== "edaanonim";
    }

    ngAfterViewInit(): void {
        setTimeout(() => this.computePreviewBox(), 50);
        this.resizeObserver = new ResizeObserver(() => this.computePreviewBox());
        if (this.previewContainer) {
            this.resizeObserver.observe(this.previewContainer.nativeElement);
        }
    }

    ngOnDestroy(): void {
        this.resizeObserver?.disconnect();
    }

    private computePreviewBox(): void {
        if (!this.previewContainer) return;
        const el = this.previewContainer.nativeElement;
        const padding = 48; // 1.5rem * 2 sides * 16px
        const cw = el.offsetWidth - padding;
        const ch = el.offsetHeight - padding;
        if (cw <= 0 || ch <= 0) return;
        const scale = Math.min(cw / this.panelWidth, ch / this.panelHeight);
        this.previewBoxStyle = {
            width: `${Math.round(this.panelWidth * scale)}px`,
            height: `${Math.round(this.panelHeight * scale)}px`,
        };
    }

    ngAfterViewChecked(): void {
        if (!this.colorsLoaded && this.panelChartComponent?.componentRef?.instance?.inject?.edaChart?.chartType) {
            this.chartContent = this.panelChartComponent.componentRef.instance.inject.edaChart;
            if (this.assignedColors.length === 0) {
                setTimeout(() => {
                    this.loadChartColors();
                    this.colorsLoaded = true;
                }, 0);
            }
        }
    }

    ngOnInit(): void {
        this.panelChartConfig = this.controller.params.panelChart;
        this.edaChart = this.controller.params.panelChart.edaChart;
        this.panelWidth = this.controller.params.panelWidth || 400;
        this.panelHeight = this.controller.params.panelHeight || 300;
        this.panelTitle = this.controller.params.panelTitle || '';
        this.dashboardId = this.controller.params.dashboardId || '';
        this.panelId = this.controller.params.panelID || '';
        this.kpiPanels = this.controller.params.kpiPanels || [];
        this.previewAspectRatio = `${this.panelWidth} / ${this.panelHeight}`;
        const config: any = this.panelChartConfig.config.getConfig();

        this.originalAlerts = [...(config.alertLimits || [])];
        this.alerts = [...this.originalAlerts];
        this.modifiedFontPoints = config.modifiedFontPoints || 0;
        this.imageScale = typeof config.imageScale === 'number' ? config.imageScale : KPI_CONFIG.IMAGE_DEFAULT_SCALE;
        this.valueFontScale = typeof config.valueFontScale === 'number' ? config.valueFontScale : KPI_CONFIG.DEFAULT_FONT_SCALE;
        this.sufixFontScale = typeof config.sufixFontScale === 'number' ? config.sufixFontScale : KPI_CONFIG.DEFAULT_FONT_SCALE;
        this.auxFontScale = typeof config.auxFontScale === 'number' ? config.auxFontScale : KPI_CONFIG.DEFAULT_FONT_SCALE;
        this.deltaFontScale = typeof config.deltaFontScale === 'number' ? config.deltaFontScale : KPI_CONFIG.DEFAULT_FONT_SCALE;
        // '' would show as red in p-colorPicker (its default hue when no valid hex is bound) -
        // fall back to the same defaults the KPI itself actually renders with when unset.
        this.originalKpiBackgroundColor = config.backgroundColor || '';
        this.kpiBackgroundColor = config.backgroundColor || '#ffffff';
        this.kpiTextColor = config.kpiColor || '#000000';
        this.prefixImage = config.prefixImage || '';
        this.roundedBars = config.roundedBars ?? true;
        this.isKpiTrend = this.panelChartConfig.chartType === 'kpitrend';
        this.isKpiDeviation = this.panelChartConfig.chartType === 'kpideviation';
        this.activeTab = 'aspecto';

        this.showGraphTab = ['kpibar', 'kpiline', 'kpiarea', 'kpitrend'].includes(this.edaChart);
        this.isKpiBar = this.edaChart === 'kpibar';
        this.showTrendComparative = this.edaChart === 'kpiline' || this.edaChart === 'kpiarea';
        // showComparative additionally needs a query shape (date field aggregated by // month/week/day)
        this.showComparative = this.showTrendComparative && this.allowComparative(this.panelChartConfig.query);
        // Line styling (width/style/color, point dots): kpiline/kpiarea's own addTrend/addComparative
        // overlay line, or kpitrend's built-in current-vs-comparison line - same controls either way.
        this.showLineStyleControls = this.showTrendComparative || this.isKpiTrend;
        const edaCfg: any = config.edaChart || {};
        this.chartLegend = edaCfg.chartLegend ?? false;
        this.showGridLines = edaCfg.showGridLines ?? false;
        this.showXAxis = edaCfg.showXAxis ?? true;
        this.showXAxisLabels = edaCfg.showXAxisLabels ?? true;
        this.xAxisLabelCount = edaCfg.xAxisLabelCount || 0;
        this.labelBackgroundColor = edaCfg.labelBackgroundColor || '';
        this.lineWidth = edaCfg.lineWidth ?? 2;
        this.lineStyle = edaCfg.lineStyle || 'solid';
        this.chartLineColor = edaCfg.chartLineColor || '';
        this.chartFillColor = edaCfg.chartFillColor || '';
        this.useGradient = edaCfg.useGradient ?? true;
        this.useRoundedBars = edaCfg.useRoundedBars ?? true;
        this.chartAnimation = edaCfg.chartAnimation ?? true;
        this.showLabels = edaCfg.showLabels ?? false;
        this.showLabelsPercent = edaCfg.showLabelsPercent ?? false;
        this.labelColorMode = edaCfg.labelColorMode ?? 'series';
        this.labelCustomColor = edaCfg.labelCustomColor ?? '#000000';
        this.showPointLines = edaCfg.showPointLines ?? false;
        this.addTrend = edaCfg.addTrend ?? false;
        this.addComparative = edaCfg.addComparative ?? false;
    }

    setActiveTab(tab: "aspecto" | "grafico" | "alerts"): void {
        this.activeTab = tab;
    }

    private buildGraphFieldsPatch(): any {
        return {
            chartLegend: this.chartLegend,
            showGridLines: this.showGridLines,
            showXAxis: this.showXAxis,
            showXAxisLabels: this.showXAxisLabels,
            xAxisLabelCount: this.xAxisLabelCount,
            labelBackgroundColor: this.labelBackgroundColor,
            lineWidth: this.lineWidth,
            lineStyle: this.lineStyle,
            chartLineColor: this.chartLineColor,
            chartFillColor: this.chartFillColor,
            useGradient: this.useGradient,
            useRoundedBars: this.useRoundedBars,
            chartAnimation: this.chartAnimation,
            showLabels: this.showLabels,
            showLabelsPercent: this.showLabelsPercent,
            labelColorMode: this.labelColorMode,
            labelCustomColor: this.labelCustomColor,
            showPointLines: this.showPointLines,
            addTrend: this.addTrend,
            addComparative: this.addComparative,
        };
    }

    saveChartConfig() {
        // Save assignedColors in the chart
        if (this.chartContent && this.assignedColors.length > 0) {
            this.applyColorsToChart();
        }

        const kpiInject = this.panelChartComponent.componentRef.instance.inject;
        this.onClose(EdaDialogCloseEvent.UPDATE, {
            alerts: this.alerts,
            sufix: kpiInject.sufix || '',
            edaChart: this.edaChart,
            chartType: this.panelChartConfig.chartType,
            chartSubType: this.panelChartConfig.edaChart,
            assignedColors: [...this.assignedColors],
            modifiedFontPoints: this.modifiedFontPoints,
            imageScale: this.imageScale,
            // Read from the live instance when available: kpideviation changes it via the
            // hover +/- directly on the preview, bypassing this dialog's own tracked property.
            valueFontScale: kpiInject?.valueFontScale ?? this.valueFontScale,
            sufixFontScale: this.sufixFontScale,
            auxFontScale: this.auxFontScale,
            deltaFontScale: this.deltaFontScale,
            backgroundColor: this.kpiBackgroundColorTouched ? this.kpiBackgroundColor : this.originalKpiBackgroundColor,
            kpiColor: this.kpiTextColor,
            prefixImage: this.prefixImage,
            roundedBars: this.roundedBars,
            graphOptions: this.showGraphTab ? this.buildGraphFieldsPatch() : undefined,
        });
    }

    closeChartConfig() {
        this.alerts = [...this.originalAlerts];

        try {
            this.assignedColors = this.originalAssignedColors.map(c => ({ ...c }));
            this.applyColorsToChart();
        } catch (_) {}

        this.onClose(EdaDialogCloseEvent.NONE);
    }

    loadChartColors() {
        if (!this.chartContent) return;

        const existingColors = this.panelChartConfig.config.getConfig()['assignedColors'] || [];
        const liveAssigned = this.chartContent.assignedColors || [];
        const dataset = this.chartContent.chartDataset;

        // Create assignedColors from the dataset, saved config, or whatever's already live.
        // Trend rows default to their source series' color (and, for area, a lighter 25% default
        // opacity) instead of the next palette slot - still fully editable afterwards.
        this.assignedColors = dataset.map((ds, index) => {
            const saved = existingColors.find(c => c.value === ds.label);
            const live = liveAssigned.find(c => c.value === ds.label);
            const isDerived = !!ds.isTrend;
            const sourceColor = isDerived
                ? (existingColors.find(c => c.value === ds.sourceLabel)?.color || liveAssigned.find(c => c.value === ds.sourceLabel)?.color)
                : undefined;
            const entry: any = {
                value: ds.label,
                color: saved?.color || live?.color || sourceColor || this.getDefaultColor(index)
            };
            if (this.edaChart === 'kpiarea') entry.opacity = saved?.opacity ?? live?.opacity ?? (isDerived ? 25 : 100);
            return entry;
        });

        this.originalAssignedColors = this.assignedColors.map(c => ({ ...c }));
    }

    private getDefaultColor(index: number): string {
        const palette = this.stylesProviderService.ActualChartPalette?.['paleta'] || this.stylesProviderService.DEFAULT_PALETTE_COLOR?.['paleta'] || [];
        return palette.length ? palette[index % palette.length] : '#4472c4';
    }

    // eda-bar-d3/eda-line-d3/eda-area-d3 resolve color directly from assignedColors - just keep
    // it live-synced and call the cheap partial update, no more Chart.js-shaped dataset mutation.
    applyColorsToChart() {
        if (!this.chartContent) return;
        if (!this.panelChartComponent?.componentRef?.instance?.inject?.edaChart) return;

        this.chartContent.assignedColors = [...this.assignedColors];
        this.panelChartComponent.componentRef.instance.updateChart();
    }

    stepOpacity(idx: number, delta: number): void {
        const current = this.assignedColors[idx].opacity ?? 100;
        this.assignedColors[idx].opacity = Math.min(100, Math.max(0, current + delta));
        this.handleInputColor(this.assignedColors[idx]);
    }

    /**
     * The "Aspecto" tab's own setters (updatePrefixImage, setValueFontScale, setSufixFontScale,
     * setImageScale, setAuxFontScale/setDeltaFontScale, modifyKpiSize, updateKpiBackground/TextColor)
     * all mutate the LIVE rendered instance's `inject` directly - never panelChartConfig.config -
     * so the dialog's live preview updates instantly without a full re-render. refreshGraphPreview()
     * below, triggered by any "Gráfico" tab toggle, does the opposite: it rebuilds panelChartConfig
     * from scratch and forces panel-chart to recreate the component straight from
     * panelChartConfig.config - which still only has whatever was last written there (the config
     * as loaded when the dialog opened, or the last graph-tab patch), so any Aspecto-tab edit made
     * in between would otherwise vanish the instant a Gráfico toggle is touched. Writing the live
     * instance's current values back into config first, right before that rebuild, is what keeps
     * both tabs' edits coexisting instead of one clobbering the other.
     */
    private syncAspectoFieldsIntoConfig(): void {
        const instance = this.panelChartComponent?.componentRef?.instance;
        const cfg = this.panelChartConfig.config.getConfig();
        if (!instance?.inject || !cfg) return;
        const inject = instance.inject;
        cfg.backgroundColor = inject.backgroundColor ?? cfg.backgroundColor;
        cfg.kpiColor = inject.kpiColor ?? cfg.kpiColor;
        cfg.prefixImage = inject.prefixImage ?? cfg.prefixImage;
        cfg.sufix = inject.sufix ?? cfg.sufix;
        cfg.modifiedFontPoints = inject.modifiedFontPoints ?? cfg.modifiedFontPoints;
        cfg.valueFontScale = inject.valueFontScale ?? cfg.valueFontScale;
        cfg.sufixFontScale = inject.sufixFontScale ?? cfg.sufixFontScale;
        cfg.imageScale = inject.imageScale ?? cfg.imageScale;
        cfg.auxFontScale = inject.auxFontScale ?? cfg.auxFontScale;
        cfg.deltaFontScale = inject.deltaFontScale ?? cfg.deltaFontScale;
        cfg.alertLimits = inject.alertLimits ?? cfg.alertLimits;
    }

    private syncGraphFields(): void {
        const cfg = this.panelChartConfig.config.getConfig();
        cfg.edaChart = { ...(cfg.edaChart || {}), ...this.buildGraphFieldsPatch() };
    }

    // Toggles like Tendencia/Comparativa add or remove a dataset (and its label) on the fly - keeps
    // assignedColors' row list matching the chart's current labels immediately, without waiting
    // for a dialog close/reopen. Existing rows (and their colors/opacity) are preserved untouched.
    private syncAssignedColorsWithChart(): void {
        if (!this.chartContent) return;
        const dataset = this.chartContent.chartDataset || [];
        const existingByLabel = new Map(this.assignedColors.map(c => [c.value, c]));
        this.assignedColors = dataset.map((ds: any, index: number) => {
            const existing = existingByLabel.get(ds.label);
            if (existing) return existing;
            const isDerived = !!ds.isTrend;
            const sourceColor = isDerived ? existingByLabel.get(ds.sourceLabel)?.color : undefined;
            const entry: any = { value: ds.label, color: sourceColor || this.getDefaultColor(index) };
            if (this.edaChart === 'kpiarea') entry.opacity = isDerived ? 25 : 100;
            return entry;
        });
        this.applyColorsToChart();
    }

    private refreshGraphPreview(): void {
        this.syncAspectoFieldsIntoConfig();
        this.syncGraphFields();
        this.panelChartConfig = new PanelChart(this.panelChartConfig);
        setTimeout(() => {
            this.chartContent = this.panelChartComponent?.componentRef?.instance?.inject?.edaChart;
            this.syncAssignedColorsWithChart();
        });
    }

    setChartLegend(): void { this.refreshGraphPreview(); }
    setShowGridLines(): void { this.refreshGraphPreview(); }
    setShowXAxis(): void { this.refreshGraphPreview(); }
    setShowXAxisLabels(): void { this.refreshGraphPreview(); }
    setXAxisLabelCount(): void { this.refreshGraphPreview(); }
    setLabelBackgroundColor(): void { this.refreshGraphPreview(); }
    setLineWidth(): void { this.refreshGraphPreview(); }
    setLineStyle(style: 'solid' | 'dashed' | 'dotted'): void { this.lineStyle = style; this.refreshGraphPreview(); }
    setChartLineColor(): void { this.refreshGraphPreview(); }
    setChartFillColor(): void { this.refreshGraphPreview(); }
    setUseGradient(): void { this.refreshGraphPreview(); }
    setChartAnimation(): void { this.refreshGraphPreview(); }
    setUseRoundedBars(): void { this.refreshGraphPreview(); }
    setShowLabels(): void { this.refreshGraphPreview(); }
    setShowLabelsPercent(): void { this.refreshGraphPreview(); }
    setLabelColor(): void { this.refreshGraphPreview(); }
    setShowPointLines(): void { this.refreshGraphPreview(); }
    setAddTrend(): void { this.refreshGraphPreview(); }
    setAddComparative(): void { this.refreshGraphPreview(); }

    // comparativa only makes sense with a date field aggregated by month/week/day, exactly 2 query columns
    private allowComparative(query: any[]): boolean {
        if (!query) return false;
        const dateFields = query.filter(field => field.column_type === 'date');
        const haveDate = dateFields.length > 0;
        const monthformat = haveDate && ['month', 'week', 'day'].includes(dateFields[0].format);
        const onlyTwoCols = query.length === 2;
        const aggregation = query.filter(col => col.column_type === 'numeric')
            .map(col => col.aggregation_type.filter(agg => agg.selected === true && agg.value !== 'none').map(agg => agg.selected))
            .reduce((a, b) => a || b, false)[0];
        return haveDate && onlyTwoCols && monthformat && aggregation;
    }

    labelColorButtonClass(mode: string): Record<string, boolean> {
        return { 'bg-[var(--corporate-primary)] text-white': this.labelColorMode === mode };
    }

    lineStyleButtonClass(style: 'solid' | 'dashed' | 'dotted'): Record<string, boolean> {
        return { 'bg-[var(--corporate-primary)] text-white': this.lineStyle === style };
    }

    onClose(event: EdaDialogCloseEvent, response?: any): void {
        return this.controller.close(event, response);
    }

    addAlert() {
        this.alerts.push({
            value: this.value ? this.value : 0,
            operand: this.operand,
            color: this.color,
            mailing: {
                units: null, quantity: null, hours: null, minutes: null,
                weekday: 1, monthlyMode: 'dom', monthlyDay: 1, monthlyOrdinal: 'first', monthlyWeekday: 1,
                users: [], otherRecipients: '', mailSubject: null, mailMessage: null, aiAnalysis: false, enabled: false
            }
        });
    }

    deleteAlert(item) {
        this.alerts = this.alerts.filter(alert =>
            alert.operand !== item.operand || alert.value !== item.value || alert.color !== item.color
        );
    }

    handleInputColor(item) {
        // Update the color in assignedColors
        const colorConfig = this.assignedColors.find(c => c.value === item.value);
        if (colorConfig) {
            colorConfig.color = item.color;
        }

        // Apply to the chart
        this.applyColorsToChart();
    }

    setColor(hex: string) {
        this.color = hex;
    }

    openConfigDialog(alert) {
        this.currentAlert = alert;
        this.mailConfigOpen = true;
    }

    onMailConfigApply(mailingConfig: any) {
        if (this.currentAlert) {
            this.currentAlert.mailing = mailingConfig;
        }
        this.mailConfigOpen = false;
        this.currentAlert = null;
    }

    closeMailingConfig() {
        this.currentAlert = null;
        this.mailConfigOpen = false;
    }

    onPaletteSelected() {
        if (!this.selectedPalette || !this.selectedPalette.paleta || !this.chartContent) return;

        const dataset = this.chartContent.chartDataset;
        const paletteColors = this.selectedPalette.paleta;
        let numColors = dataset.length;

        if (dataset.length > 0 && Array.isArray(dataset[0].backgroundColor)) {
            numColors = dataset[0].backgroundColor.length;
        }

        const interpolatedColors = this.ChartUtilsService.generateRGBColorGradientScaleD3(numColors, paletteColors);

        // Update assignedColors with the new colors
        this.assignedColors = dataset.map((d, i) => ({
            value: d.label,
            color: interpolatedColors[i % interpolatedColors.length].color
        }));

        // Apply colors
        this.applyColorsToChart();
    }

    updateKpiBackground() {
        this.kpiBackgroundColorTouched = true;
        const instance = this.panelChartComponent?.componentRef?.instance;
        if (instance) {
            instance.inject.backgroundColor = this.kpiBackgroundColor;
            this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
        }
    }

    updateKpiTextColor() {
        const instance = this.panelChartComponent?.componentRef?.instance;
        if (instance) {
            instance.inject.kpiColor = this.kpiTextColor;
            if (this.isKpiDeviation) {
                instance.updateChart?.();
            } else {
                instance.color = this.kpiTextColor || instance.defaultColor;
                this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
            }
        }
    }

    private resolveImageSrc(value: string): string {
        if (!value) return value;
        if (value.startsWith('data:') || /^https?:\/\//.test(value)) return value;
        return this.fileUtils.connection(value);
    }

    openPrefixImageInNewTab(): void {
        const win = window.open('', '_blank');
        win.document.write(`<html><body style="margin:0;background:#111;display:flex;align-items:center;justify-content:center;min-height:100vh"><img src="${this.resolveImageSrc(this.prefixImage)}" style="max-width:100%;max-height:100vh"></body></html>`);
        win.document.close();
    }

    openMediaPicker(): void {
        this.mediaPickerOpen = true;
    }

    onMediaSelected(url: string): void {
        this.prefixImage = url;
        this.mediaPickerOpen = false;
        this.updatePrefixImage();
    }

    updatePrefixImage() {
        const instance = this.panelChartComponent?.componentRef?.instance;
        if (instance) {
            instance.inject.prefixImage = this.prefixImage;
            if (this.isKpiDeviation) {
                instance.updateChart?.();
            } else {
                this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
            }
        }
    }

    /** Legacy single numeric "Tamaño" input - kpitrend/kpideviation only, unrelated to KPI_CONFIG's scale limits. */
    modifyKpiSize(newValue?: number) {
        const min = -90;
        const max = 300;
        if (newValue !== undefined) {
            this.modifiedFontPoints = Math.min(max, Math.max(min, newValue || 0));
        } else {
            this.modifiedFontPoints = Math.min(max, Math.max(min, this.modifiedFontPoints));
        }
        const instance = this.panelChartComponent.componentRef.instance;
        instance.inject.modifiedFontPoints = this.modifiedFontPoints;
        this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
    }

    setValueFontScale(newValue?: number): void {
        this.valueFontScale = +Math.min(this.fontScaleMax, Math.max(this.fontScaleMin, (newValue ?? this.valueFontScale) || KPI_CONFIG.DEFAULT_FONT_SCALE)).toFixed(2);
        const instance = this.panelChartComponent.componentRef.instance;
        instance.inject.valueFontScale = this.valueFontScale;
        if (this.isKpiDeviation) {
            instance.updateChart?.();
        } else {
            this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
        }
    }

    setSufixFontScale(newValue?: number): void {
        this.sufixFontScale = +Math.min(this.fontScaleMax, Math.max(this.fontScaleMin, (newValue ?? this.sufixFontScale) || KPI_CONFIG.DEFAULT_FONT_SCALE)).toFixed(2);
        const instance = this.panelChartComponent.componentRef.instance;
        instance.inject.sufixFontScale = this.sufixFontScale;
        this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
    }

    setImageScale(newValue?: number): void {
        this.imageScale = +Math.min(this.imageScaleMax, Math.max(this.imageScaleMin, (newValue ?? this.imageScale) || KPI_CONFIG.IMAGE_DEFAULT_SCALE)).toFixed(2);
        const instance = this.panelChartComponent.componentRef.instance;
        instance.inject.imageScale = this.imageScale;
        if (this.isKpiDeviation) {
            instance.updateChart?.();
        } else {
            this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
        }
    }

    /** kpitrend only: live-updates the bar dataset's corner roundness in the preview. */
    /** kpideviation only (see showRoundedBarsControl) - no Chart.js dataset here, the deviation bar
     *  is plain CSS, driven straight off inject. kpitrend uses the Gráfico tab's useRoundedBars/
     *  setUseRoundedBars() instead, same as kpibar. */
    applyRoundedBars(): void {
        const instance = this.panelChartComponent?.componentRef?.instance;
        if (instance?.inject) {
            instance.inject.roundedBars = this.roundedBars;
            instance.updateChart?.();
        }
    }

    /** kpitrend/kpideviation only: auxiliary texts/delta row size controls - same percentage-scale
     *  mechanism (10% steps, KPI_CONFIG-bounded) as plain kpi's Edalitics image/value/suffix scales. */
    setAuxFontScale(newValue?: number): void {
        this.auxFontScale = +Math.min(this.fontScaleMax, Math.max(this.fontScaleMin, (newValue ?? this.auxFontScale) || KPI_CONFIG.DEFAULT_FONT_SCALE)).toFixed(2);
        this._applyAuxDeltaToInstance();
    }

    setDeltaFontScale(newValue?: number): void {
        this.deltaFontScale = +Math.min(this.fontScaleMax, Math.max(this.fontScaleMin, (newValue ?? this.deltaFontScale) || KPI_CONFIG.DEFAULT_FONT_SCALE)).toFixed(2);
        this._applyAuxDeltaToInstance();
    }

    private _applyAuxDeltaToInstance(): void {
        const instance = this.panelChartComponent?.componentRef?.instance;
        if (!instance?.inject) return;
        instance.inject.auxFontScale = this.auxFontScale;
        instance.inject.deltaFontScale = this.deltaFontScale;
        if (this.isKpiDeviation) {
            instance.updateChart?.();
        } else {
            this.panelChartComponent.componentRef.changeDetectorRef.detectChanges();
        }
    }

    /** Collapse/expand toggle for the "Tamaño"/"Estilo visual" cards - forks mode (useHoverResize) only. */
    toggleSection(section: 'size' | 'appearance'): void {
        if (!this.useHoverResize) return;
        if (section === 'size') this.isSizeExpanded = !this.isSizeExpanded;
        else this.isAppearanceExpanded = !this.isAppearanceExpanded;
    }

    /** Resets suffix/image scale to default (value scale isn't shown in forks mode - see showValueSizeControl). */
    resetSizeSection(): void {
        this.setSufixFontScale(KPI_CONFIG.DEFAULT_FONT_SCALE);
        this.setImageScale(KPI_CONFIG.IMAGE_DEFAULT_SCALE);
        if (this.isKpiTrend || this.isKpiDeviation) {
            this.setAuxFontScale(KPI_CONFIG.DEFAULT_FONT_SCALE);
            this.setDeltaFontScale(KPI_CONFIG.DEFAULT_FONT_SCALE);
        }
    }

    resetAppearanceSection(): void {
        this.kpiBackgroundColor = '#ffffff';
        this.updateKpiBackground();
        this.kpiTextColor = '#000000';
        this.updateKpiTextColor();
        this.prefixImage = '';
        this.updatePrefixImage();
        if (this.isKpiDeviation) {
            this.roundedBars = true;
            this.applyRoundedBars();
        }
    }
}
