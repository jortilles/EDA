import { LinkedDashboardProps } from "../eda-panels/eda-blank-panel/link-dashboards/link-dashboard-props";

export class EdaBarlineD3 {
  id: string;
  size: { x: number, y: number; };
  chartType: string;
  edaChart: string;
  chartLabels: string[];
  categoryFieldName?: string;
  chartDataset: any[];
  chartColors: any[];
  assignedColors: any[];
  chartLegend: boolean;
  sortLegendAlphabetically?: boolean;
  showLabels: boolean;
  showLabelsPercent: boolean;
  /** Data label text color: 'black' | 'white' | 'custom' (uses labelCustomColor). Defaults to black. */
  labelColorMode?: string;
  labelCustomColor?: string;
  labelBackgroundColor?: string;
  showGridLines: boolean;
  /** X axis line, independent of showGridLines - compact mode only draws it when explicitly true. */
  showXAxis?: boolean;
  /** X axis tick labels, independent of showGridLines - compact mode only draws them when explicitly true. */
  showXAxisLabels?: boolean;
  /** How many X axis labels to show in compact mode, evenly spaced. 0/unset = D3's own tick count. */
  xAxisLabelCount?: number;
  /** Comparison line's own width (px). */
  lineWidth?: number;
  /** Comparison line's dash style - defaults to 'dashed' (not 'solid'), see panel-chart.component.ts. */
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  /** Comparison line's color override, independent of its assignedColors entry. Empty = no override. */
  chartLineColor?: string;
  useGradient: boolean;
  useRoundedBars: boolean;
  /** Persistent line-vertex dots (not just on hover) - same convention as eda-line-d3. */
  showPointLines?: boolean;
  /** When true, the line series get their own value scale/axis on the right, independent of the
   * bars' scale on the left - lets a line measure on a very different magnitude from the bars
   * (e.g. a percentage line over a revenue-count bar) read at its own natural scale instead of
   * being flattened by sharing the bars' domain. Off by default (single shared axis). */
  secondAxis?: boolean;
  linkedDashboard: LinkedDashboardProps;
  /** KPI mini-chart mode (kpitrend): no axes, no grid, no legend, shorter entrance. */
  compact?: boolean;
  /** Sequential left-to-right entrance animation on first render. On by default. */
  chartAnimation?: boolean;
  /** Manual category-label character limit, in effect only while categoryLabelCharsEnabled is
   * true: 0 shows no text at all, N>0 keeps N real characters plus an ellipsis on top of them. */
  categoryLabelMaxChars?: number;
  /** Switch for categoryLabelMaxChars. Off (default): fixed legacy 8-char limit. */
  categoryLabelCharsEnabled?: boolean;
}
