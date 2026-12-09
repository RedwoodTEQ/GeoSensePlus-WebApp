import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError, tap, throwError } from 'rxjs';

import { PointUpdate } from '../data-point-updates/data-point-updates.hub';
import { BASE_PATH, Configuration, DataPointResponse, DataPointsService, PointGroupsService } from '../openapi/generated';

/**
 * Overlay one pushed update onto the loaded list. Returns the same array
 * (no re-render) when nothing on screen changes.
 *
 * Identification follows the hub contract: a present `pointId` matches by
 * id; an absent one (MQTT-originated update) matches by `(groupId,
 * pointName)`, which is unique on the server.
 */
function patchPoint(points: DataPointResponse[], update: PointUpdate): DataPointResponse[] {
  const index = points.findIndex((point) =>
    typeof update.pointId === 'number'
      ? point.id === update.pointId
      : point.parentId === update.groupId && point.name === update.pointName,
  );
  const current = points[index];
  if (!current) return points; // not in the listed group

  // The server re-notifies same-value writes: skip what is already shown.
  // An MQTT-originated push carries the payload's text, which can differ
  // cosmetically from the stored display text ("007" vs "7") — such a
  // re-notification then re-renders the same visible value, which is all.
  if (current.value === update.value && current.updatedAt === update.updatedAt) {
    return points;
  }

  const patched = points.slice();
  patched[index] = { ...current, value: update.value, updatedAt: update.updatedAt };
  return patched;
}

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
  private readonly dataPointsApi = inject(DataPointsService);
  private readonly configuration = inject(Configuration, { optional: true });
  private readonly basePathToken = inject(BASE_PATH, { optional: true });

  // Signals for reactive state management
  private readonly _points = signal<DataPointResponse[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  // updates the hub pushed while a load was in flight; applied once it lands
  private readonly pendingUpdates: PointUpdate[] = [];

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
  getPoints(groupId: number): Observable<DataPointResponse[]> {
    this._loading.set(true);
    this._error.set(null);

    return this.pointGroupsApi.apiPointGroupsIdPointsGet({ id: groupId }).pipe(
      tap(points => {
        this._points.set(points ?? []);
        this._loading.set(false);
        // the snapshot may predate these writes: replay them on top of it
        this.flushPendingUpdates();
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to load points');
        return throwError(() => error);
      })
    );
  }

  /**
   * The point's full path from its group root (e.g. "site/area/line/temp").
   * GET /api/data-points/{id}/path
   *
   * Errors are only logged, not set on the list-level error signal: this
   * call serves the copy-path context menu, and failing it must not blank
   * out the point table.
   */
  getPointPath(id: number): Observable<string> {
    return this.dataPointsApi.apiDataPointsIdPathGet({ id }).pipe(
      catchError((error: HttpErrorResponse) => {
        console.error('HTTP Error: Failed to load point path', error);
        return throwError(() => error);
      }),
    );
  }

  /**
   * Apply a value the data-points hub pushed live (see
   * `DataPointUpdatesHubService.updates$`) to the loaded list.
   *
   * Updates for points that are not in the list are ignored. While a load
   * is in flight they are held back and replayed afterwards, in order —
   * otherwise a write that landed between the server's read and the
   * response would be overwritten by the older snapshot.
   */
  applyUpdate(update: PointUpdate): void {
    if (this._loading()) {
      this.pendingUpdates.push(update);
      return;
    }
    this._points.update(points => patchPoint(points, update));
  }

  /**
   * Clear current state (used for error recovery)
   */
  clearState() {
    this._points.set([]);
    this._error.set(null);
    this._loading.set(false);
    this.pendingUpdates.length = 0;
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
    // the previous list stays on screen: it still deserves the queued writes
    this.flushPendingUpdates();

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

  private flushPendingUpdates(): void {
    // splice first: applyUpdate() takes the direct path once loading is off
    const queued = this.pendingUpdates.splice(0);
    for (const update of queued) this.applyUpdate(update);
  }
}
