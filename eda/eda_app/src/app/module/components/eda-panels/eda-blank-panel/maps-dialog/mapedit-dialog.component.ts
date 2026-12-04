import { EdaDialogCloseEvent } from '@eda/shared/components/shared-components.index';
import { Component, Input, ViewChild, OnInit, AfterViewChecked } from '@angular/core';
import { PanelChartComponent } from '../panel-charts/panel-chart.component';
import { PanelChart } from '../panel-charts/panel-chart';
import { MapUtilsService, StyleProviderService } from "@eda/services/service.index";
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { EdaDialog2Component } from '@eda/shared/components/eda-dialogs/eda-dialog2/eda-dialog2.component';
import { ColorPickerModule } from 'primeng/colorpicker';
import { DropdownModule } from 'primeng/dropdown';

@Component({
  standalone: true,
  selector: 'app-mapedit-dialog',
  templateUrl: './mapedit-dialog.component.html',
  imports: [CommonModule, FormsModule, EdaDialog2Component, ColorPickerModule, PanelChartComponent, DropdownModule],
})
export class MapEditDialogComponent implements OnInit, AfterViewChecked {
  @Input() controller: any;
  @ViewChild(PanelChartComponent, { static: false })
  myPanelChartComponent: PanelChartComponent;

  public panelChartConfig: PanelChart = new PanelChart();

  // assignedColors to follow the standard pattern
  public assignedColors: Array<{ value: string, color: string }> = [{ value: 'Color', color: '#000000' }];
  private originalAssignedColors: Array<{ value: string, color: string }> = [];

  public logarithmicScale: boolean = false;
  public baseLayer: boolean = false;
  public draggable: boolean;
  public legendPosition: string;
  public title: string = $localize`:@@ChartProps:PROPIEDADES DEL GRAFICO`;

  // Memory location
  public zoom: number;
  public coordinates: Array<Array<number>>;

  // Styles
  public selectedPalette: { name: string; paleta: any } | null = null;
  public allPalettes: any = this.stylesProviderService.ChartsPalettes;
  private originalPaletteName: string | undefined;

  public display: boolean = false;
  private colorsLoaded: boolean = false;

  constructor(private mapUtilsService: MapUtilsService, private stylesProviderService: StyleProviderService) { }

  ngOnInit(): void {
    this.mapUtilsService.mapEditOpen();
    this.setupMapDialog();
  }

  ngAfterViewChecked(): void {
    // Load colors when the component is ready
    if (!this.colorsLoaded && this.assignedColors[0].color === '#000000' && this.myPanelChartComponent?.componentRef) {
      setTimeout(() => {
        this.loadColors();
        this.colorsLoaded = true;
      }, 0);
    }
  }

  ngOnDestroy(): void {
    this.mapUtilsService.mapEditClose();
  }

  // Setup of the dialog with its elements
  setupMapDialog() {
    this.zoom = this.controller.params.zoom;
    this.coordinates = this.controller.params.coordinates;
    this.legendPosition = this.controller.params.legendPosition;
    this.baseLayer = this.controller.params.panelChart?.config?.config?.baseLayer !== undefined ? this.controller.params.panelChart.config.config.baseLayer : true;
    this.logarithmicScale = this.controller.params.logarithmicScale;
    this.draggable = this.controller.params.draggable;
    this.panelChartConfig = this.controller.params.panelChart;
    const paletteConfig = this.panelChartConfig.config?.getConfig();
    this.originalPaletteName = paletteConfig?.['paletteName'];
    this.selectedPalette = this.stylesProviderService.resolveChartPaletteForConfig(paletteConfig);
    this.display = true;
  }

  renderMap() {
    const leafletMap = this.myPanelChartComponent.componentRef.instance;
    leafletMap.changeScale(this.logarithmicScale);
  }

  loadColors(): void {
    const leafletMap = this.myPanelChartComponent.componentRef.instance;

    // Get colors from the map component
    if (leafletMap?.assignedColors && leafletMap.assignedColors.length >= 1) {
      this.assignedColors = [
        { value: 'Color', color: leafletMap.assignedColors[0].color },
      ];
    }
    this.originalAssignedColors = this.assignedColors.map(c => ({ ...c }));
  }

  // Configuration switches dialog
  nullMouseOptions() {
    const leafletMap = this.myPanelChartComponent.componentRef.instance;
    leafletMap.switchNoMouse(this.draggable);
  }

  modifyBaseLayer() {
    const leafletMap = this.myPanelChartComponent.componentRef.instance;
    leafletMap.modifyBaseLayer(this.baseLayer);
  }

  changeLegend(ubication: string) {
    this.legendPosition = ubication;
    const leafletMap = this.myPanelChartComponent.componentRef.instance;
    leafletMap.legendPosition = this.legendPosition;
    leafletMap.changeLegend(this.legendPosition);
  }

  // Methods of modifying colors
  onPaletteSelected() {
    if (!this.selectedPalette) return;
    const palette = this.selectedPalette.paleta;

    // Apply the first and last color from the palette.
    this.assignedColors = [{ value: 'Color', color: palette[0] }];
    // Update map colors
    this.handleInputColor();
  }

  handleInputColor() {
    if (this.assignedColors[0]?.color?.length >= 6) {
      const leafletMap = this.myPanelChartComponent.componentRef.instance;
      if (leafletMap?.updateMapColors) {
        const colors = this.assignedColors.map(c => c.color);
        leafletMap.updateMapColors(colors);
      }
    }
  }

  /** An individual series color was edited, so the chart is no longer using a named palette. */
  onIndividualColorChanged(): void {
    this.selectedPalette = null;
    this.handleInputColor();
  }

  saveChartConfig() {
      this.onClose(EdaDialogCloseEvent.UPDATE, {
          assignedColors: [...this.assignedColors],
          paletteName: this.selectedPalette?.name,
          color: this.assignedColors[0].color, // For legacy code
          logarithmicScale: this.logarithmicScale,
          baseLayer: this.baseLayer,
          legendPosition: this.legendPosition,
          draggable: this.draggable,
          zoom: this.myPanelChartComponent.componentRef.instance.inject.zoom,
          coordinates: this.myPanelChartComponent.componentRef.instance.inject.coordinates,
      });
  }

  closeChartConfig() {
    // Restore original colors
    this.assignedColors = this.originalAssignedColors.map(c => ({ ...c }));
    this.selectedPalette = this.stylesProviderService.resolveChartPalette(this.originalPaletteName);
    const leafletMap = this.myPanelChartComponent.componentRef.instance;
    if (leafletMap?.updateMapColors) {
      const colors = this.assignedColors.map(c => c.color);
      leafletMap.updateMapColors(colors);
    }

    this.onClose(EdaDialogCloseEvent.NONE);
    this.mapUtilsService.cancelChartProps();
  }

  onClose(event: EdaDialogCloseEvent, response?: any): void {
    return this.controller.close(event, response);
  }
}