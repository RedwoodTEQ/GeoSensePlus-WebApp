import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { DataPointValueType } from '../api/openapi/generated';

/** What the dialog hands back to the caller on Add. */
export interface AddPointSelection {
  name: string;
  valueType: DataPointValueType;
}

/** Optional context shown under the dialog title. */
export interface AddPointDialogData {
  groupName?: string;
}

/**
 * Hand-rolled single-model signal form (shaped for a mechanical swap to
 * Angular 22's `form()` / `[formField]`, matching `apply-template-dialog`).
 */
interface AddPointFormModel {
  name: string;
  valueType: DataPointValueType;
}

const INITIAL_MODEL: AddPointFormModel = {
  name: '',
  valueType: DataPointValueType.Numeric,
};

/** The three value types the server accepts, with labels for the select. */
const VALUE_TYPE_OPTIONS: ReadonlyArray<{ value: DataPointValueType; label: string }> = [
  { value: DataPointValueType.Numeric, label: 'Numeric' },
  { value: DataPointValueType.String, label: 'String' },
  { value: DataPointValueType.Boolean, label: 'Boolean' },
];

@Component({
  selector: 'app-add-point-dialog',
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Add point</h2>

    <form class="dialog-form" (submit)="onSubmit($event)" novalidate>
      <mat-dialog-content class="dialog-fields">
        @if (data.groupName) {
          <p class="dialog-context">
            Adding to <b>{{ data.groupName }}</b>
          </p>
        }

        <mat-form-field appearance="outline">
          <mat-label>Name</mat-label>
          <input
            matInput
            name="name"
            placeholder="Point name"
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

        <mat-form-field appearance="outline">
          <mat-label>Value type</mat-label>
          <mat-select
            name="valueType"
            required
            [value]="model().valueType"
            (selectionChange)="onValueTypeSelected($event.value)"
          >
            @for (option of valueTypeOptions; track option.value) {
              <mat-option [value]="option.value">{{ option.label }}</mat-option>
            }
          </mat-select>
          <mat-hint>How the point's values are interpreted</mat-hint>
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancel()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="!isValid()">Add</button>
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
export class AddPointDialog {
  private readonly dialogRef = inject(
    MatDialogRef<AddPointDialog, AddPointSelection | undefined>,
  );
  readonly data = inject<AddPointDialogData>(MAT_DIALOG_DATA);

  readonly valueTypeOptions = VALUE_TYPE_OPTIONS;

  readonly model = signal<AddPointFormModel>(INITIAL_MODEL);
  private readonly touched = signal<ReadonlySet<keyof AddPointFormModel>>(new Set());
  private readonly submitted = signal(false);

  readonly nameError = computed<string | null>(() => {
    const name = this.model().name.trim();
    if (!name) {
      return 'Name is required';
    }
    return null;
  });

  // the select is pre-filled and offers no empty option: never invalid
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

  onValueTypeSelected(valueType: DataPointValueType): void {
    this.model.update((prev) => ({ ...prev, valueType }));
  }

  markTouched(field: keyof AddPointFormModel): void {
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

    const current = this.model();
    this.dialogRef.close({
      name: current.name.trim(),
      valueType: current.valueType,
    });
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }
}
