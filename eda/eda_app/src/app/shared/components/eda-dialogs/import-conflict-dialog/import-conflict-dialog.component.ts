import { Component, EventEmitter, Input, OnInit, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EdaDialog2Component } from '@eda/shared/components/eda-dialogs/eda-dialog2/eda-dialog2.component';
import { ImportConflictDecision, ImportConflictType } from '@eda/services/api/import-conflict';

/**
 * Asks what to do when an imported data model or dashboard has the name of an existing one:
 * overwrite the existing element or import it with another name (asked in a second step).
 * Emits the decision, or null when the user cancels the import.
 */
@Component({
  selector: 'app-import-conflict-dialog',
  standalone: true,
  imports: [FormsModule, EdaDialog2Component],
  templateUrl: './import-conflict-dialog.component.html'
})
export class ImportConflictDialogComponent implements OnInit {
  @Input() type: ImportConflictType = 'datasource';
  /** Name of the existing element */
  @Input() name = '';
  @Output() decide = new EventEmitter<ImportConflictDecision | null>();

  public step = signal<'choose' | 'rename'>('choose');
  public newName = '';
  public header = $localize`:@@importConflictHeader:Ya existe un elemento con este nombre`;

  private decided = false;

  ngOnInit(): void {
    this.newName = `${this.name} (2)`;
  }

  get canRename(): boolean {
    const value = this.newName.trim();
    return !!value && value.toLowerCase() !== (this.name || '').trim().toLowerCase();
  }

  overwrite() {
    this.emit({ action: 'overwrite' });
  }

  askNewName() {
    this.step.set('rename');
  }

  back() {
    this.step.set('choose');
  }

  rename() {
    if (!this.canRename) return;
    this.emit({ action: 'rename', name: this.newName.trim() });
  }

  /** Closing the dialog cancels the import */
  onClose() {
    this.emit(null);
  }

  private emit(decision: ImportConflictDecision | null) {
    if (this.decided) return;
    this.decided = true;
    this.decide.emit(decision);
  }
}
