import { Component, effect, inject, input } from '@angular/core';
import { DatePipe, JsonPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { firstValueFrom } from 'rxjs';

import { PointListHttpService } from '../api/point-list/point-list.http';

/** Interval between live polls, in milliseconds. */
const LIVE_POLL_MS = 1000;

@Component({
  selector: 'app-point-list',
  imports: [ MatTableModule, JsonPipe, DatePipe, RouterLink ],
  templateUrl: './point-list.html',
  styleUrl: './point-list.scss'
})
export class PointList {
  private readonly api = inject(PointListHttpService);

  /** id of the tree node (point group) whose points should be listed */
  readonly groupId = input.required<number>();

  /** when true, re-fetch the points every second so values stay fresh */
  readonly live = input(false);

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
    // (re)load whenever the selected group changes, the parent bumps the
    // reload tick, or while live is on, keep polling every second. The
    // effect's cleanup clears the previous timer on every re-run (group
    // change, live toggle) and on component destroy.
    effect((onCleanup) => {
      const groupId = this.groupId();
      const live = this.live();
      this.reloadTick();

      void this.loadPoints(groupId);

      if (live) {
        const timer = setInterval(() => void this.loadPoints(groupId), LIVE_POLL_MS);
        onCleanup(() => clearInterval(timer));
      }
    });
  }

  async loadPoints(groupId: number): Promise<void> {
    try {
      await firstValueFrom(this.api.getPoints(groupId));
    } catch {
      // error is already surfaced through the api.error signal
    }
  }
}
