import { Component, effect, inject, input } from '@angular/core';
import { DatePipe, JsonPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { DataPointUpdatesHubService } from '../api/data-point-updates/data-point-updates.hub';
import { PointListHttpService } from '../api/point-list/point-list.http';

@Component({
  selector: 'app-point-list',
  imports: [ MatTableModule, JsonPipe, DatePipe, RouterLink ],
  templateUrl: './point-list.html',
  styleUrl: './point-list.scss'
})
export class PointList {
  private readonly api = inject(PointListHttpService);
  private readonly hub = inject(DataPointUpdatesHubService);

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

  readonly displayedColumns = ['id', 'name', 'description', 'value', 'createdAt', 'updatedAt'];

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
