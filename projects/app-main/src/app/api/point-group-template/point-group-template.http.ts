import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, tap, throwError } from 'rxjs';

import { PointGroupTemplate, PointGroupTemplatesService } from '../openapi/generated';

/**
 * Normalized application-side view of a point group template.
 *
 * The generated `PointGroupTemplate.id` is typed with an OpenAPI
 * schema-collision wart (`ApiInfluxMetricUnitRangeGetRangeParameter`, an
 * empty interface) — the façade coerces it to a number and isolates that
 * quirk here, same idea as `toPortNumber` in the MQTT façade.
 */
export interface GroupTemplate {
  id: number;
  name: string;
  description: string;
  /** jsonb definition payload — opaque to the UI beyond JSON editing. */
  definition: unknown;
  createdAt: string | null;
  updatedAt: string | null;
}

/** Editable subset of a template — becomes the PUT request body. */
export interface GroupTemplateChanges {
  name: string;
  description: string;
  /**
   * Parsed definition. `undefined` omits the field from the request (used
   * when the editor text is empty, i.e. the template had no definition).
   */
  definition?: unknown;
}

function toId(raw: PointGroupTemplate['id']): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function normalizeTemplate(raw: PointGroupTemplate): GroupTemplate {
  return {
    id: toId(raw.id),
    name: raw.name ?? '',
    description: raw.description ?? '',
    definition: raw.definition ?? null,
    createdAt: raw.createdAt ?? null,
    updatedAt: raw.updatedAt ?? null,
  };
}

/**
 * Façade over the generated OpenAPI `PointGroupTemplatesService`.
 *
 * Centralizes signal-based list/detail/loading/error state for the group
 * template pages, mirroring `DataPointHttpService` / `MqttHttpService`.
 */
@Injectable({
  providedIn: 'root',
})
export class GroupTemplateHttpService {
  private readonly templatesApi = inject(PointGroupTemplatesService);

  private readonly _templates = signal<GroupTemplate[] | null>(null);
  private readonly _template = signal<GroupTemplate | null>(null);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _deleting = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _lastUpdated = signal<Date | null>(null);

  readonly templates = this._templates.asReadonly();
  readonly template = this._template.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly deleting = this._deleting.asReadonly();
  readonly error = this._error.asReadonly();
  readonly hasError = computed(() => this._error() !== null);
  readonly lastUpdated = this._lastUpdated.asReadonly();

  /**
   * Fetch all point group templates.
   * GET /api/point-group-templates
   */
  getTemplates(): Observable<GroupTemplate[]> {
    this._loading.set(true);
    this._error.set(null);

    return this.templatesApi.apiPointGroupTemplatesGet().pipe(
      map((list) => (list ?? []).map(normalizeTemplate)),
      tap((templates) => {
        this._templates.set(templates);
        this._lastUpdated.set(new Date());
        this._loading.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to load group templates');
        return throwError(() => error);
      }),
    );
  }

  /**
   * Fetch a single point group template.
   * GET /api/point-group-templates/{id}
   */
  getTemplate(id: number): Observable<GroupTemplate> {
    this._loading.set(true);
    this._error.set(null);

    return this.templatesApi.apiPointGroupTemplatesIdGet({ id }).pipe(
      map(normalizeTemplate),
      tap((template) => {
        this._template.set(template);
        this._loading.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to load group template');
        return throwError(() => error);
      }),
    );
  }

  /**
   * Update a template's editable fields.
   * PUT /api/point-group-templates/{id}
   */
  updateTemplate(id: number, changes: GroupTemplateChanges): Observable<GroupTemplate> {
    this._saving.set(true);
    this._error.set(null);

    return this.templatesApi
      .apiPointGroupTemplatesIdPut({
        id,
        updateTemplateRequest: {
          name: changes.name,
          description: changes.description,
          ...(changes.definition !== undefined ? { definition: changes.definition } : {}),
        },
      })
      .pipe(
        map(normalizeTemplate),
        tap((template) => {
          this._template.set(template);
          this._saving.set(false);
        }),
        catchError((error: HttpErrorResponse) => {
          this.handleError(error, 'Failed to save group template');
          return throwError(() => error);
        }),
      );
  }

  /**
   * Delete a point group template.
   * DELETE /api/point-group-templates/{id}
   */
  deleteTemplate(id: number): Observable<void> {
    this._deleting.set(true);
    this._error.set(null);

    return this.templatesApi.apiPointGroupTemplatesIdDelete({ id }).pipe(
      map(() => undefined),
      tap(() => {
        this._deleting.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this._deleting.set(false);
        this.handleError(error, `Failed to delete group template ${id}`);
        return throwError(() => error);
      }),
    );
  }

  clearError(): void {
    this._error.set(null);
  }

  clearState(): void {
    this._templates.set(null);
    this._template.set(null);
    this._loading.set(false);
    this._saving.set(false);
    this._deleting.set(false);
    this._error.set(null);
    this._lastUpdated.set(null);
  }

  private handleError(error: HttpErrorResponse, message: string): void {
    this._loading.set(false);
    this._saving.set(false);
    this._deleting.set(false);

    let errorMessage = message;

    if (error.error instanceof ErrorEvent) {
      errorMessage = `${message}: ${error.error.message}`;
    } else if (error.status === 0) {
      errorMessage = 'Network error: Unable to connect to the server';
    } else {
      const serverDetail =
        (typeof error.error === 'string' && error.error.trim()) ||
        error.error?.detail ||
        error.error?.message ||
        error.error?.title ||
        error.message;

      if (error.status >= 500) {
        errorMessage = `Server error (${error.status}): ${serverDetail}`;
      } else {
        errorMessage = `${message}: ${serverDetail}`;
      }
    }

    this._error.set(errorMessage);
    console.error('HTTP Error:', errorMessage, error);
  }
}
