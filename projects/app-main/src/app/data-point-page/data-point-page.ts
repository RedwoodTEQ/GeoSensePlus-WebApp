import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, JsonPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';

import { DataPointHttpService } from '../api/data-point/data-point.http';
import { DataPoint } from '../api/openapi/generated';

/**
 * Editable subset of a data point — deliberately kept in a single model
 * signal with the same shape that Angular 22's signal-forms `form()` wraps,
 * so the eventual swap to `form()` / `[formField]` stays mechanical.
 */
interface PointFormModel {
  name: string;
  description: string;
}

const EMPTY_MODEL: PointFormModel = { name: '', description: '' };

@Component({
  selector: 'app-data-point-page',
  imports: [ RouterLink, DatePipe, JsonPipe, MatFormFieldModule, MatInputModule, MatButtonModule ],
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
    return model.name !== saved.name || model.description !== saved.description;
  });

  /** comma-separated names of the point's data channels, for the read-only section */
  readonly dataChannelNames = computed(
    () => this.point()?.dataChannels?.map(c => c.name).filter(n => !!n).join(', ') ?? ''
  );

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

  async save(): Promise<void> {
    if (!this.dirty() || this.saving()) return;

    try {
      const point = await firstValueFrom(this.api.updatePoint(this.pointId(), this.pointModel()));
      this.syncForm(point);
    } catch {
      // error is already surfaced through the api.error signal
    }
  }

  /** Discard edits and return to the last loaded/saved values. */
  reset(): void {
    this.pointModel.set(this.savedModel());
  }

  private syncForm(point: DataPoint): void {
    const model: PointFormModel = {
      name: point.name ?? '',
      description: point.description ?? ''
    };
    this.pointModel.set(model);
    this.savedModel.set(model);
  }
}
