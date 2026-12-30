import { ChangeDetectorRef, Component, inject, OnInit, OnDestroy, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { IconComponent } from '@eda/shared/components/icon/icon.component';
import { Router } from '@angular/router';
import { lastValueFrom, fromEvent, Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { FormsModule } from '@angular/forms';
import { UserService } from '@eda/services/api/user.service';
import { GroupService } from '@eda/services/api/group.service';
import { AlertService, DashboardService } from '@eda/services/service.index';
import { CreateDashboardService } from '@eda/services/utils/create-dashboard.service';
import Swal from 'sweetalert2';
import * as _ from 'lodash';
import { CommonModule } from '@angular/common';
import { EdaDatePickerComponent } from '@eda/shared/components/eda-date-picker/eda-date-picker.component';
import { EdaDatePickerConfig } from '@eda/shared/components/eda-date-picker/datePickerConfig';
import { DropdownModule } from 'primeng/dropdown';
import { MultiSelectModule } from 'primeng/multiselect';
import { ChatbotComponent } from '@eda/components/chatbot/chatbot.component';
import { GettingStartedComponent } from '@eda/shared/components/getting-started/getting-started.component';
import { DragDropModule, CdkDragEnd, CdkDragMove, CdkDragStart } from '@angular/cdk/drag-drop';
import { EdaDialog2Component } from '@eda/shared/components/shared-components.index';
import { currentAppLocale } from '@eda/plugins/datasource-plugins/plugin-form.service';

type DragPayload =
  | { type: 'report'; report: any; fromColKey: string; fromTag: string | null }
  | { type: 'folder'; tag: string; fromColKey: string };

@Component({
  selector: 'app-v2-home-page',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet, IconComponent, CommonModule, EdaDatePickerComponent, DropdownModule, MultiSelectModule, ChatbotComponent, GettingStartedComponent, DragDropModule, EdaDialog2Component],
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.css']
})
export class HomePage implements OnInit, OnDestroy {
  private createDashboardService = inject(CreateDashboardService);
  private dashboardService = inject(DashboardService);
  private alertService = inject(AlertService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);

  // Para el pipe "date" del template: LOCALE_ID no es fiable en un build localizado
  // (ver el comentario de currentAppLocale() en plugin-form.service.ts), asi que sin
  // pasarle esto explicitamente el pipe caeria siempre al formato en-US.
  public appLocale = currentAppLocale();

  allDashboards: any[] = [];
  reportsLoaded = signal(false);
  publicReports: any[] = [];
  privateReports: any[] = [];
  roleReports: any[] = [];
  commonReports: any[] = [];
  reportMap: any = { open: [], common: [], private: [], group: [] };

  tags: any[] = [];
  selectedTags = signal<any>(JSON.parse(sessionStorage.getItem('activeTags') ? sessionStorage.getItem('activeTags') : '[]'));

  viewMode = signal<'folders' | 'flat'>('flat');
  expandedFolder = signal<{ tag: string; colKey: string } | null>(null);
  readonly allTagsValue = $localize`:@@AllTags:Todos`;
  readonly allTagsFlatValue = 'TodosFlat';
  readonly allTagsFlatLabel = $localize`:@@AllTagsFlat:Todo`;
  readonly allTagsGroupedLabel = $localize`:@@AllTagsGrouped:Todo agrupado`;

  isOpenTags = signal(false);
  searchTagTerm = signal('');

  public grups: Array<any> = [];
  public isObserver: boolean = true;

  showAdvancedFilter = signal(false);
  private outsideClickSub?: Subscription;
  private dashboardCreatedSub?: Subscription;
  searchQuery = '';
  advancedFilters = { author: '', datasource: '' };
  advancedTags: string[] = [];
  advancedGroups: string[] = [];
  groupOptions: any[] = [];
  createdPickerConfig: EdaDatePickerConfig = { dateRange: [], range: null, filter: null };
  modifiedPickerConfig: EdaDatePickerConfig = { dateRange: [], range: null, filter: null };
  createdRange: Date[] = [];
  modifiedRange: Date[] = [];

  isEditing = false;
  editingReportId: string | null = null;
  editTitle: string = '';
  sortingType: string = sessionStorage.getItem('homeSorting') || 'name';
  readonly sortOptions = [
    { label: $localize`:@@name:Nombre`, value: 'name' },
    { label: $localize`:@@createdAt:Fecha (asc.)`, value: 'dateAsc' },
    { label: $localize`:@@createdAtDesc:Fecha (desc.)`, value: 'dateDesc' },
  ];

  isArray = Array.isArray;

  // Info-icon tooltip: positioned via `fixed` + computed coords (not `absolute`) so it escapes
  // the `overflow-hidden` on the <main> layout wrapper instead of being clipped by it when a card
  // sits near the left edge of the grid (it was rendering behind the left sidebar). `position:
  // fixed` itself is a static CSS class (never in the flow, even pre-hover); only its coordinates
  // come from here. Width stays content-sized (w-max/max-w in the template) instead of a fixed
  // 32rem, so short content (most reports) doesn't leave a big empty strip on the right.
  infoTooltipStyle: { [key: string]: string } = {};

  onInfoIconEnter(event: MouseEvent, tooltipEl: HTMLElement): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const margin = 8;
    const width = tooltipEl.offsetWidth;
    const left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin));
    const bottom = window.innerHeight - rect.top + 4;
    this.infoTooltipStyle = { left: `${left}px`, bottom: `${bottom}px` };
  }

  // ---- Drag & drop: dashboards/folders across visibility columns and tag folders ----
  private isCdkDragging = false;
  private draggedEl: HTMLElement | null = null;
  private currentHighlightEl: HTMLElement | null = null;
  private dragZoneCache: { el: HTMLElement; rect: DOMRect; kind: 'col' | 'folder' }[] = [];
  private lastDragMoveCheck = 0;

  private readonly colKeyToVisible: { [key: string]: string } = {
    open: 'open',
    common: 'common',
    group: 'group',
    private: 'private'
  };

  formatDate(value: string): string {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return value;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  public publicTitle: string = $localize`:@@tituloGrupoPublicos:PUBLICOS`;
  public commonTitle: string = $localize`:@@tituloGrupoComunes:COMUNES`;
  public groupTitle: string = $localize`:@@tituloGrupoMisGrupos:MIS GRUPOS`;
  public privateTitle: string = $localize`:@@tituloGrupoPersonales:PRIVADOS`;

  // Mobile layout: only one visibility column is shown, chosen with a selector.
  // Touch devices in portrait (phones and tablets) and phones in landscape (low height).
  // Tablets in landscape keep the normal multi-column layout.
  private readonly mobileLayoutQuery = window.matchMedia(
    '(pointer: coarse) and (orientation: portrait), (pointer: coarse) and (orientation: landscape) and (max-height: 500px)'
  );
  private readonly onMobileLayoutChange = (e: MediaQueryListEvent) => this.isMobileLayout.set(e.matches);
  isMobileLayout = signal(this.mobileLayoutQuery.matches);
  mobileColumn = signal<string>(sessionStorage.getItem('homeMobileColumn') || '');
  readonly mobileColumnOptions = [
    { label: this.publicTitle, value: 'open' },
    { label: this.commonTitle, value: 'common' },
    { label: this.groupTitle, value: 'group' },
    { label: this.privateTitle, value: 'private' },
  ];

  constructor(private userService: UserService, private groupService: GroupService) { }

  ngOnInit(): void {
    this.mobileLayoutQuery.addEventListener('change', this.onMobileLayoutChange);
    this.loadReports(true);
    this.ifAnonymousGetOut();
    this.dashboardCreatedSub = this.dashboardService.dashboardCreated$.subscribe(() => this.loadReports());
  }

  ngOnDestroy(): void {
    this.mobileLayoutQuery.removeEventListener('change', this.onMobileLayoutChange);
    this.outsideClickSub?.unsubscribe();
    this.dashboardCreatedSub?.unsubscribe();
  }

  public isColumnVisible(colKey: string): boolean {
    return !this.isMobileLayout() || this.mobileColumn() === colKey;
  }

  public onMobileColumnChange(colKey: string): void {
    this.mobileColumn.set(colKey);
    sessionStorage.setItem('homeMobileColumn', colKey);
    // An open folder in another column would leave the selected one empty
    const exp = this.expandedFolder();
    if (exp && exp.colKey !== colKey) {
      this.closeFolder();
    }
  }

  private setDefaultMobileColumn(): void {
    if (this.mobileColumn()) return;
    const firstWithReports = ['private', 'group', 'common', 'open'].find(key => this.reportMap[key]?.length > 0);
    this.mobileColumn.set(firstWithReports || 'private');
  }

  private setIsObserver = async () => {
      this.groupService.getGroupsByUser().subscribe(
          res => {
              const user = localStorage.getItem('user');
              const userID = JSON.parse(user)._id;
              this.grups = res;
              this.isObserver = this.grups.filter(group => group.name === 'EDA_RO' && group.users.includes(userID)).length !== 0;
              this.loadGroupOptions();
          },
          (err) => this.alertService.addError(err)
      );
  }

  // Admins pueden filtrar por cualquier grupo; el resto, solo por los suyos propios.
  private loadGroupOptions(): void {
    if (this.userService.isAdmin) {
      this.groupService.getGroups().subscribe(
        res => this.groupOptions = res.map(group => ({ label: group.name, value: group._id })),
        (err) => this.alertService.addError(err)
      );
    } else {
      this.groupOptions = this.grups.map(group => ({ label: group.name, value: group._id }));
    }
  }

  private ifAnonymousGetOut(): void {
      const user = localStorage.getItem('user');
      const userName = JSON.parse(user).name;

      if (userName === 'edaanonim' || userName === 'EDA_RO') {
          this.router.navigate(['/login']);
      }
  }

  private async loadReports(applyDefaultTagSelection = false) {
    const { open, common, private: privateDashboards, group } = await lastValueFrom(this.dashboardService.getDashboards());
    this.publicReports = open;
    this.privateReports = privateDashboards;
    this.roleReports = group;
    this.commonReports = common;

    this.allDashboards = [].concat(this.publicReports, this.privateReports, this.roleReports, this.commonReports);

    this.reportMap = {
      private: this.privateReports,
      group: this.roleReports,
      open: this.publicReports,
      common: this.commonReports
    };

    if (applyDefaultTagSelection) {
      this.setDefaultTagSelection(this.allDashboards.length);
    }
    this.setDefaultMobileColumn();

    this.handleSorting();
    this.loadReportTags();
    this.setIsObserver();
    this.reportsLoaded.set(true);
  }

  private setDefaultTagSelection(dashboardCount: number): void {
    const moreThan20Dashboards = dashboardCount > 20;
    const todoGroupedOption = { label: this.allTagsGroupedLabel, value: this.allTagsValue };
    const todoFlatOption = { label: this.allTagsFlatLabel, value: this.allTagsFlatValue };
    this.selectedTags.set(moreThan20Dashboards ? todoGroupedOption : todoFlatOption);
    sessionStorage.setItem('activeTags', JSON.stringify(moreThan20Dashboards ? todoGroupedOption : todoFlatOption));
    this.viewMode.set(moreThan20Dashboards ? 'folders' : 'flat');
  }

  private async loadReportTags() {
    this.tags = _.uniqBy(
      [...this.allDashboards]
      .flatMap(db => db.config.tag)
      .filter(tag => tag !== null && tag !== undefined)
      .flatMap(tag => Array.isArray(tag) ? tag : [tag])
      .map(tag => typeof tag === 'string' ? { label: tag, value: tag } : tag),
      'value'
    );

    this.tags.unshift({ label: $localize`:@@NoTag:Sin Etiqueta`, value: $localize`:@@NoTag:Sin Etiqueta`, });
    this.tags.push({ label: this.allTagsFlatLabel, value: this.allTagsFlatValue });
    this.tags.push({ label: this.allTagsGroupedLabel, value: this.allTagsValue });
    this.reapplyFilters();
  }

  // Middle-click on a plain <div> triggers the browser's own autoscroll gesture instead of a
  // reliable click/auxclick, so it's handled here on mousedown (before autoscroll can engage)
  // rather than relying on the click handler below, which only covers the left button.
  public onCardMouseDown(report: any, event: MouseEvent): void {
    if (event.button !== 1) return;
    event.preventDefault();
    this.openReport(report, event);
  }

  public openReport(report: any, event: MouseEvent) {
    if (this.isEditing || this.isCdkDragging) { return; }
    if (event.button === 2) { return; } // right-click: let the context menu show, don't navigate
    const urlTree = this.router.createUrlTree(['/dashboard', report._id]);
    const relativeUrl = this.router.serializeUrl(urlTree);

    if (event.button === 1 || event.ctrlKey) {
      window.open('#/' + relativeUrl);
      return;
    }

    this.router.navigate(['/dashboard', report._id]);
  }

  public handleTagSelect(option: any): void {
    const currentFilters = this.selectedTags();
    const isSelected = currentFilters.value === option.value;

    if (isSelected) {
      const todoFlatOption = { label: this.allTagsFlatLabel, value: this.allTagsFlatValue };
      this.selectedTags.set(todoFlatOption);
      sessionStorage.setItem('activeTags', JSON.stringify(todoFlatOption));
      this.viewMode.set('flat');
      this.expandedFolder.set(null);
    } else {
      this.selectedTags.set(option);
      sessionStorage.setItem('activeTags', JSON.stringify(option));
      this.viewMode.set(option.value === this.allTagsValue ? 'folders' : 'flat');
      this.expandedFolder.set(null);
    }

    this.isOpenTags.set(false);
    this.reapplyFilters();
  }

  // ---- Drag & drop (Angular CDK, free-dragging) ----
  // Cards/folders are plain standalone cdkDrag items — deliberately NOT inside a cdkDropList.
  // cdkDropList (even with sortingDisabled and no connected siblings) unconditionally measures
  // getBoundingClientRect() for every single item in the list the instant a drag starts, as part
  // of its own internal bookkeeping for sortable lists — there's no input to turn that off, and
  // with a long column that synchronous measuring pass is exactly what caused the freeze-then-jump
  // right at pickup. Free dragging skips all of that: CDK just translates the real element with the
  // pointer, and the only hit-testing happens once, by hand, at drop time (see onCdkDragEnded).

  /** Finds the folder card (if any) under a viewport point. Only called once, at drop time. */
  private folderElementAt(x: number, y: number): HTMLElement | null {
    const el = document.elementFromPoint(x, y);
    return el?.closest('[data-folder-tag]') as HTMLElement | null;
  }

  // Live "you'll drop here" highlight: a single DOM class toggle, never an Angular binding, so it
  // costs nothing CD-wise even though change detection is detached for the whole drag anyway.
  private setHighlight(el: HTMLElement | null): void {
    if (this.currentHighlightEl === el) return;
    this.currentHighlightEl?.classList.remove('drop-zone-active');
    el?.classList.add('drop-zone-active');
    this.currentHighlightEl = el;
  }

  public onCdkDragStarted(event: CdkDragStart<any>): void {
    this.isCdkDragging = true;
    // Plain DOM class on just the dragged element (not a wildcard selector over the whole grid,
    // which was itself forcing a costly style recalculation the instant it got toggled) for the
    // "lifted card" look + grabbing cursor while dragging.
    this.draggedEl = event.source.getRootElement();
    this.draggedEl.classList.add('is-dragging');

    // Measure every potential drop target once, here, instead of calling elementFromPoint() on
    // every move tick (that forces a layout recompute and was a big source of the earlier lag).
    const folders = Array.from(document.querySelectorAll<HTMLElement>('[data-folder-tag]'));
    const cols = Array.from(document.querySelectorAll<HTMLElement>('[data-col-key]'));
    this.dragZoneCache = [
      ...folders.map(el => ({ el, rect: el.getBoundingClientRect(), kind: 'folder' as const })),
      ...cols.map(el => ({ el, rect: el.getBoundingClientRect(), kind: 'col' as const })),
    ];

    // CDK kicks this off inside ngZone.run(), which means Angular would otherwise run a full
    // change-detection pass over this entire page (every binding on every card, in every column)
    // at the exact instant the card is picked up. Nothing Angular-bound needs to update while
    // dragging, so change detection for this component is paused for the drag's duration and
    // resumed once it ends, right before the drop is actually processed.
    this.cdr.detach();
  }

  public onCdkDragMoved(event: CdkDragMove<any>): void {
    const now = performance.now();
    if (now - this.lastDragMoveCheck < 80) return;
    this.lastDragMoveCheck = now;

    const { x, y } = event.pointerPosition;

    let folderZone: typeof this.dragZoneCache[0] | null = null;
    let colZone: typeof this.dragZoneCache[0] | null = null;
    for (const zone of this.dragZoneCache) {
      if (x < zone.rect.left || x > zone.rect.right || y < zone.rect.top || y > zone.rect.bottom) continue;
      if (zone.kind === 'folder') folderZone ??= zone;
      else colZone ??= zone;
      if (folderZone && colZone) break;
    }

    if (!colZone) { this.setHighlight(null); return; }

    const exp = this.expandedFolder();
    if (exp && exp.colKey === colZone.el.dataset.colKey) {
      // Whole column is one open folder: valid target for both a report (adds the tag) and
      // another folder (merges it into this one)
      this.setHighlight(colZone.el);
      return;
    }

    this.setHighlight(folderZone?.el ?? colZone.el);
  }

  public onCdkDragEnded(event: CdkDragEnd<any>): void {
    this.draggedEl?.classList.remove('is-dragging');
    this.draggedEl = null;
    this.setHighlight(null);
    this.dragZoneCache = [];
    this.cdr.reattach();
    // Snap the real element back to its normal (static) position now; if the drop actually moves
    // it to a different column/folder, the business logic below re-renders it there right after.
    event.source.reset();
    // 'click' fires right after 'mouseup', synchronously before this timeout runs, so the
    // next click handler still sees isCdkDragging === true and can ignore a drag-triggered click.
    setTimeout(() => { this.isCdkDragging = false; }, 0);

    const payload = event.source.data as DragPayload;
    if (!payload) return;
    const { x, y } = event.dropPoint;
    requestAnimationFrame(() => this.processDrop(payload, x, y));
  }

  private processDrop(payload: DragPayload, x: number, y: number): void {
    const colEl = document.elementFromPoint(x, y)?.closest('[data-col-key]') as HTMLElement | null;
    if (!colEl) return; // dropped outside every column: no-op
    const colKey = colEl.dataset.colKey!;

    const exp = this.expandedFolder();
    if (exp && exp.colKey === colKey) {
      // The whole column is showing one open folder: dropping anywhere in it means "into this folder"
      if (payload.type === 'report') {
        this.handleReportDroppedOnFolder(payload.report, payload.fromColKey, payload.fromTag, colKey, exp.tag);
      } else {
        this.handleFolderMergedIntoFolder(payload.tag, payload.fromColKey, exp.tag, colKey);
      }
      return;
    }

    const folderEl = this.folderElementAt(x, y);
    if (payload.type === 'report') {
      if (folderEl) {
        this.handleReportDroppedOnFolder(payload.report, payload.fromColKey, payload.fromTag, colKey, folderEl.dataset.folderTag!);
      } else {
        this.handleReportDroppedOnColumn(payload.report, payload.fromColKey, payload.fromTag, colKey);
      }
    } else {
      if (folderEl) {
        this.handleFolderMergedIntoFolder(payload.tag, payload.fromColKey, folderEl.dataset.folderTag!, colKey);
      } else {
        this.handleFolderDroppedOnColumn(payload.tag, payload.fromColKey, colKey);
      }
    }
  }

  // ---- Drag & drop business logic ----

  private columnTitle(colKey: string): string {
    switch (colKey) {
      case 'open': return this.publicTitle;
      case 'common': return this.commonTitle;
      case 'group': return this.groupTitle;
      case 'private': return this.privateTitle;
      default: return colKey;
    }
  }

  private persistReportField(report: any, key: string, newValue: any): void {
    this.dashboardService.updateDashboardSpecific(report._id.toString(), { data: { key, newValue } }).subscribe(
      () => {},
      err => { this.alertService.addError(err); this.loadReports(); }
    );
  }

  // A dashboard can belong to more than one group, so picking one here uses the exact same
  // p-multiSelect as the "privacidad del informe" dialog, not a one-off input. Shown/resolved
  // through a signal + a stashed Promise resolver, since this needs to be awaited from several
  // call sites exactly like the old Swal.fire(...)-based version was.
  groupPickerVisible = signal(false);
  groupPickerSelection: string[] = [];
  private groupPickerResolve: ((value: string[] | null) => void) | null = null;

  private pickGroupForAssignment(): Promise<string[] | null> {
    if (!this.grups || this.grups.length === 0) {
      this.alertService.addError($localize`:@@noGroupsToAssignDrag:No perteneces a ningún grupo al que asignar el informe.`);
      return Promise.resolve(null);
    }
    if (this.grups.length === 1) return Promise.resolve([this.grups[0]['_id']]);

    this.groupPickerSelection = [];
    this.groupPickerVisible.set(true);
    return new Promise(resolve => { this.groupPickerResolve = resolve; });
  }

  public confirmGroupPicker(): void {
    if (this.groupPickerSelection.length === 0) {
      this.alertService.addError($localize`:@@selectGroupRequired:Selecciona al menos un grupo`);
      return;
    }
    this.groupPickerVisible.set(false);
    this.groupPickerResolve?.(this.groupPickerSelection);
    this.groupPickerResolve = null;
  }

  public cancelGroupPicker(): void {
    this.groupPickerVisible.set(false);
    this.groupPickerResolve?.(null);
    this.groupPickerResolve = null;
  }

  private applyVisibilityChange(report: any, fromColKey: string, toColKey: string, newGroupIds: string[] | null): void {
    const fromArr = this.reportMap[fromColKey];
    const idx = fromArr ? fromArr.findIndex((r: any) => r._id === report._id) : -1;
    if (idx !== -1) fromArr.splice(idx, 1);
    const toArr = this.reportMap[toColKey];
    toArr.push(report);
    toArr.sort(this.getSortCompareFn()); // land in the right spot for the active sort order, not just at the end

    report.config.visible = this.colKeyToVisible[toColKey];
    report.group = toColKey === 'group' ? newGroupIds : [];

    this.persistReportField(report, 'config.visible', report.config.visible);
    if (toColKey === 'group') this.persistReportField(report, 'group', newGroupIds);
  }

  private async handleReportDroppedOnColumn(report: any, fromColKey: string, fromTag: string | null, toColKey: string): Promise<void> {
    if (fromColKey === toColKey) return; // dropped back where it already was

    const confirmed = await Swal.fire({
      title: $localize`:@@moveReportConfirmTitle:¿Mover informe?`,
      text: `"${report.config.title}" → ${this.columnTitle(toColKey)}`,
      icon: 'question',
      showCancelButton: true,
      reverseButtons: true,
      confirmButtonText: $localize`:@@confirmBtn:Confirmar`,
      cancelButtonText: $localize`:@@cancelarBtn:Cancelar`,
    });
    if (!confirmed.value) return;

    let newGroupIds: string[] | null = null;
    if (toColKey === 'group') {
      newGroupIds = await this.pickGroupForAssignment();
      if (!newGroupIds) return;
    }

    this.applyVisibilityChange(report, fromColKey, toColKey, newGroupIds);

    if (fromTag) {
      // Dragged out of a tag-folder into a different column: that tag no longer applies
      const newTags = this.normTagArr(report.config).filter(t => t !== fromTag);
      report.config.tag = newTags;
      this.persistReportField(report, 'config.tag', newTags);
      this.loadReportTags(); // the set of tags in use may have shrunk
    } else {
      this.reapplyFilters(); // only the visibility/column changed, the tag list itself didn't
    }

    this.notifyReportMoved(report.config.title, toColKey, null, this.groupNameFor(newGroupIds));
  }

  private async handleReportDroppedOnFolder(report: any, fromColKey: string, fromTag: string | null, toColKey: string, toTag: string): Promise<void> {
    const sameColumn = fromColKey === toColKey;
    if (sameColumn && fromTag === toTag) return; // dropped back into the same folder

    const destination = sameColumn ? `"${toTag}"` : `"${toTag}" (${this.columnTitle(toColKey)})`;
    const confirmed = await Swal.fire({
      title: $localize`:@@moveReportConfirmTitle:¿Mover informe?`,
      text: `"${report.config.title}" → ${destination}`,
      icon: 'question',
      showCancelButton: true,
      reverseButtons: true,
      confirmButtonText: $localize`:@@confirmBtn:Confirmar`,
      cancelButtonText: $localize`:@@cancelarBtn:Cancelar`,
    });
    if (!confirmed.value) return;

    let newGroupIds: string[] | null = null;
    if (!sameColumn && toColKey === 'group') {
      newGroupIds = await this.pickGroupForAssignment();
      if (!newGroupIds) return;
    }

    if (!sameColumn) {
      this.applyVisibilityChange(report, fromColKey, toColKey, newGroupIds);
    }

    const newTags = this.normTagArr(report.config).filter(t => t !== fromTag);
    if (!newTags.includes(toTag)) newTags.push(toTag);
    report.config.tag = newTags;
    this.persistReportField(report, 'config.tag', newTags);

    this.loadReportTags();
    this.notifyReportMoved(report.config.title, toColKey, toTag, this.groupNameFor(newGroupIds));
  }

  private groupNameFor(groupIds: string[] | null): string | undefined {
    if (!groupIds || groupIds.length === 0) return undefined;
    const names = groupIds.map(id => this.grups.find(g => g['_id'] === id)?.['name']).filter(Boolean);
    return names.length ? names.join(', ') : undefined;
  }

  private notifyReportMoved(reportTitle: string, colKey: string, tag: string | null, groupName?: string): void {
    const colTitle = this.columnTitle(colKey);
    const destination = groupName
      ? `${colTitle} (${$localize`:@@ofGroupSuffix:grupo`} ${groupName})`
      : colTitle;

    const text = tag
      ? `"${reportTitle}" ${$localize`:@@reportMovedToFolderText:se ha movido a la carpeta`} "${tag}" ${$localize`:@@reportMovedInColumnWord:en`} ${destination}.`
      : `"${reportTitle}" ${$localize`:@@reportMovedToColumnText:se ha movido a`} ${destination}.`;

    this.alertService.addSuccess(text);
  }

  private handleFolderDroppedOnColumn(tag: string, fromColKey: string, toColKey: string): void {
    if (fromColKey === toColKey) return;

    const fromArr = this.reportMap[fromColKey];
    const affected = fromArr.filter((r: any) => this.normTagArr(r.config).includes(tag));
    if (affected.length === 0) return;

    const dashboardsLabel = $localize`:@@folderReportCount:informes`;
    Swal.fire({
      title: $localize`:@@moveFolderConfirmTitle:¿Mover carpeta?`,
      text: `"${tag}": ${affected.length} ${dashboardsLabel} → ${this.columnTitle(toColKey)}`,
      icon: 'question',
      showCancelButton: true,
      reverseButtons: true,
      confirmButtonText: $localize`:@@confirmBtn:Confirmar`,
      cancelButtonText: $localize`:@@cancelarBtn:Cancelar`,
    }).then(async res => {
      if (!res.value) return;

      let newGroupIds: string[] | null = null;
      if (toColKey === 'group') {
        newGroupIds = await this.pickGroupForAssignment();
        if (!newGroupIds) return;
      }

      for (const report of [...affected]) {
        this.applyVisibilityChange(report, fromColKey, toColKey, newGroupIds);
      }

      const exp = this.expandedFolder();
      if (exp && exp.tag === tag && exp.colKey === fromColKey) {
        this.closeFolder();
      }

      this.reapplyFilters(); // moving a folder only changes visibility, never any tags
      this.notifyFolderMoved(tag, affected.length, toColKey, this.groupNameFor(newGroupIds));
    });
  }

  private notifyFolderMoved(tag: string, count: number, toColKey: string, groupName?: string): void {
    const colTitle = this.columnTitle(toColKey);
    const destination = groupName
      ? `${colTitle} (${$localize`:@@ofGroupSuffix:grupo`} ${groupName})`
      : colTitle;
    const dashboardsLabel = $localize`:@@folderReportCount:informes`;
    const text = `"${tag}" (${count} ${dashboardsLabel}) ${$localize`:@@reportMovedToColumnText:se ha movido a`} ${destination}.`;
    this.alertService.addSuccess(text);
  }

  /** Dragging a folder onto another folder merges it in: every dashboard tagged with `fromTag`
   * is retagged to `toTag` (and moved to `toColKey`'s column, if different). `fromTag` disappears
   * once nothing carries it anymore — there's no nested/hierarchical folder structure, just a flat
   * tag merge. */
  private handleFolderMergedIntoFolder(fromTag: string, fromColKey: string, toTag: string, toColKey: string): void {
    if (fromTag === toTag && fromColKey === toColKey) return; // dropped onto itself

    const fromArr = this.reportMap[fromColKey];
    const affected = fromArr.filter((r: any) => this.normTagArr(r.config).includes(fromTag));
    if (affected.length === 0) return;

    const sameColumn = fromColKey === toColKey;
    const dashboardsLabel = $localize`:@@folderReportCount:informes`;
    const text = sameColumn
      ? `"${fromTag}" → "${toTag}" (${affected.length} ${dashboardsLabel})`
      : `"${fromTag}" (${this.columnTitle(fromColKey)}) → "${toTag}" (${this.columnTitle(toColKey)}) · ${affected.length} ${dashboardsLabel}`;

    Swal.fire({
      title: $localize`:@@mergeFolderConfirmTitle:¿Fusionar carpetas?`,
      text,
      icon: 'question',
      showCancelButton: true,
      reverseButtons: true,
      confirmButtonText: $localize`:@@confirmBtn:Confirmar`,
      cancelButtonText: $localize`:@@cancelarBtn:Cancelar`,
    }).then(async res => {
      if (!res.value) return;

      let newGroupIds: string[] | null = null;
      if (!sameColumn && toColKey === 'group') {
        newGroupIds = await this.pickGroupForAssignment();
        if (!newGroupIds) return;
      }

      for (const report of [...affected]) {
        if (!sameColumn) {
          this.applyVisibilityChange(report, fromColKey, toColKey, newGroupIds);
        }
        const newTags = this.normTagArr(report.config).filter(t => t !== fromTag);
        if (!newTags.includes(toTag)) newTags.push(toTag);
        report.config.tag = newTags;
        this.persistReportField(report, 'config.tag', newTags);
      }

      const exp = this.expandedFolder();
      if (exp && exp.tag === fromTag && exp.colKey === fromColKey) {
        this.closeFolder();
      }

      this.loadReportTags(); // fromTag may have disappeared entirely
      this.notifyFoldersMerged(fromTag, toTag, affected.length, toColKey, this.groupNameFor(newGroupIds));
    });
  }

  private notifyFoldersMerged(fromTag: string, toTag: string, count: number, toColKey: string, groupName?: string): void {
    const colTitle = this.columnTitle(toColKey);
    const destination = groupName
      ? `${colTitle} (${$localize`:@@ofGroupSuffix:grupo`} ${groupName})`
      : colTitle;
    const dashboardsLabel = $localize`:@@folderReportCount:informes`;

    const text = `"${fromTag}" ${$localize`:@@foldersMergedText:se ha fusionado con`} "${toTag}" ${$localize`:@@reportMovedInColumnWord:en`} ${destination} (${count} ${dashboardsLabel}).`;
    this.alertService.addSuccess(text);
  }

  public clickFolder(tag: string, colKey: string): void {
    if (this.isCdkDragging) { return; }
    const current = this.expandedFolder();
    if (current?.tag === tag && current?.colKey === colKey) {
      this.closeFolder();
      return;
    }
    this.expandedFolder.set({ tag, colKey });
    this.viewMode.set('flat');
  }

  public closeFolder(event?: MouseEvent): void {
    event?.stopPropagation();
    this.expandedFolder.set(null);
    const todoGroupedOption = { label: this.allTagsGroupedLabel, value: this.allTagsValue };
    this.selectedTags.set(todoGroupedOption);
    sessionStorage.setItem('activeTags', JSON.stringify(todoGroupedOption));
    this.viewMode.set('folders');
  }

  public getTagsInReports(reports: any[]): string[] {
    const tagSet = new Set<string>();
    for (const report of reports) {
      for (const tag of this.normTagArr(report.config)) {
        if (tag && tag.trim()) tagSet.add(tag);
      }
    }
    return Array.from(tagSet).sort((a, b) => a.localeCompare(b));
  }

  public getReportsByTag(reports: any[], tag: string): any[] {
    return reports.filter(r => this.normTagArr(r.config).includes(tag));
  }

  public getUntaggedReports(reports: any[]): any[] {
    return reports.filter(r => this.normTagArr(r.config).filter(t => t.trim()).length === 0);
  }

  public filteredTags(): any[] {
    return this.tags.filter((option) => option.label.toLowerCase().includes(this.searchTagTerm().toLowerCase()));
  }

  public removeTag(filterToRemove: any): void {
    this.selectedTags.set(this.selectedTags().filter((filter) => filter.value !== filterToRemove.value));
    sessionStorage.setItem('activeTags', JSON.stringify((() => {
      const tags = JSON.parse(sessionStorage.getItem('activeTags') || '[]');
      return tags.filter(tag => tag.value !== filterToRemove.value);
    })()));
    this.reapplyFilters();
  }

  public toggleDropdownTags(): void {
    this.isOpenTags.set(!this.isOpenTags());
  }

  public isTagSelected(optionValue: string): boolean {
    return this.selectedTags().value === optionValue;
  }

  public onCreateDashboard() {
    this.createDashboardService.open();
  }

  public canEditReport(report: any): boolean {
    if (!report.onlyIcanEdit) return true;
    return report.user === this.userService.user?._id|| this.userService.isAdmin;
  }

  public get canManageDatasources(): boolean {
    return this.userService.isAdmin || this.userService.isDataSourceCreator;
  }

  public filterByTags() {
    const tags = sessionStorage.getItem('activeTags') || '[]';
    if (tags.includes($localize`:@@AllTags:Todos`) || tags.includes(this.allTagsFlatValue) || tags === '[]') {
      this.publicReports  = [...this.reportMap.open];
      this.commonReports  = [...this.reportMap.common];
      this.privateReports = [...this.reportMap.private];
      this.roleReports    = [...this.reportMap.group];
    } else {
      this.publicReports  = this.checkTagsIntoReports(this.reportMap.open, tags);
      this.commonReports  = this.checkTagsIntoReports(this.reportMap.common, tags);
      this.privateReports = this.checkTagsIntoReports(this.reportMap.private, tags);
      this.roleReports    = this.checkTagsIntoReports(this.reportMap.group, tags);
    }
  }

  private checkTagsIntoReports(reports, tags) {
    return reports.filter(db => {
        const tag = db.config?.tag;

        if (tags.includes($localize`:@@NoTag:Sin Etiqueta`)) {
          return tag === null || tag === undefined || tag === '';
        }

        if (!tag || tag === '') return false;

        const tagArray = Array.isArray(tag)
          ? tag.map(t => typeof t === 'string' ? t : t.value || t.label)
          : [typeof tag === 'string' ? tag : tag.value || tag.label];

        return tagArray.some(t => tags.includes(t));
    });
  }

  private parseSearchQuery(raw: string): { title: string, author: string, datasource: string, tag: string, createdFrom: string, createdTo: string, modifiedFrom: string, modifiedTo: string } {
    const result = { title: '', author: '', datasource: '', tag: '', createdFrom: '', createdTo: '', modifiedFrom: '', modifiedTo: '' };
    const titleParts: string[] = [];
    for (const token of raw.trim().split(/\s+/)) {
      if (token.startsWith('au:')) {
        result.author = token.slice(3);
      } else if (token.startsWith('ds:')) {
        result.datasource = token.slice(3);
      } else if (token.startsWith('tag:')) {
        result.tag = token.slice(4);
      } else if (token.startsWith('cr:')) {
        const parts = token.slice(3).split('..');
        result.createdFrom = parts[0];
        result.createdTo   = parts[1] || '';
      } else if (token.startsWith('mo:')) {
        const parts = token.slice(3).split('..');
        result.modifiedFrom = parts[0];
        result.modifiedTo   = parts[1] || '';
      } else {
        titleParts.push(token);
      }
    }
    result.title = titleParts.join(' ');
    return result;
  }

  private getActiveTagBase() {
    const activeTags = sessionStorage.getItem('activeTags') || '[]';
    const hasActiveTag = !activeTags.includes($localize`:@@AllTags:Todos`) && !activeTags.includes(this.allTagsFlatValue) && activeTags !== '[]';
    return {
      open:    hasActiveTag ? this.checkTagsIntoReports(this.reportMap.open,  activeTags) : this.reportMap.open,
      common:  hasActiveTag ? this.checkTagsIntoReports(this.reportMap.common,  activeTags) : this.reportMap.common,
      private: hasActiveTag ? this.checkTagsIntoReports(this.reportMap.private, activeTags) : this.reportMap.private,
      group:   hasActiveTag ? this.checkTagsIntoReports(this.reportMap.group,   activeTags) : this.reportMap.group,
    };
  }

  private normTagArr(cfg: any): string[] {
    const t = cfg.tag;
    if (!t) return [];
    return (Array.isArray(t) ? t : [t]).map(x => typeof x === 'string' ? x : x.value || x.label || '');
  }

  public filterByTitle(event: Event) {
    const raw = (event.target as HTMLInputElement).value?.toString().trim() || '';
    this.applyTitleFilter(raw);
  }

  private applyTitleFilter(raw: string) {
    if (raw.length <= 1) {
      this.filterByTags();
      return;
    }

    const { title, author, datasource, tag, createdFrom, createdTo, modifiedFrom, modifiedTo } = this.parseSearchQuery(raw);

    const filterFn = (reports: any[]) => reports.filter(db => {
      const cfg = db.config;
      if (title      && !cfg.title?.toUpperCase().includes(title.toUpperCase())) return false;
      if (author     && !cfg.author?.toLowerCase().startsWith(author.toLowerCase())) return false;
      if (datasource && !cfg.ds?.name?.toLowerCase().includes(datasource.toLowerCase())) return false;
      if (tag        && !this.normTagArr(cfg).some(t => t.toLowerCase().includes(tag.toLowerCase()))) return false;
      if (createdFrom  && new Date(cfg.createdAt) < new Date(createdFrom)) return false;
      if (createdTo    && new Date(cfg.createdAt) > new Date(createdTo + 'T23:59:59')) return false;
      if (modifiedFrom && new Date(cfg.modifiedAt) < new Date(modifiedFrom)) return false;
      if (modifiedTo   && new Date(cfg.modifiedAt) > new Date(modifiedTo + 'T23:59:59')) return false;
      return true;
    });

    const base = this.getActiveTagBase();
    this.publicReports  = filterFn(base.open);
    this.commonReports  = filterFn(base.common);
    this.privateReports = filterFn(base.private);
    this.roleReports    = filterFn(base.group);
  }

  private reapplyFilters(): void {
    const hasAdvanced = this.advancedFilters.author || this.advancedFilters.datasource
      || this.advancedTags.length > 0
      || this.advancedGroups.length > 0
      || (this.createdRange?.length >= 1 && this.createdRange[0])
      || (this.modifiedRange?.length >= 1 && this.modifiedRange[0]);

    if (hasAdvanced) {
      this.applyAdvancedFilters(false);
      return;
    }

    if (this.searchQuery && this.searchQuery.trim().length > 1) {
      this.applyTitleFilter(this.searchQuery.trim());
      return;
    }

    this.filterByTags();
  }

  copyReport(report: any) {
    const currentUrl = window.location.href;
    const dashboardUrl = `${currentUrl.replace(/\/home\/?$/, '')}/public/${report._id}`;
    navigator.clipboard.writeText(dashboardUrl).then(() => {
      this.alertService.addSuccess($localize`:@@copyPublicLinkSuccessText:El enlace público ha sido copiado al portapapeles.`);
    });
  }

  renameReport(report: any) {
    this.isEditing = true;
    this.editingReportId = report._id;
    this.editTitle = report.config?.title || '';

    setTimeout(() => {
      const inputElement = document.querySelector<HTMLInputElement>('.edit-title-input');
      if (inputElement) { inputElement.focus(); }
    }, 0);
  }

  handleEditing(code: string, report: any) {
    switch (code) {
      case 'done':
        if (this.editTitle.trim()) {
          report.config.title = this.editTitle;

          const payload = {
            data: {
              key: 'config.title',
              newValue: report.config.title
            }
          };

          this.dashboardService.updateDashboardSpecific(report._id.toString(), payload).subscribe(
            () => {
              this.allDashboards[this.allDashboards.findIndex(d => d._id === report._id)].config.title = report.config.title;
              this.alertService.addSuccess($localize`:@@DashboardUpdatedInfo:El dashboard ha sido actualizado correctamente.`);
            },
            err => this.alertService.addError(err)
          );
        }
        break;
      case 'cancel':
        break;
    }
    this.isEditing = false;
    this.editingReportId = null;
    this.editTitle = '';
  }

  public deleteReport(report: any): void {
    let text = $localize`:@@deleteDashboardWarning:Estás a punto de borrar el informe:`;
    Swal.fire({
      title: $localize`:@@Sure:¿Estás seguro?`,
      text: `${text} ${report.config.title}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: $localize`:@@ConfirmDeleteModel:Si, ¡Eliminalo!`,
      cancelButtonText: $localize`:@@cancelarBtn:Cancelar`,
    }).then(deleted => {
      if (deleted.value) {
        this.dashboardService.deleteDashboard(report._id).subscribe(
          () => {
            this.allDashboards = this.allDashboards.filter(d => d._id !== report._id);

            // Remove the report from every reportMap column. The column keys do not match
            // config.visible ('public' column holds 'shared' reports and vice versa), so looking
            // it up by config.visible left common/public reports in reportMap and they came back
            // when loadReportTags() rebuilt the lists from it.
            for (const key of Object.keys(this.reportMap)) {
              const originalIndex = this.reportMap[key].findIndex(d => d._id === report._id);
              if (originalIndex !== -1) {
                this.reportMap[key].splice(originalIndex, 1);
              }
            }

            const listNames = ['publicReports', 'privateReports', 'roleReports', 'commonReports'];

            for (const name of listNames) {
              const list = this[name];
              if (list.some(d => d._id === report._id)) {
                this[name] = list.filter(d => d._id !== report._id);
                break;
              }
            }
            this.loadReportTags();
            this.alertService.addSuccess($localize`:@@DashboardDeletedInfo:Informe eliminado correctamente.`);
          },
          err => this.alertService.addError(err)
        );
      }
    });
  }

  public cloneReport(report: any): void {
    this.dashboardService.cloneDashboard(report._id).subscribe(
      async response => {
        if (response.ok && response.dashboard) {
          const newId = response.dashboard._id;

          await this.loadReports();

          const allReports = [
            ...this.privateReports, ...this.publicReports,
            ...this.roleReports,    ...this.commonReports
          ];
          const clonedReport = allReports.find(d => d._id === newId);
          if (clonedReport) {
            clonedReport.isNewlyCloned = true;
            setTimeout(() => {
              document.getElementById(`dashboard-${newId}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 300);
            setTimeout(() => { clonedReport.isNewlyCloned = false; }, 5000);
          }

          this.alertService.addSuccess($localize`:@@REPORTCloned:Informe clonado correctamente`);
        } else {
          throw new Error($localize`:@@InvalidServerResponse:Respuesta inválida del servidor`);
        }
      },
      error => {
        this.alertService.addError($localize`:@@CouldNotCloneReport:No se pudo clonar el informe. Por favor, inténtalo de nuevo.`);
      }
    );
  }

  handleSorting() {
    sessionStorage.setItem('homeSorting', this.sortingType);
    const compareFn = this.getSortCompareFn();
    this.publicReports = this.reportMap.open.sort(compareFn);
    this.privateReports = this.reportMap.private.sort(compareFn);
    this.roleReports = this.reportMap.group.sort(compareFn);
    this.commonReports = this.reportMap.common.sort(compareFn);
  }

  /** Comparator for the active sort dropdown selection (name / date asc / date desc). */
  private getSortCompareFn(): (a: any, b: any) => number {
    const type = this.sortingType === 'name' ? 'title' : 'modifiedAt';
    const direction = this.sortingType === 'dateDesc' ? 'desc' : 'asc';
    return (a: any, b: any) => {
      const valA = a.config[type];
      const valB = b.config[type];
      if (type === 'modifiedAt') {
        const diff = new Date(valA).getTime() - new Date(valB).getTime();
        return direction === 'asc' ? diff : -diff;
      }
      const comparison = valA.localeCompare(valB);
      return direction === 'asc' ? comparison : -comparison;
    };
  }

  toggleAdvancedFilter(event: Event) {
    event.stopPropagation();
    const opening = !this.showAdvancedFilter();
    this.showAdvancedFilter.set(opening);

    if (opening) {
      this.outsideClickSub = fromEvent<MouseEvent>(document, 'click')
        .pipe(filter(e => {
          const target = e.target as HTMLElement;
          return !target.closest('.p-datepicker') && !target.closest('.p-multiselect-panel');
        }))
        .subscribe(() => {
          this.showAdvancedFilter.set(false);
          this.outsideClickSub?.unsubscribe();
        });
    } else {
      this.outsideClickSub?.unsubscribe();
    }
  }

  applyAdvancedFilters(updateSearchBar = true) {
    const { author, datasource } = this.advancedFilters;
    const hasCreated  = this.createdRange?.length >= 1 && this.createdRange[0];
    const hasModified = this.modifiedRange?.length >= 1 && this.modifiedRange[0];
    const hasTags     = this.advancedTags.length > 0;
    const hasGroups   = this.advancedGroups.length > 0;
    const hasFilters  = author || datasource || hasCreated || hasModified || hasTags || hasGroups;

    if (!hasFilters) {
      this.filterByTags();
      return;
    }

    const filterFn = (reports: any[]) => reports.filter(db => {
      const cfg = db.config;
      if (author     && !cfg.author?.toLowerCase().includes(author.toLowerCase())) return false;
      if (datasource && !cfg.ds?.name?.toLowerCase().includes(datasource.toLowerCase())) return false;
      if (hasTags    && !this.advancedTags.some(t => {
        if (t === $localize`:@@NoTag:Sin Etiqueta`) {
          const tag = cfg.tag;
          return tag === null || tag === undefined || tag === '';
        }
        return this.normTagArr(cfg).includes(t);
      })) return false;
      if (hasCreated) {
        const created = new Date(cfg.createdAt);
        if (this.createdRange[0] && created < this.createdRange[0]) return false;
        if (this.createdRange[1] && created > this.createdRange[1]) return false;
      }
      if (hasModified) {
        const modified = new Date(cfg.modifiedAt);
        if (this.modifiedRange[0] && modified < this.modifiedRange[0]) return false;
        if (this.modifiedRange[1] && modified > this.modifiedRange[1]) return false;
      }
      return true;
    });

    // El filtro de grupo solo tiene sentido dentro de la columna "Mis grupos":
    // públicos/comunes/privados no llevan grupo asignado.
    const groupFilterFn = (reports: any[]) => filterFn(reports).filter(db => {
      if (!hasGroups) return true;
      const dbGroupIds = (db.group || []).map(g => (g?._id ?? g)?.toString());
      return this.advancedGroups.some(gid => dbGroupIds.includes(gid));
    });

    const base = this.getActiveTagBase();
    this.publicReports  = filterFn(base.open);
    this.commonReports  = filterFn(base.common);
    this.privateReports = filterFn(base.private);
    this.roleReports    = groupFilterFn(base.group);
    if (updateSearchBar) this.buildSearchQuery();
  }

  private buildSearchQuery(): void {
    const parts: string[] = [];
    if (this.advancedFilters.author)     parts.push(`au:${this.advancedFilters.author}`);
    if (this.advancedFilters.datasource) parts.push(`ds:${this.advancedFilters.datasource}`);
    this.advancedTags.forEach(t => parts.push(`tag:${t}`));
    if (this.createdRange?.length >= 1 && this.createdRange[0]) {
      const from = this.formatDateForQuery(this.createdRange[0]);
      const to   = this.createdRange[1] ? `..${this.formatDateForQuery(this.createdRange[1])}` : '';
      parts.push(`cr:${from}${to}`);
    }
    if (this.modifiedRange?.length >= 1 && this.modifiedRange[0]) {
      const from = this.formatDateForQuery(this.modifiedRange[0]);
      const to   = this.modifiedRange[1] ? `..${this.formatDateForQuery(this.modifiedRange[1])}` : '';
      parts.push(`mo:${from}${to}`);
    }
    this.searchQuery = parts.join(' ');
  }

  onCreatedDatesChange(event: { dates: Date[], range: any }) {
    this.createdRange = event.dates || [];
    this.applyAdvancedFilters();
  }

  onModifiedDatesChange(event: { dates: Date[], range: any }) {
    this.modifiedRange = event.dates || [];
    this.applyAdvancedFilters();
  }

  private formatDateForQuery(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  clearAdvancedFilters() {
    this.advancedFilters = { author: '', datasource: '' };
    this.advancedTags = [];
    this.advancedGroups = [];
    this.createdRange = [];
    this.modifiedRange = [];
    this.createdPickerConfig  = { dateRange: [], range: null, filter: null };
    this.modifiedPickerConfig = { dateRange: [], range: null, filter: null };
    this.searchQuery = '';
    this.filterByTags();
  }

  sortingReports(type: string, reports: any, direction: string) {
    const compareFn = (a: any, b: any) => {
      const valA = a.config[type];
      const valB = b.config[type];
      if (type === 'modifiedAt') {
        const dateA = new Date(valA);
        const dateB = new Date(valB);

        return direction === 'asc'
          ? dateA.getTime() - dateB.getTime()
          : dateB.getTime() - dateA.getTime();
      }

      const comparison = valA.localeCompare(valB);
      return direction === 'asc' ? comparison : -comparison;
    };

    this.publicReports = reports.open.sort(compareFn);
    this.privateReports = reports.private.sort(compareFn);
    this.roleReports = reports.group.sort(compareFn);
    this.commonReports = reports.common.sort(compareFn);
  }
}
