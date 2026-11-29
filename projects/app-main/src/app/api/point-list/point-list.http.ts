import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError, tap, throwError } from 'rxjs';

import { BASE_PATH, Configuration, DataPoint, PointGroupsService } from '../openapi/generated';

/**
 * Façade over the generated OpenAPI `PointGroupsService` for the
 * data-point listing endpoint.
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
export class PointListHttpService {
  private readonly pointGroupsApi = inject(PointGroupsService);
  private readonly configuration = inject(Configuration, { optional: true });
  private readonly basePathToken = inject(BASE_PATH, { optional: true });

  // Signals for reactive state management
  private readonly _points = signal<DataPoint[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  // Public computed signals
  readonly points = this._points.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly hasError = computed(() => this._error() !== null);

  /**
   * List the data points that live directly under a group.
   * GET /api/point-groups/{id}/points
   *
   * The group tree endpoint [JsonIgnore]s data points, so the right pane
   * fetches them per group with this call.
   */
  getPoints(groupId: number): Observable<DataPoint[]> {
    this._loading.set(true);
    this._error.set(null);

    return this.pointGroupsApi.apiPointGroupsIdPointsGet({ id: groupId }).pipe(
      tap(points => {
        this._points.set(points ?? []);
        this._loading.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to load points');
        return throwError(() => error);
      })
    );
  }

  /**
   * Clear current state (used for error recovery)
   */
  clearState() {
    this._points.set([]);
    this._error.set(null);
    this._loading.set(false);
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
