import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { firstValueFrom } from 'rxjs';

import { GroupTemplateHttpService } from '../api/point-group-template/point-group-template.http';

@Component({
  selector: 'app-group-template-list',
  imports: [DatePipe, RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './group-template-list.html',
  styleUrl: './group-template-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupTemplateList implements OnInit {
  private readonly api = inject(GroupTemplateHttpService);

  // state comes from the HTTP façade
  readonly templates = this.api.templates;
  readonly loading = this.api.loading;
  readonly error = this.api.error;
  readonly hasError = this.api.hasError;
  readonly lastUpdated = this.api.lastUpdated;

  readonly hasTemplates = computed(() => (this.templates()?.length ?? 0) > 0);

  async ngOnInit(): Promise<void> {
    await this.refresh();
  }

  async refresh(): Promise<void> {
    try {
      await firstValueFrom(this.api.getTemplates());
    } catch {
      // error is already surfaced through the api.error signal
    }
  }

  dismissError(): void {
    this.api.clearError();
  }
}
