import { KnobConfig } from './../panel-charts/chart-configuration-models/knob-config';
import { TreeMapConfig } from './../panel-charts/chart-configuration-models/treeMap-config';
import { EdaBlankPanelComponent } from '../eda-blank-panel.component';
import { ChartConfig } from '../panel-charts/chart-configuration-models/chart-config';
import { KpiConfig } from '../panel-charts/chart-configuration-models/kpi-config';
import { DynamicTextConfig } from '../panel-charts/chart-configuration-models/dynamicText-config';
import { MapConfig } from '../panel-charts/chart-configuration-models/map-config';
import { SankeyConfig } from '../panel-charts/chart-configuration-models/sankey-config';
import { FunnelConfig } from '../panel-charts/chart-configuration-models/funnel.config';

import { TableConfig } from '../panel-charts/chart-configuration-models/table-config';
import { ScatterConfig } from '../panel-charts/chart-configuration-models/scatter-config';
import { SunburstConfig } from '../panel-charts/chart-configuration-models/sunburst-config';
import { BubblechartConfig } from '../panel-charts/chart-configuration-models/bubblechart.config';
import { TreeTableConfig } from '../panel-charts/chart-configuration-models/treeTable-config';
import { RaceBarConfig } from '../panel-charts/chart-configuration-models/race-bar-config';

// Custom per-chart config fields that live outside the small set of "core" ones (chartType,
// query, colors...). Every place that saves, reloads, or applies this config (setConfig() here,
// changeChartType() and onCloseChartProperties() in eda-blank-panel.component.ts) needs to know
// this exact list - keeping it in one place is what stops a newly added field (like the
// innerRadiusPercent/useGradient/coloredBarsConfig ones before it) from silently being dropped
// in one of the other spots. Applied uniformly regardless of chart type - a field irrelevant to
// the current type (e.g. innerRadiusPercent on a bar chart) is simply ignored by that chart's
// renderer, never causes an actual bug.
export interface CustomChartConfigField {
  name: string;
  default: any;
  // Only a few fields fall back to `default` when the field key itself is missing from an
  // otherwise-present config object; the rest stay `undefined` in that case. This mirrors the
  // pre-existing (inconsistent) behavior exactly - not something to silently "fix" as a side
  // effect of unifying these three call sites.
  fallbackIfMissing?: boolean;
}

export const CUSTOM_CHART_CONFIG_FIELDS: CustomChartConfigField[] = [
  { name: 'addTrend', default: false },
  { name: 'addComparative', default: false },
  { name: 'showLabels', default: false },
  { name: 'showLabelsPercent', default: false },
  { name: 'labelColorMode', default: 'series', fallbackIfMissing: true },
  { name: 'labelCustomColor', default: '#000000' },
  { name: 'showPointLines', default: false },
  { name: 'highlightMainSeries', default: false },
  { name: 'mainSeries', default: null },
  { name: 'secondAxis', default: false },
  { name: 'showPredictionLines', default: false },
  { name: 'numberOfColumns', default: null },
  { name: 'assignedColors', default: [] },
  { name: 'chartLegend', default: true, fallbackIfMissing: true },
  { name: 'sortLegendAlphabetically', default: false, fallbackIfMissing: true },
  { name: 'coloredBarsConfig', default: null },
  { name: 'showUniqueColors', default: null },
  { name: 'uniqueBarColors', default: null },
  { name: 'showGridLines', default: true, fallbackIfMissing: true },
  { name: 'innerRadiusPercent', default: null },
  { name: 'useGradient', default: true, fallbackIfMissing: true },
  { name: 'useRoundedBars', default: true, fallbackIfMissing: true },
  { name: 'chartAnimation', default: true, fallbackIfMissing: true },
  { name: 'useIcons', default: false },
  { name: 'assignedIcons', default: [] },
  { name: 'categoryLabelMaxChars', default: 0 },
  { name: 'categoryLabelCharsEnabled', default: false },
];

export function readCustomFields(cfg: any, fields: CustomChartConfigField[]): any {
  const result: any = {};
  fields.forEach(field => {
    result[field.name] = cfg
      ? (field.fallbackIfMissing ? cfg[field.name] ?? field.default : cfg[field.name])
      : field.default;
  });
  return result;
}

export const ChartsConfigUtils = {

  setConfig: (ebp: EdaBlankPanelComponent) => {
    let tableRows: number;
    let config: any = null;

    if (!ebp.panelChart) {
      // The chart component (ViewChild) hasn't been resolved yet - this races against
      // Angular's own change detection right after a panel is created/duplicated and
      // savePanel()/runQuery() fires before the view has caught up. There's no live
      // user edit to read from a component that doesn't exist yet, so fall back to the
      // config this panel was just rendered with (panelChartConfig.config, the same
      // object ebp.panelChart.props would alias once resolved) instead of discarding it.
      return new ChartConfig(ebp.panelChartConfig?.config?.getConfig() ?? config);
    }

    // The chart is being shown as a plain table (too many data): the rendered component is not the
    // configured chart, so keep the saved config instead of reading it from that component.
    if (ebp.panelChart.TOO_MANY_DATA) {
      return new ChartConfig(ebp.panelChart.props.config?.getConfig() ?? null);
    }


    if (ebp.panelChart.componentRef && ['table', 'crosstable'].includes(ebp.panelChart.props.chartType)) {
      tableRows = ebp.panelChart.componentRef.instance.inject.rows || 10;
      config = {
        chartType: ebp.panelChart.props.chartType,
        withColTotals: ebp.panelChart.componentRef.instance.inject.withColTotals,
        withColSubTotals: ebp.panelChart.componentRef.instance.inject.withColSubTotals,
        withRowTotals: ebp.panelChart.componentRef.instance.inject.withRowTotals,
        withTrend: ebp.panelChart.componentRef.instance.inject.withTrend,
        resultAsPecentage: ebp.panelChart.componentRef.instance.inject.resultAsPecentage,
        onlyPercentages: ebp.panelChart.componentRef.instance.inject.onlyPercentages,
        visibleRows: tableRows,
        sortedSerie: ebp.panelChart.componentRef.instance.inject.sortedSerie,
        sortedColumn: ebp.panelChart.componentRef.instance.inject.sortedColumn,
        styles: ebp.panelChart.componentRef.instance.inject.styles,
        noRepetitions: ebp.panelChart.componentRef.instance.inject.noRepetitions,
        hidePaginator: ebp.panelChart.componentRef.instance.inject.hidePaginator || false,
        negativeNumbers: ebp.panelChart.componentRef.instance.inject.negativeNumbers,
        ordering: ebp.panelChart.componentRef.instance.inject.ordering,
        headerColor: ebp.panelChart.componentRef.instance.inject.headerColor || '',
        bandingColor: ebp.panelChart.componentRef.instance.inject.bandingColor || '',
        colorEnabled: ebp.panelChart.componentRef.instance.inject.colorEnabled !== false,
        // Not mirrored onto inject, read from the current config instead (like assignedColors below).
        groupBySubtotalColumns: ebp.panelChart.props.config?.getConfig()?.['groupBySubtotalColumns'] || [],
        columnWidths: ebp.panelChart.componentRef.instance.inject.columnWidths,
      }

    } else if (ebp.panelChart.componentRef && ebp.panelChart.props.chartType === 'kpideviation') {
      const inst = ebp.panelChart.componentRef?.instance;
      config = {
        backgroundColor: inst?.inject?.backgroundColor || '',
        kpiColor: inst?.inject?.kpiColor || '',
        positiveColor: inst?.inject?.positiveColor || '',
        negativeColor: inst?.inject?.negativeColor || '',
        prefixImage: inst?.inject?.prefixImage || '',
        sufix: inst?.inject?.sufix || '',
        valueFontScale: inst?.inject?.valueFontScale,
        alertLimits: inst?.inject?.alertLimits || [],
        roundedBars: inst?.inject?.roundedBars ?? true,
        imageScale: inst?.inject?.imageScale,
        sufixFontScale: inst?.inject?.sufixFontScale,
        auxFontScale: inst?.inject?.auxFontScale,
        deltaFontScale: inst?.inject?.deltaFontScale,
      };
    } else if (ebp.panelChart.componentRef && ebp.panelChart.props.chartType.includes('kpi')) {
      const kpiChart = ebp.panelChart.componentRef.instance.inject?.edaChart;

      config = {
        sufix: ebp.panelChart.componentRef.instance.inject.sufix,
        alertLimits: ebp.panelChart.componentRef.instance.inject.alertLimits,
        assignedColors: ebp.panelChart.props.config?.getConfig()?.['assignedColors'] || null,
        modifiedFontPoints: ebp.panelChart.componentRef.instance.inject.modifiedFontPoints || 0,
        backgroundColor: ebp.panelChart.componentRef.instance.inject.backgroundColor || '',
        kpiColor: ebp.panelChart.componentRef.instance.inject.kpiColor || '',
        prefixImage: ebp.panelChart.componentRef.instance.inject.prefixImage || '',
        imageScale: ebp.panelChart.componentRef.instance.inject.imageScale || '',
        valueFontScale: ebp.panelChart.componentRef.instance.inject.valueFontScale || '',
        sufixFontScale: ebp.panelChart.componentRef.instance.inject.sufixFontScale || '',
        edaChart: {}
      }

      if (kpiChart?.hasOwnProperty('edaChart')) {
        Object.assign(config.edaChart, readCustomFields(kpiChart, CUSTOM_CHART_CONFIG_FIELDS));
        config.edaChart.colors = kpiChart.chartColors;
        config.edaChart.chartType = ebp.panelChart.props.chartType;
        config.edaChart.assignedColors = ebp.panelChart.props.config?.getConfig()?.['assignedColors'] || null;  // ambién en edaChart
      }
    } else if (ebp.panelChart.componentRef && ebp.panelChart.props.chartType === 'dynamicText') {
      const dtInstance = ebp.panelChart.componentRef.instance;
      config = {
        color: dtInstance ? dtInstance.inject.color : ebp.panelChart.props.config.getConfig()['color'],
        modifiedFontPoints: dtInstance ? (dtInstance.inject.modifiedFontPoints || 0) : (ebp.panelChart.props.config.getConfig()['modifiedFontPoints'] || 0)
      }
    } else if (ebp.panelChart.props.chartType === 'geoJsonMap') {
      config = {
        zoom: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.zoom : null,
        coordinates: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.coordinates : null,
        logarithmicScale: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.logarithmicScale : null,
        baseLayer: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.baseLayer : null,
        legendPosition: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.legendPosition : null,
        assignedColors: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.assignedColors : null,
        draggable: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.draggable : null,
      }
    } else if (ebp.panelChart.props.chartType === 'treetable') {
      config = {
        chartType: ebp.panelChart.props.chartType,
        editedTreeTable: ebp.panelChart.props.config && ebp.panelChart.props.config.getConfig() ? ebp.panelChart.props.config.getConfig()['editedTreeTable'] : false,
        hierarchyLabels: ebp.panelChart.props.config && ebp.panelChart.props.config.getConfig() ? ebp.panelChart.props.config.getConfig()['hierarchyLabels'] : [],
        leafLabels: ebp.panelChart.props.config && ebp.panelChart.props.config.getConfig() ? ebp.panelChart.props.config.getConfig()['leafLabels'] : [],
        showOriginField: ebp.panelChart.props.config?.getConfig()?.['showOriginField'] ?? false,
        showColumnFilters: ebp.panelChart.props.config?.getConfig()?.['showColumnFilters'] ?? true,
        showChildCount: ebp.panelChart.props.config?.getConfig()?.['showChildCount'] ?? false,
        sortOrder: ebp.panelChart.props.config?.getConfig()?.['sortOrder'] ?? 'none',
        sortColumn: ebp.panelChart.props.config?.getConfig()?.['sortColumn'] ?? '',
        columnWidths: ebp.panelChart.props.config?.getConfig()?.['columnWidths'],
      }

    } else if (ebp.panelChart.props.chartType === 'coordinatesMap') {
      config = {
          zoom: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.zoom : null,
          coordinates: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.coordinates : null,
          logarithmicScale: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.logarithmicScale : null,
          assignedColors: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.assignedColors : null,
          draggable: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject.draggable : null,
      }
    } else if (ebp.panelChart.props.chartType === 'kpitrend') {
      const inst = ebp.panelChart.componentRef?.instance;
      const kpiChart = inst?.inject?.edaChart;
      config = {
        sufix: inst?.inject?.sufix || '',
        backgroundColor: inst?.inject?.backgroundColor || '',
        kpiColor: inst?.inject?.kpiColor || '',
        assignedColors: ebp.panelChart.props.config?.getConfig()?.['assignedColors'] || [],
        modifiedFontPoints: inst?.inject?.modifiedFontPoints || 0,
        prefixImage: inst?.inject?.prefixImage || '',
        alertLimits: inst?.inject?.alertLimits || [],
        auxFontScale: inst?.inject?.auxFontScale,
        deltaFontScale: inst?.inject?.deltaFontScale,
        edaChart: {},
      };
      if (kpiChart) {
        Object.assign(config.edaChart, readCustomFields(kpiChart, CUSTOM_CHART_CONFIG_FIELDS));
        config.edaChart.chartType = 'kpitrend';
        config.edaChart.assignedColors = ebp.panelChart.props.config?.getConfig()?.['assignedColors'] || null;
      }
    } else if (["parallelSets", "treeMap", "scatterPlot", "funnel", "bubblechart", "sunburst", "raceBar"].includes(ebp.panelChart.props.chartType)) {
      const inst = ebp.panelChart.componentRef?.instance;
      const savedConfig = ebp.panelChart.props.config?.getConfig();
      config = {
        assignedColors: inst ? inst.assignedColors : [],
        // Icons (raceBar + bubblechart): same "saved config is authoritative, inst.inject is only a
        // fallback" reasoning as the raceBar-only fields below - dropped on every requery/savePanel
        // otherwise. Harmless keys for the other types here, which never set them.
        assignedIcons: savedConfig?.['assignedIcons'] ?? inst?.inject?.assignedIcons ?? [],
        useIcons: savedConfig?.['useIcons'] ?? inst?.inject?.useIcons ?? false,
        useGradient: inst ? inst.inject?.useGradient ?? true : true,
        chartLegend: inst ? inst.chartLegend ?? true : true,
        sortLegendAlphabetically: savedConfig?.['sortLegendAlphabetically'] ?? inst?.inject?.sortLegendAlphabetically ?? false,
        // Without this, every requery (initEdaQuery/initSqlQuery call setConfig() on every
        // filter change/refresh/reload) silently dropped chartAnimation back to its default,
        // undoing both the per-panel dialog checkbox and the dashboard-wide animations toggle.
        chartAnimation: inst ? inst.inject?.chartAnimation ?? true : (savedConfig?.['chartAnimation'] ?? true),
      }
      if (ebp.panelChart.props.chartType === 'raceBar') {
        // Same trap as chartAnimation above: inst.inject only reflects whatever renderRaceBar() last
        // ran with, which is populated asynchronously (requestAnimationFrame in ngOnChanges) - reading
        // it here on every requery/savePanel can race ahead of a dialog save and silently reset these
        // back to their defaults. The already-saved config is authoritative; inst.inject is only a
        // fallback for when there's no saved value yet (component freshly mounted, nothing saved).
        config.topNCount = savedConfig?.['topNCount'] ?? inst?.inject?.topNCount ?? null;
        config.showTimeline = savedConfig?.['showTimeline'] ?? inst?.inject?.showTimeline ?? false;
        config.transitionMs = savedConfig?.['transitionMs'] ?? inst?.inject?.transitionMs ?? null;
      }
    } else if (ebp.panelChart.props.chartType === 'knob') {

      config = {
        assignedColors: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.assignedColors : ebp.panelChart.props.config.getConfig()['assignedColors'],
        limits: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.limits : ebp.panelChart.props.config.getConfig()['limits'],
        semaphoreColor: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject?.semaphoreColor : ebp.panelChart.props.config.getConfig()['semaphoreColor'],
        chartAnimation: ebp.panelChart.componentRef ? ebp.panelChart.componentRef.instance.inject?.chartAnimation ?? true : ebp.panelChart.props.config.getConfig()['chartAnimation'] ?? true
      };
    } else {
      // Bar/line/area/radar/doughnut/polarArea family - a mix of D3 (doughnut, polarArea, the
      // whole bar family) and still-Chart.js (line/area/radar/barline) renderers, all sharing
      // the same set of generic visual/behavioral config fields.
      config = {
        chartType: ebp.panelChart.props.chartType,
        ...readCustomFields(ebp.panelChart.props.config?.getConfig(), CUSTOM_CHART_CONFIG_FIELDS),
      };
    }

    return new ChartConfig(config);
  },

    /**
    * Returns a configuration object for this type
    * @param type chart type
    */
    setVoidChartConfig: (type: string) => {
        if (['table', 'crosstable'].includes(type)) {
          return new TableConfig(false, false, 10, false, false, false, false, null, null, null, false, false ,  []);
        }else if (['bar', 'line', 'area', 'pie', 'doughnut', 'polarArea', 'barline', 'horizontalBar', 'pyramid', 'histogram', 'radar'].includes(type)) {
            return { chartType: type, ...readCustomFields(null, CUSTOM_CHART_CONFIG_FIELDS) };
        } else if (type === 'parallelSets') {
            return new SankeyConfig([]);
        } else if (type === 'treeMap') {
            return new TreeMapConfig([]);
        } else if(type === 'treetable') {
          return new TreeTableConfig(false, [], []);
        } else if (type === 'scatterPlot') {
            return new ScatterConfig([]);
        } else if (type === 'funnel') {
            return new FunnelConfig([]);
        } else if (type === 'bubblechart') {
            return new BubblechartConfig([]);
        } else if (type === 'knob') {
            return new KnobConfig(null, null);
        } else if (type === 'sunburst') {
            return new SunburstConfig([]);
        } else if (type === 'raceBar') {
            return new RaceBarConfig([]);
        } else if (type === 'kpi') {
            return new KpiConfig();
        } else if (['kpibar', 'kpiline', 'kpiarea'].includes(type)) {
            // Unlike a full-size chart, the KPI mini-chart starts compact (no legend/gridlines) -
            return new KpiConfig({
                edaChart: { chartType: type, ...readCustomFields(null, CUSTOM_CHART_CONFIG_FIELDS), chartLegend: false, showGridLines: false }
            });
        } else if (type === 'dynamicText') {
            return new DynamicTextConfig(null);
        } else if (type === 'kpitrend') {
            // Same "mini chart starts compact" default as kpibar/kpiline/kpiarea above - the
            // Gráfico tab exposes the exact same options to turn legend/gridlines/axes back on.
            // lineStyle defaults to 'dashed' here (not 'solid' like kpiline/kpiarea) so the dialog's
            // own reading of it (kpi-dialog.component.ts's ngOnInit) agrees with the comparison
            // line's actual default look from the very first save, instead of only matching once
            // the user happens to touch the style buttons.
            return new KpiConfig({
                edaChart: { chartType: 'kpitrend', ...readCustomFields(null, CUSTOM_CHART_CONFIG_FIELDS), chartLegend: false, showGridLines: false, lineStyle: 'dashed' }
            });
        } else if (type === 'kpideviation') {
            return new KpiConfig();
        }
    },

  recoverConfig: (type: string, config: TableConfig | KpiConfig | DynamicTextConfig | any | MapConfig | SankeyConfig | TreeMapConfig | TreeTableConfig | KnobConfig | FunnelConfig | BubblechartConfig | SunburstConfig) => {

    return new ChartConfig(config ?? undefined);

  }




}