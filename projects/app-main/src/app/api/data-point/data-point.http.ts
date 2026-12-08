import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError, tap, throwError } from 'rxjs';

import { BASE_PATH, Configuration, CreatePointRequest, DataPointResponse, DataPointValueType, DataPointsService } from '../openapi/generated';

/**
 * The editable subset of a data point's fields. The value is sent typed by
 * the point's value type — exactly one of the three value fields, and none
 * of them to keep the value unchanged.
 */
export interface DataPointChanges {
  name: string;
  description: string;
  scalarValue?: number;
  stringValue?: string;
  booleanValue?: boolean;
}

/**
 * Façade over the generated OpenAPI `DataPointsService` for the
 * single-data-point endpoints.
 *
 * Mocking vs. the real server is decided at the network level: the
 * `useMocks` flag in `environments/environment.ts` starts the MSW worker
 * (see `main.ts`), which intercepts these same URLs. With mocking off the
 * requests fall through the dev-server proxy to the .NET backend — this
 * service never branches on the flag.
 */
@Injectable({
  providedIn: 'root'
})
export class DataPointHttpService {
  private readonly dataPointsApi = inject(DataPointsService);
  private readonly configuration = inject(Configuration, { optional: true });
  private readonly basePathToken = inject(BASE_PATH, { optional: true });

  // Signals for reactive state management
  private readonly _point = signal<DataPointResponse | null>(null);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);

  // Public computed signals
  readonly point = this._point.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly saving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();
  readonly hasError = computed(() => this._error() !== null);

  /**
   * Fetch a single data point.
   * GET /api/data-points/{id}
   */
  getPoint(id: number): Observable<DataPointResponse> {
    this._loading.set(true);
    this._error.set(null);

    return this.dataPointsApi.apiDataPointsIdGet({ id }).pipe(
      tap(point => {
        this._point.set(point);
        this._loading.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to load point');
        return throwError(() => error);
      })
    );
  }

  /**
   * Update a data point's editable fields.
   * PUT /api/data-points/{id}
   *
   * A value field is only sent when the caller provides one: the server
   * applies only provided values and cannot clear a value.
   */
  updatePoint(id: number, changes: DataPointChanges): Observable<DataPointResponse> {
    this._saving.set(true);
    this._error.set(null);

    return this.dataPointsApi.apiDataPointsIdPut({
      id,
      updatePointRequest: {
        name: changes.name,
        description: changes.description,
        ...(changes.scalarValue !== undefined && { scalarValue: changes.scalarValue }),
        ...(changes.stringValue !== undefined && { stringValue: changes.stringValue }),
        ...(changes.booleanValue !== undefined && { booleanValue: changes.booleanValue }),
      },
    }).pipe(
      tap(point => {
        this._point.set(point);
        this._saving.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to save point');
        return throwError(() => error);
      })
    );
  }

  /**
   * Create a data point in group `groupId` with `name` and `valueType` (no
   * initial value); the server answers with the created point (including
   * its server-assigned id).
   * POST /api/data-points
   */
  createPoint(groupId: number, name: string, valueType: DataPointValueType): Observable<DataPointResponse> {
    this._saving.set(true);
    this._error.set(null);

    const createPointRequest: CreatePointRequest = { name, groupId, valueType };
    return this.dataPointsApi.apiDataPointsPost({ createPointRequest }).pipe(
      tap(point => {
        this._point.set(point);
        this._saving.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to create point');
        return throwError(() => error);
      })
    );
  }

  /**
   * Clear current state (used for error recovery)
   */
  clearState() {
    this._point.set(null);
    this._error.set(null);
    this._loading.set(false);
    this._saving.set(false);
  }

  /**
   * Clear error state
   */
  clearError() {
    this._error.set(null);
  }

  /**
   * Centralized error handling
   */
  private handleError(error: HttpErrorResponse, message: string) {
    this._loading.set(false);
    this._saving.set(false);

    let errorMessage = message;

    if (error.error instanceof ErrorEvent) {
      // Client-side error
      errorMessage = `${message}: ${error.error.message}`;
    } else {
      // Server-side error
      errorMessage = `${message}: ${error.message}`;

      if (error.status === 0) {
        errorMessage = 'Network error: Unable to connect to the server';
      } else if (error.status >= 400 && error.status < 500) {
        errorMessage = `Client error: ${error.error?.message || error.message}`;
      } else if (error.status >= 500) {
        errorMessage = `Server error: ${error.error?.message || error.message}`;
      }
    }

    this._error.set(errorMessage);
    console.error('HTTP Error:', errorMessage, error);
  }
}
