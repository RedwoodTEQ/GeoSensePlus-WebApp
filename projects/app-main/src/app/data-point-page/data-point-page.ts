import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { firstValueFrom } from 'rxjs';

import { DataPointChanges, DataPointHttpService } from '../api/data-point/data-point.http';
import { DataPointResponse, DataPointValueType } from '../api/openapi/generated';

/**
 * Editable subset of a data point — deliberately kept in a single model
 * signal with the same shape that Angular 22's signal-forms `form()` wraps,
 * so the eventual swap to `form()` / `[formField]` stays mechanical.
 *
 * `value` is the point's value as text ('' when it has none): what the
 * number and text inputs hold, or 'true' / 'false' for a boolean point.
 */
interface PointFormModel {
  name: string;
  description: string;
  value: string;
}

const EMPTY_MODEL: PointFormModel = { name: '', description: '', value: '' };

@Component({
  selector: 'app-data-point-page',
  imports: [ RouterLink, DatePipe, MatFormFieldModule, MatInputModule, MatButtonModule, MatSlideToggleModule ],
  templateUrl: './data-point-page.html',
  styleUrl: './data-point-page.scss'
})
export class DataPointPage {
  private readonly api = inject(DataPointHttpService);

  /** route parameter (:id) — arrives as a string */
  readonly id = input.required<string>();
  readonly pointId = computed(() => Number(this.id()));

  // state comes from the HTTP façade
  readonly point = this.api.point;
  readonly loading = this.api.loading;
  readonly saving = this.api.saving;
  readonly error = this.api.error;
  readonly hasError = this.api.hasError;

  // form state
  readonly pointModel = signal<PointFormModel>(EMPTY_MODEL);

  /** last loaded/saved values — the baseline `dirty` compares against */
  private readonly savedModel = signal<PointFormModel>(EMPTY_MODEL);

  readonly dirty = computed(() => {
    const model = this.pointModel();
    const saved = this.savedModel();
    return (
      model.name !== saved.name ||
      model.description !== saved.description ||
      model.value !== saved.value
    );
  });

  /** the generated string enum, so the template can @switch on its members */
  protected readonly valueTypes = DataPointValueType;

  /** the loaded point's value type; it never changes, so it is read-only */
  readonly valueType = computed(() => this.point()?.valueType ?? DataPointValueType.Numeric);

  /** whether the value edit differs from the last loaded/saved one */
  private readonly valueDirty = computed(() => this.pointModel().value !== this.savedModel().value);

  /**
   * A numeric value edit that cannot be saved: not a number, or cleared —
   * the server can only overwrite a value, never clear it.
   */
  readonly valueInvalid = computed(() => {
    if (this.valueType() !== DataPointValueType.Numeric || !this.valueDirty()) return false;
    const text = this.pointModel().value.trim();
    return text === '' || Number.isNaN(Number(text));
  });

  constructor() {
    // (re)load whenever the routed id changes
    effect(() => {
      const pointId = this.pointId();
      void this.loadPoint(pointId);
    });
  }

  async loadPoint(pointId: number): Promise<void> {
    try {
      const point = await firstValueFrom(this.api.getPoint(pointId));
      this.syncForm(point);
    } catch {
      // error is already surfaced through the api.error signal
    }
  }

  /** Push an edited field from a template input event into the model. */
  setField(field: keyof PointFormModel, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.pointModel.update(model => ({ ...model, [field]: value }));
  }

  /** Push the boolean toggle's state into the model. */
  setValue(value: 'true' | 'false'): void {
    this.pointModel.update(model => ({ ...model, value }));
  }

  async save(): Promise<void> {
    if (!this.dirty() || this.saving() || this.valueInvalid()) return;

    const model = this.pointModel();
    const changes: DataPointChanges = { name: model.name, description: model.description };

    // only a changed value is sent, typed by the point's value type
    if (this.valueDirty()) {
      switch (this.valueType()) {
        case DataPointValueType.Numeric:
          changes.scalarValue = Number(model.value);
          break;
        case DataPointValueType.String:
          changes.stringValue = model.value;
          break;
        case DataPointValueType.Boolean:
          changes.booleanValue = model.value === 'true';
          break;
      }
    }

    try {
      const point = await firstValueFrom(this.api.updatePoint(this.pointId(), changes));
      this.syncForm(point);
    } catch {
      // error is already surfaced through the api.error signal
    }
  }

  /** Discard edits and return to the last loaded/saved values. */
  reset(): void {
    this.pointModel.set(this.savedModel());
  }

  private syncForm(point: DataPointResponse): void {
    const model: PointFormModel = {
      name: point.name ?? '',
      description: point.description ?? '',
      value: point.value ?? '',
    };
    this.pointModel.set(model);
    this.savedModel.set(model);
  }
}
