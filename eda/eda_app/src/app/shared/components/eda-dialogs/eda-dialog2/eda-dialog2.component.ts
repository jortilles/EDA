import { Component, OnInit, OnDestroy, OnChanges, SimpleChanges, Input, AfterViewInit, ViewChild, ElementRef, ChangeDetectorRef } from '@angular/core';
import { EdaDialog2 } from './eda-dialog2';
import { Dialog } from 'primeng/dialog';



import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button'; // if you use buttons inside the dialog
import { FormsModule } from '@angular/forms'; // for [(ngModel)] if you use it


@Component({
    standalone: true,
    selector: 'eda-dialog2',
    templateUrl: './eda-dialog2.component.html',
    imports: [
    DialogModule,
    ButtonModule,
    FormsModule
],
    styles: `
      ::ng-deep .p-dialog .p-dialog-footer {
        padding-bottom: 0.5rem;
      }

      :host ::ng-deep .p-dialog {
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .switch-tab-btn {
        display: flex;
        gap: 0.5rem;
        align-items: center;
        justify-content: center;
        border-radius: 0.375rem;
        padding: 0.5rem 1.25rem;
        min-width: 13vw;
        background: #ffffff;
        color: #374151;
        border: 1px solid #d1d5db;
        cursor: pointer;
        font-size: 0.875rem;
        transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
      }

      .switch-tab-btn:hover {
        background: #f3f4f6;
        border-color: #9ca3af;
        color: #111827;
      }
    `
})
export class EdaDialog2Component extends EdaDialog2 implements OnInit, OnChanges, AfterViewInit, OnDestroy {
    @ViewChild('dialogRef') dialogRef!: Dialog;
    @ViewChild('contentWrapper') contentWrapper!: ElementRef;
    @Input() overflow: string = 'hidden';
    @Input() fillContent: boolean = false;
    @Input() draggable: string;
    // Multi-step wizards (e.g. import-panel) need an intermediate "Confirmar" that
    // advances a step without closing the dialog; set to false for that step so
    // onApply() emits immediately instead of closing first.
    @Input() closeOnApply: boolean = true;


    private resizeObserver!: ResizeObserver;
    // Armed when Apply/Close is requested; fired from onDialogHidden() once
    // PrimeNG's hide animation has actually run, so its scroll-lock cleanup
    // executes and the page scrollbar is restored.
    public pendingEmit: (() => void) | null = null;
    public ifShowApply: boolean;
    public ifShowClose: boolean;
    public ifShowReset: boolean;
    public ifShowDuplicate: boolean;
    public ifShowDeleteFilter: boolean;
    public ifNoStyles: boolean;
    public ifShowNextStep: boolean;
    public ifShowSwitchRedirecction: boolean;
    public ifShowCheckExpression: boolean;

    // Automatically translated for PrimeNG
    get translatedBreakpoints(): Record<string, string> {
        const result: Record<string, string> = {};
        for (const key in this.breakpoints) {
            const pixel = this.sizeMap[key];
            if (pixel) {
                result[pixel] = this.breakpoints[key];
            }
        }
        return result;
    }

    constructor(private cd: ChangeDetectorRef) {
        super();
    }

    public ngOnInit(): void {
        this.display = true;

        this.ifShowApply = this.apply.observers.length > 0 && this.showApply;
        this.ifShowClose = this.close.observers.length > 0 && this.showClose;
        this.ifShowDuplicate = this.duplicate.observers.length > 0 && this.showDuplicate;
        this.ifShowReset = this.reset.observers.length > 0 && this.showReset;
        this.ifShowDeleteFilter = this.delete.observers.length > 0 && this.showDelete;
        this.ifNoStyles = this.notstyles.observers.length > 0 && this.showNotStyles;
        this.ifShowNextStep = this.nextstep.observers.length > 0 && this.showNextStep;
        this.ifShowSwitchRedirecction = this.switchredirecction.observers.length > 0 && this.showRedirecction;
        this.ifShowCheckExpression = this.checkexpression.observers.length > 0 && this.showCheckExpression;
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['showNextStep']) {
            this.ifShowNextStep = this.nextstep.observers.length > 0 && this.showNextStep;
        }
    }

    ngAfterViewInit(): void {
        if (this.contentWrapper?.nativeElement) {
            this.resizeObserver = new ResizeObserver(() => {
                setTimeout(() => {
                    // Something breaks when deleting a filter
                    // this.dialogRef.center();
                    this.cd.detectChanges();
                }, 1000);
            });

            this.resizeObserver.observe(this.contentWrapper.nativeElement);
        }
    }

    // Arms the emit so it fires from onDialogHidden(), confirming the close
    // animation actually ran instead of destroying the dialog mid-animation.
    public override onApply(): void {
        if (!this.closeOnApply) {
            super.onApply();
            return;
        }
        this.display = false;
        this.pendingEmit = () => super.onApply();
    }

    public override onClose(): void {
        this.display = false;
        this.pendingEmit = () => super.onClose();
    }

    public onDialogHidden(): void {
        const emit = this.pendingEmit;
        this.pendingEmit = null;
        if (emit) {
            emit();
        } else {
            // Dialog was dismissed by PrimeNG itself (Escape/mask click), not via Apply/Cerrar.
            super.onClose();
        }
    }

    public ngOnDestroy(): void {
        this.display = false;
        this.resizeObserver?.disconnect();
        // Fallback in case onHide never fired: release any armed emit so the
        // host is not left waiting, and restore the body scroll if no dialog
        // mask remains in the DOM.
        if (this.pendingEmit) {
            const emit = this.pendingEmit;
            this.pendingEmit = null;
            setTimeout(() => emit());
        }
        setTimeout(() => {
            if (document.querySelectorAll('.p-dialog-mask').length === 0) {
                document.body.classList.remove('p-overflow-hidden');
                document.body.style.removeProperty('--scrollbar-width');
            }
        });
    }

}