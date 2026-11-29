import { Component, effect, inject, input } from '@angular/core';
import { DatePipe, JsonPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { firstValueFrom } from 'rxjs';

import { PointListHttpService } from '../api/point-list/point-list.http';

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

  // state comes from the HTTP façade; loading follows the latest request
  readonly points = this.api.points;
  readonly loading = this.api.loading;
  readonly error = this.api.error;
  readonly hasError = this.api.hasError;

  readonly displayedColumns = ['id', 'name', 'description', 'value', 'createdAt', 'updatedAt'];

  constructor() {
    // (re)load whenever the selected group changes
    effect(() => {
      const groupId = this.groupId();
      void this.loadPoints(groupId);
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
