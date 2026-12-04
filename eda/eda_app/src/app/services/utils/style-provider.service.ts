import { Injectable } from "@angular/core";
import { BehaviorSubject, Observable } from "rxjs";
import {DEFAULT_HOME_BACKGROUND_COLOR, DEFAULT_BACKGROUND_COLOR, DEFAULT_PANEL_COLOR, DEFAULT_FONT_COLOR, DEFAULT_FONT_FAMILY,DEFAULT_FONT_SIZE, DEFAULT_TITLE_ALIGN,DEFAULT_PANEL_TITLE_ALIGN, DEFAULT_PALETTE_COLOR, ChartsPalettes  } from  "../../config/customizable/customizable_merged";


export interface StyleConfig {
	fontFamily: string,
	fontSize: number,
	fontColor: string
}

export interface DashboardStyles {
	stylesApplied: boolean;
	backgroundColor: string;
	backgroundImage?: string;   // base64 data URI, optional
	panelColor: string;
	titleAlign: string;
	panelTitleAlign: string;
	customCss: string;
	palette: string;
	title: StyleConfig;
	filters: StyleConfig;
	panelTitle: StyleConfig;
	panelContent: StyleConfig;
	filterButtonPosition?: string;
}


@Injectable()
export class StyleProviderService {


	public DEFAULT_BACKGROUND_COLOR: string = DEFAULT_BACKGROUND_COLOR;
	public DEFAULT_PANEL_COLOR: string = DEFAULT_PANEL_COLOR;
	public DEFAULT_FONT_COLOR: string = DEFAULT_FONT_COLOR;
	public DEFAULT_FONT_FAMILY: string = DEFAULT_FONT_FAMILY;
	public DEFAULT_FONT_SIZE: number = DEFAULT_FONT_SIZE;
	public DEFAULT_TITLE_ALIGN: string = DEFAULT_TITLE_ALIGN;
	public DEFAULT_PANEL_TITLE_ALIGN: string = DEFAULT_PANEL_TITLE_ALIGN;
	public DEFAULT_PALETTE_COLOR: string = DEFAULT_PALETTE_COLOR;
	public ChartsPalettes: any = ChartsPalettes;
	public ActualChartPalette: string = DEFAULT_PALETTE_COLOR;
	public loadingFromPalette: boolean;
	public loadedPanels: number = -1;
	public palKnob: boolean = false;

	/** Returns the chart palette matching the given name, if it exists. */
	public getPaletteByName(name?: string): any {
		if (!name) return undefined;
		return this.ChartsPalettes?.find(palette => palette?.name === name);
	}

	/** Palette currently applied to the dashboard, used by charts as their base palette. */
	public getCurrentChartPalette(): any {
		return this.getPaletteByName(this.ActualChartPalette?.['name'])
			|| this.DEFAULT_PALETTE_COLOR
			|| this.ChartsPalettes?.[0];
	}

	/** Resolves a saved palette name. Returns undefined when none is saved, so the dropdown shows its placeholder. */
	public resolveChartPalette(name?: string): any {
		return this.getPaletteByName(name);
	}

	/** Finds a palette whose colors match the ones saved by a chart. */
	public findPaletteByColors(colors: any[]): any | undefined {
		const values = (colors || [])
			.map(color => (typeof color === 'string' ? color : color?.color))
			.filter(Boolean)
			.map(color => color.toLowerCase());
		if (values.length < 2) return undefined;

		// Exact prefix match first (colors saved in palette order).
		const prefixMatch = this.ChartsPalettes?.find(palette => {
			const source = (palette?.paleta || []).map(color => color.toLowerCase());
			if (source.length < values.length) return false;
			return values.every((color, index) => color === source[index]);
		});
		if (prefixMatch) return prefixMatch;

		// Fallback: every saved color belongs to the palette (colors may be in label order).
		const candidates = (this.ChartsPalettes || []).filter(palette => {
			const source = (palette?.paleta || []).map(color => color.toLowerCase());
			return values.every(color => source.includes(color));
		});
		if (candidates.length === 1) return candidates[0];
		// If several match, prefer the one that contains the most of the saved colors... already all; keep first.
		return candidates[0];
	}

	/** Resolves the palette used by a chart from its saved colors first, then from its saved name. */
	public resolveChartPaletteForConfig(config: any): any {
		// With unique bar colors active the palette is not applied as a whole, so only an
		// explicitly saved name can identify it.
		if (config?.['showUniqueColors']) {
			return this.getPaletteByName(config?.['paletteName']);
		}

		const rawColors = config?.['assignedColors'] || config?.['colors'] || [];
		const colors = Array.isArray(rawColors)
			? rawColors.map(color => typeof color === 'string' ? color : color?.color)
			: [];
		// No fallback to the dashboard palette: custom colors must leave the dropdown empty.
		return this.findPaletteByColors(colors)
			|| this.getPaletteByName(config?.['paletteName']);
	}

	/** Persists (or clears) the palette name used by a chart in its config. */
	public syncPaletteName(config: any, name?: string): void {
		if (!config) return;
		if (name) {
			config['paletteName'] = name;
		} else {
			delete config['paletteName'];
		}
	}

	
	public DEFAULT_CUSTOM_CSS: string = '';
	
	/**Page palette */
	private _pagePalette = new BehaviorSubject<string>(this.DEFAULT_PALETTE_COLOR);
	public pagePalette = this._pagePalette.asObservable();


	/**Style applied */
	private _pageStylesApplied = new BehaviorSubject<boolean>(false);
	public pageStylesApplied = this._pageStylesApplied.asObservable();

	public DEFAULT_HOME_BACKGROUND_COLOR: string = DEFAULT_HOME_BACKGROUND_COLOR;

	/**Page background */
	private _pageBackground = new BehaviorSubject<string>(DEFAULT_HOME_BACKGROUND_COLOR);
	public pageBackground = this._pageBackground.asObservable();

	/**Panel background */
	private _panelColor = new BehaviorSubject<string>(this.DEFAULT_PANEL_COLOR);
	public panelColor = this._panelColor.asObservable();

	/** Background image data URI (set when a dashboard has a background image) */
	public backgroundImage: string | null = null;

	/**Title align */
	private _titleAlign = new BehaviorSubject<string>(this.DEFAULT_TITLE_ALIGN);
	public titleAlign = this._titleAlign.asObservable();

	/**Panel title align */
	private _panelTitleAlign = new BehaviorSubject<string>(this.DEFAULT_PANEL_TITLE_ALIGN);
	public panelTitleAlign = this._panelTitleAlign.asObservable();

	/**Title Font style */
	private _titleFontFamily = new BehaviorSubject<string>(this.DEFAULT_FONT_FAMILY);
	public titleFontFamily = this._titleFontFamily.asObservable();

	private _titleFontSize = new BehaviorSubject<number>(this.DEFAULT_FONT_SIZE);
	public titleFontSize = this._titleFontSize.asObservable();

	private _titleFontColor = new BehaviorSubject<string>(this.DEFAULT_FONT_COLOR);
	public titleFontColor = this._titleFontColor.asObservable();

	/**Filters Font style */
	private _filtersFontFamily = new BehaviorSubject<string>(this.DEFAULT_FONT_FAMILY);
	public filtersFontFamily = this._filtersFontFamily.asObservable();

	private _filtersFontSize = new BehaviorSubject<number>(this.DEFAULT_FONT_SIZE);
	public filtersFontSize = this._filtersFontSize.asObservable();

	private _filtersFontColor = new BehaviorSubject<string>(this.DEFAULT_FONT_COLOR);
	public filtersFontColor = this._filtersFontColor.asObservable();

	/**Panel Font style */
	private _panelTitleFontFamily = new BehaviorSubject<string>(this.DEFAULT_FONT_FAMILY);
	public panelTitleFontFamily = this._panelTitleFontFamily.asObservable();

	private _panelTitleFontSize = new BehaviorSubject<number>(this.DEFAULT_FONT_SIZE);
	public panelTitleFontSize = this._panelTitleFontSize.asObservable();

	private _panelTitleFontColor = new BehaviorSubject<string>(this.DEFAULT_FONT_COLOR);
	public panelTitleFontColor = this._panelTitleFontColor.asObservable();

	/**Content Font style */
	private _panelFontFamily = new BehaviorSubject<string>(this.DEFAULT_FONT_FAMILY);
	public panelFontFamily = this._panelFontFamily.asObservable();

	private _panelFontSize = new BehaviorSubject<number>(this.DEFAULT_FONT_SIZE);
	public panelFontSize = this._panelFontSize.asObservable();

	private _panelFontColor = new BehaviorSubject<string>(this.DEFAULT_FONT_COLOR);
	public panelFontColor = this._panelFontColor.asObservable();

	private _customCss = new BehaviorSubject<string>(this.DEFAULT_CUSTOM_CSS);
	public customCss = this._customCss.asObservable();

	constructor() {
	}

	public setDefaultBackgroundColor() {
		this._pageBackground.next(DEFAULT_HOME_BACKGROUND_COLOR);
	}

	public setStyles(styles: DashboardStyles, initial?: boolean) {
		if (!initial) {
			this._pagePalette.next(styles.palette);
			this.ActualChartPalette = styles.palette;
			this.loadingFromPalette = true;
		}
		this.backgroundImage = styles.backgroundImage || null;
		this._pageStylesApplied.next(true)
		this._pageBackground.next(styles.backgroundColor);
		this._panelColor.next(styles.panelColor);

		/**Title */
		this._titleFontFamily.next(styles.title.fontFamily);
		this._titleFontColor.next(styles.title.fontColor);
		this._titleFontSize.next(styles.title.fontSize);
		this._titleAlign.next(styles.titleAlign);

		/**Filters */
		this._filtersFontFamily.next(styles.filters.fontFamily);
		this._filtersFontColor.next(styles.filters.fontColor);
		this._filtersFontSize.next(styles.filters.fontSize);

		/**Panel */
		this._panelTitleFontFamily.next(styles.panelTitle.fontFamily);
		this._panelTitleFontColor.next(styles.panelTitle.fontColor);
		this._panelTitleFontSize.next(styles.panelTitle.fontSize);
		this._panelTitleAlign.next(styles.panelTitleAlign);

		/**Content */
		this._panelFontColor.next(styles.panelContent.fontColor);
		this._panelFontFamily.next(styles.panelContent.fontFamily);
		this._panelFontSize.next(styles.panelContent.fontSize);

		this._customCss.next(styles.customCss);
		this.setCustomCss(styles.customCss)
		// this._fontSize.next(styles.fontSize);
	}

	public setTitleFontSize = (size: number) => {
		document.documentElement.style.setProperty('--eda-title-small', `${1.7 + size / 10}rem`);
		document.documentElement.style.setProperty('--eda-title-big', `${1.8 + size / 10}rem`);
	}

	public setfiltersFontSize = (size: number) => {
		document.documentElement.style.setProperty('--eda-filters-small', `${1 + size / 10}rem`);
		document.documentElement.style.setProperty('--eda-filters-big', `${1.1 + size / 10}rem`);
	}

	public setPanelTitleFontSize = (size: number) => {
		document.documentElement.style.setProperty('--eda-panel-title-small', `${1.1 + size / 10}rem`);
		document.documentElement.style.setProperty('--eda-panel-title-big', `${1.2 + size / 10}rem`);
	}

	public setPanelContentFontSize = (size: number) => {
		document.documentElement.style.setProperty('--panel-small', `${0.9 + size / 10}rem`);
		document.documentElement.style.setProperty('--panel-big', `${1 + size / 10}rem`);
	}

	public setCustomCss = (css: string) => {
		let styleElement = document.getElementById('dashboardCustomCss');
		if (styleElement) {
			styleElement.innerHTML = css;
		} else {
			styleElement = document.createElement('style');
			styleElement.id = 'dashboardCustomCss';
			styleElement.innerHTML = css;

			const headElement = document.head || document.getElementsByTagName('head')[0];
			headElement.appendChild(styleElement);
		}

	}

	public generateDefaultStyles(): DashboardStyles {

		const styles: DashboardStyles = {
			stylesApplied: false,
			backgroundColor: this.DEFAULT_BACKGROUND_COLOR,
			panelColor: this.DEFAULT_PANEL_COLOR,
			titleAlign: this.DEFAULT_TITLE_ALIGN,
			panelTitleAlign: this.DEFAULT_PANEL_TITLE_ALIGN,
			customCss: this.DEFAULT_CUSTOM_CSS,
			title: {
				fontFamily: this.DEFAULT_FONT_FAMILY,
				fontSize: this.DEFAULT_FONT_SIZE,
				fontColor: this.DEFAULT_FONT_COLOR
			},
			filters: {
				fontFamily: this.DEFAULT_FONT_FAMILY,
				fontSize: this.DEFAULT_FONT_SIZE,
				fontColor: this.DEFAULT_FONT_COLOR
			},
			panelTitle: {
				fontFamily: this.DEFAULT_FONT_FAMILY,
				fontSize: this.DEFAULT_FONT_SIZE,
				fontColor: this.DEFAULT_FONT_COLOR
			},
			panelContent: {
				fontFamily: this.DEFAULT_FONT_FAMILY,
				fontSize: this.DEFAULT_FONT_SIZE,
				fontColor: this.DEFAULT_FONT_COLOR
			},
			palette: this.DEFAULT_PALETTE_COLOR,
		}

		return styles
	}

	checkLoadPan() {
		this.loadedPanels--;
		if (this.loadedPanels === -1) {
			this.loadingFromPalette = false;
		}
	}
}