import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError, tap, throwError } from 'rxjs';

import { AddGroupRequest, ApplyTemplateRequest, BASE_PATH, Configuration, PointGroup, PointGroupSubscription, PointGroupTemplate, PointGroupsService, SaveAsTemplateRequest, UpdateGroupRequest } from '../openapi/generated';

/**
 * Façade over the generated OpenAPI `PointGroupsService`.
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
export class StateDirectoryHttpService {
  private readonly pointGroupsApi = inject(PointGroupsService);
  private readonly httpClient = inject(HttpClient);
  private readonly configuration = inject(Configuration, { optional: true });
  private readonly basePathToken = inject(BASE_PATH, { optional: true });

  // Signals for reactive state management
  private readonly _trees = signal<PointGroup[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  // Public computed signals
  readonly trees = this._trees.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly hasError = computed(() => this._error() !== null);

  /**
   * Get group trees.
   * GET /api/point-groups/{id} — or GET /api/point-groups when id is null.
   *
   * With an id the server answers with a single-element array holding that
   * group's nested tree; with null the id segment is omitted and every
   * root group tree is returned (the forest). The payload carries groups
   * only — the server [JsonIgnore]s data points on group-tree requests;
   * they live behind /api/data-points.
   *
   * The generated client cannot make the omitted-id call — Swashbuckle
   * documents the backend's optional `{id?}` route parameter as required,
   * so `apiPointGroupsIdGet` throws on null — hence the raw HttpClient
   * fallback on the same base path.
   */
  getGroupTree(id: number | null): Observable<PointGroup[]> {
    this._loading.set(true);
    this._error.set(null);

    const request$: Observable<PointGroup[]> = id === null
      ? this.httpClient.get<PointGroup[]>(`${this.basePath}/api/point-groups`)
      : this.pointGroupsApi.apiPointGroupsIdGet({ id });

    return request$.pipe(
      tap(trees => {
        this._trees.set(trees ?? []);
        this._loading.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to load group trees');
        return throwError(() => error);
      })
    );
  }

  /** Base path resolved like the generated services resolve theirs. */
  private get basePath(): string {
    return this.configuration?.basePath ?? this.basePathToken ?? '';
  }

  /**
   * Create a child group under `parentId`; the server responds with the
   * created group (including its server-assigned id).
   * POST /api/point-groups
   */
  addGroup(request: AddGroupRequest): Observable<PointGroup> {
    this._loading.set(true);
    this._error.set(null);

    return this.pointGroupsApi.apiPointGroupsPost({ addGroupRequest: request }).pipe(
      tap(() => {
        this._loading.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to add group');
        return throwError(() => error);
      })
    );
  }

  /**
   * The group's full path from its root (e.g. "site/area/line").
   * GET /api/point-groups/{id}/path
   */
  getGroupPath(id: number): Observable<string> {
    this._error.set(null);

    return this.pointGroupsApi.apiPointGroupsIdPathGet({ id }).pipe(
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to load group path');
        return throwError(() => error);
      })
    );
  }

  /**
   * Subscribe to the group's value updates; the server answers with the
   * subscription's MQTT topic and the outbound client ids carrying it.
   * POST /api/point-groups/{id}/subscribe
   */
  subscribeToGroup(id: number): Observable<PointGroupSubscription> {
    this._error.set(null);

    return this.pointGroupsApi.apiPointGroupsIdSubscribePost({ id }).pipe(
      catchError((error: HttpErrorResponse) => {
        this.handleError(error, 'Failed to subscribe to group');
        return throwError(() => error);
      })
    );
  }

  /**
   * Apply a point group template to the group; the server answers with the
   * resulting point groups.
   * POST /api/point-groups/{id}/apply-template
   */
  applyTemplate(id: number, request: ApplyTemplateRequest): Observable<PointGroup[]> {
    this._error.set(null);

    return this.pointGroupsApi
      .apiPointGroupsIdApplyTemplatePost({ id, applyTemplateRequest: request })
      .pipe(
        catchError((error: HttpErrorResponse) => {
          this.handleError(error, 'Failed to apply template');
          return throwError(() => error);
        }),
      );
  }

  /**
   * Save the group as a point-group template named `request.name`; the
   * server answers with the created template.
   * POST /api/point-groups/{id}/save-as-template
   */
  saveAsTemplate(id: number, request: SaveAsTemplateRequest): Observable<PointGroupTemplate> {
    this._error.set(null);

    return this.pointGroupsApi
      .apiPointGroupsIdSaveAsTemplatePost({ id, saveAsTemplateRequest: request })
      .pipe(
        catchError((error: HttpErrorResponse) => {
          this.handleError(error, 'Failed to save group as template');
          return throwError(() => error);
        }),
      );
  }

  /**
   * Delete the group; with `deleteWithChildren` its whole sub-tree is
   * removed too (`cascade=true`: physically, not soft-delete).
   * DELETE /api/point-groups/{id}
   */
  deleteGroup(id: number, deleteWithChildren: boolean): Observable<any> {
    this._error.set(null);

    return this.pointGroupsApi
      .apiPointGroupsIdDelete({ id, deleteWithChildren, cascade: true })
      .pipe(
        catchError((error: HttpErrorResponse) => {
          this.handleError(error, 'Failed to delete group');
          return throwError(() => error);
        }),
      );
  }

  /**
   * Rename the group; the server answers with the updated group. The
   * request carries the new `name` and `description: null` — the backend
   * preserves the stored description when it receives null.
   * PUT /api/point-groups/{id}
   */
  updateGroup(id: number, request: UpdateGroupRequest): Observable<PointGroup> {
    this._error.set(null);

    return this.pointGroupsApi
      .apiPointGroupsIdPut({ id, updateGroupRequest: request })
      .pipe(
        catchError((error: HttpErrorResponse) => {
          this.handleError(error, 'Failed to update group');
          return throwError(() => error);
        }),
      );
  }

  /**
   * Clear current state (used for error recovery)
   */
  clearState() {
    this._trees.set([]);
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
