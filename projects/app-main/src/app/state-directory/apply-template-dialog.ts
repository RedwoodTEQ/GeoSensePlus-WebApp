import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule, MatSelectChange } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';

import { GroupTemplateHttpService } from '../api/point-group-template/point-group-template.http';

/** What the dialog hands back to the caller on Apply. */
export interface ApplyTemplateSelection {
  templateId: number;
  name: string;
  number?: number;
}

/** Optional context shown under the dialog title. */
export interface ApplyTemplateDialogData {
  groupName?: string;
}

/**
 * Hand-rolled single-model signal form (shaped for a mechanical swap to
 * Angular 22's `form()` / `[formField]`, matching `data-point-page`).
 */
interface ApplyTemplateFormModel {
  templateId: number | null;
  name: string;
  number: string;
}

const INITIAL_MODEL: ApplyTemplateFormModel = {
  templateId: null,
  name: '',
  number: '1',
};

@Component({
  selector: 'app-apply-template-dialog',
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Apply template</h2>

    <form class="dialog-form" (submit)="onSubmit($event)" novalidate>
      <mat-dialog-content class="dialog-fields">
        @if (data.groupName) {
          <p class="dialog-context">
            Applying to <b>{{ data.groupName }}</b>
          </p>
        }

        <mat-form-field appearance="outline">
          <mat-label>Template</mat-label>
          <mat-select
            name="templateId"
            required
            [value]="model().templateId"
            [errorStateMatcher]="templateErrorMatcher"
            (selectionChange)="onTemplateSelected($event)"
          >
            @if (loading()) {
              <mat-option disabled [value]="null">Loading templates…</mat-option>
            } @else if (loadError()) {
              <mat-option disabled [value]="null">{{ loadError() }}</mat-option>
            } @else {
              @if (templates(); as list) {
                @if (list.length === 0) {
                  <mat-option disabled [value]="null">No templates defined</mat-option>
                }
                @for (tpl of list; track tpl.id) {
                  <mat-option [value]="tpl.id">{{ tpl.name || 'Template #' + tpl.id }}</mat-option>
                }
              }
            }
          </mat-select>
          @if (showTemplateError()) {
            <mat-error>{{ templateError() }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Name</mat-label>
          <input
            matInput
            name="name"
            placeholder="Instance name for the applied template"
            autocomplete="off"
            required
            [value]="model().name"
            [errorStateMatcher]="nameErrorMatcher"
            (input)="setField('name', $event)"
            (blur)="markTouched('name')"
          />
          @if (showNameError()) {
            <mat-error>{{ nameError() }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>Number</mat-label>
          <input
            matInput
            name="number"
            type="number"
            min="1"
            step="1"
            [value]="model().number"
            [errorStateMatcher]="numberErrorMatcher"
            (input)="setField('number', $event)"
            (blur)="markTouched('number')"
          />
          @if (showNumberError()) {
            <mat-error>{{ numberError() }}</mat-error>
          }
          <mat-hint>Instance number passed to the server (defaults to 1)</mat-hint>
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancel()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="!isValid()">Apply</button>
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
export class ApplyTemplateDialog implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<ApplyTemplateDialog, ApplyTemplateSelection | undefined>,
  );
  private readonly api = inject(GroupTemplateHttpService);
  readonly data = inject<ApplyTemplateDialogData>(MAT_DIALOG_DATA);

  // template list state comes from the HTTP façade
  readonly templates = this.api.templates;
  readonly loading = this.api.loading;
  readonly loadError = this.api.error;

  readonly model = signal<ApplyTemplateFormModel>(INITIAL_MODEL);
  private readonly touched = signal<ReadonlySet<keyof ApplyTemplateFormModel>>(new Set());
  private readonly submitted = signal(false);

  readonly templateError = computed<string | null>(() =>
    this.model().templateId === null ? 'Select a template' : null,
  );

  readonly nameError = computed<string | null>(() => {
    const name = this.model().name.trim();
    if (!name) {
      return 'Name is required';
    }
    return null;
  });

  readonly numberError = computed<string | null>(() => {
    const raw = this.model().number.trim();
    if (!raw) {
      return null; // blank -> let the server apply its default (1)
    }
    if (!/^\d+$/.test(raw)) {
      return 'Number must be a whole number';
    }
    const n = Number(raw);
    if (n < 1) {
      return 'Number must be at least 1';
    }
    return null;
  });

  readonly isValid = computed(
    () =>
      this.templateError() === null &&
      this.nameError() === null &&
      this.numberError() === null,
  );

  readonly showTemplateError = computed(
    () => this.templateError() !== null && (this.submitted() || this.touched().has('templateId')),
  );
  readonly showNameError = computed(
    () => this.nameError() !== null && (this.submitted() || this.touched().has('name')),
  );
  readonly showNumberError = computed(
    () => this.numberError() !== null && (this.submitted() || this.touched().has('number')),
  );

  readonly templateErrorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.showTemplateError(),
  };
  readonly nameErrorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.showNameError(),
  };
  readonly numberErrorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.showNumberError(),
  };

  async ngOnInit(): Promise<void> {
    try {
      await firstValueFrom(this.api.getTemplates());
    } catch {
      // error is already surfaced through the api.error signal (loadError)
    }
  }

  onTemplateSelected(event: MatSelectChange): void {
    const templateId = typeof event.value === 'number' ? event.value : null;
    this.model.update((prev) => ({ ...prev, templateId }));
    this.markTouched('templateId');
  }

  setField(field: keyof Pick<ApplyTemplateFormModel, 'name' | 'number'>, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.model.update((prev) => ({ ...prev, [field]: value }));
  }

  markTouched(field: keyof ApplyTemplateFormModel): void {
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
    const numberRaw = current.number.trim();
    this.dialogRef.close({
      templateId: current.templateId as number,
      name: current.name.trim(),
      ...(numberRaw ? { number: Number(numberRaw) } : {}),
    });
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }
}
