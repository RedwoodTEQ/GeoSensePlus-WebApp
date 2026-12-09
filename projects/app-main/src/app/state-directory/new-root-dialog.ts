import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

/** What the dialog hands back to the caller on Create. */
export interface NewRootSelection {
  name: string;
}

/** Optional context shown under the dialog title. */
export interface NewRootDialogData {
  groupName?: string;
}

/**
 * Hand-rolled single-model signal form (shaped for a mechanical swap to
 * Angular 22's `form()` / `[formField]`, matching the other dialogs).
 */
interface NewRootFormModel {
  name: string;
}

@Component({
  selector: 'app-new-root-dialog',
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>New root</h2>

    <form class="dialog-form" (submit)="onSubmit($event)" novalidate>
      <mat-dialog-content class="dialog-fields">
        <mat-form-field appearance="outline">
          <mat-label>Root name</mat-label>
          <input
            matInput
            name="name"
            placeholder="Name for the new root group"
            autocomplete="off"
            required
            [value]="model().name"
            [errorStateMatcher]="nameErrorMatcher"
            (input)="onNameInput($event)"
            (blur)="markTouched('name')"
          />
          @if (showNameError()) {
            <mat-error>{{ nameError() }}</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancel()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="!isValid()">Create</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .dialog-fields {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: min(400px, 80vw);
      padding-top: 8px;
    }

    .dialog-context {
      margin: 0 0 4px;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }

    mat-form-field {
      width: 100%;
    }
  `,
})
export class NewRootDialog {
  private readonly dialogRef = inject(
    MatDialogRef<NewRootDialog, NewRootSelection | undefined>,
  );
  readonly data = inject<NewRootDialogData>(MAT_DIALOG_DATA);

  readonly model = signal<NewRootFormModel>({ name: '' });
  private readonly touched = signal<ReadonlySet<keyof NewRootFormModel>>(new Set());
  private readonly submitted = signal(false);

  readonly nameError = computed<string | null>(() => {
    const name = this.model().name.trim();
    if (!name) {
      return 'Name is required';
    }
    return null;
  });

  readonly isValid = computed(() => this.nameError() === null);

  readonly showNameError = computed(
    () => this.nameError() !== null && (this.submitted() || this.touched().has('name')),
  );

  readonly nameErrorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.showNameError(),
  };

  onNameInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.model.update((prev) => ({ ...prev, name: value }));
  }

  markTouched(field: keyof NewRootFormModel): void {
    this.touched.update((prev) => {
      const next = new Set(prev);
      next.add(field);
      return next;
    });
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    this.submitted.set(true);
    if (!this.isValid()) {
      return;
    }

    this.dialogRef.close({ name: this.model().name.trim() });
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }
}
