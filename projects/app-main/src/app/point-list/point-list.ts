import { Component, effect, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CdkMenuModule } from '@angular/cdk/menu';
import { MatTableModule } from '@angular/material/table';
import { MatSnackBar } from '@angular/material/snack-bar';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { ContextMenuItem, CdkContextMenu1 } from '@geosense-plus/lib-ui';
import { DataPointResponse } from '../api/openapi/generated';
import { DataPointUpdatesHubService } from '../api/data-point-updates/data-point-updates.hub';
import { PointListHttpService } from '../api/point-list/point-list.http';

type PointMenuAction = 'copy-path';

@Component({
  selector: 'app-point-list',
  imports: [ MatTableModule, CdkMenuModule, CdkContextMenu1, DatePipe, RouterLink ],
  templateUrl: './point-list.html',
  styleUrl: './point-list.scss',
})
export class PointList {
  private readonly api = inject(PointListHttpService);
  private readonly hub = inject(DataPointUpdatesHubService);
  private readonly snackBar = inject(MatSnackBar);

  /** id of the tree node (point group) whose points should be listed */
  readonly groupId = input.required<number>();

  /**
   * Incremented by the parent whenever the points changed server-side
   * without the group changing (e.g. after applying a template) — bumping
   * it re-runs the load below.
   */
  readonly reloadTick = input(0);

  // state comes from the HTTP façade; loading follows the latest request
  readonly points = this.api.points;
  readonly loading = this.api.loading;
  readonly error = this.api.error;
  readonly hasError = this.api.hasError;

  readonly displayedColumns = ['id', 'name', 'description', 'valueType', 'value', 'createdAt', 'updatedAt'];

  // --- point-row context menu (right click -> Copy path) ---

  readonly contextMenuItems: ContextMenuItem<PointMenuAction>[] = [
    { action: 'copy-path', label: 'Copy path' },
  ];

  /** the row that was right-clicked last; the copy target */
  private targetPoint: DataPointResponse | null = null;

  /**
   * The CDK context-menu trigger (cdkContextMenuTriggerFor) on the rows opens
   * the menu at the cursor and keeps it inside the viewport; this only
   * records which point it was opened for. It runs before the menu content
   * is rendered. (The row is captured through this event, not
   * cdkContextMenuTriggerData: the CDK trigger builds its TemplatePortal once
   * and reuses it, so that context is not refreshed on later opens.) Never
   * cleared on close: re-right-clicking the same row only repositions the
   * menu and does not re-emit the opened event.
   */
  onContextMenuOpened(row: DataPointResponse): void {
    this.targetPoint = row;
  }

  /** callback for the shared menu (a bare method reference would lose `this`) */
  readonly menuPicked = (action: PointMenuAction) => this.onMenuAction(action);

  onMenuAction(action: PointMenuAction): void {
    if (action === 'copy-path') void this.copyPath();
  }

  /** Fetch the targeted point's path and put it on the clipboard. */
  async copyPath(): Promise<void> {
    const point = this.targetPoint;
    if (!point) return;

    try {
      // Number(): the generated model's id is an int-or-string anyOf artifact
      const path = await firstValueFrom(this.api.getPointPath(Number(point.id)));
      await navigator.clipboard.writeText(path);
      this.snackBar.open('Path copied', undefined, { duration: 2000 });
    } catch {
      // fetch or clipboard failure: same feedback, already logged
      this.snackBar.open('Failed to copy path', undefined, { duration: 3000 });
    }
  }

  constructor() {
    // (re)load whenever the selected group changes or the parent bumps the
    // reload tick
    effect(() => {
      const groupId = this.groupId();
      this.reloadTick();
      void this.loadPoints(groupId);
    });

    // values the hub pushes while live is on land straight in the table;
    // the facade ignores updates for points that are not in this group
    this.hub.updates$
      .pipe(takeUntilDestroyed())
      .subscribe(update => this.api.applyUpdate(update));

    // the hub just went live (first connect or a reconnect): whatever was
    // pushed in the meantime was missed, so take a fresh snapshot
    this.hub.connected$
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.loadPoints(this.groupId()));
  }

  async loadPoints(groupId: number): Promise<void> {
    try {
      await firstValueFrom(this.api.getPoints(groupId));
    } catch {
      // error is already surfaced through the api.error signal
    }
  }
}
