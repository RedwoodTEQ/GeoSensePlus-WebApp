import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  InjectionToken,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { firstValueFrom } from 'rxjs';

import {
  CreateOutboundClientInput,
  MqttHttpService,
  MqttOutboundClient,
} from '../api/mqtt/mqtt.http';
import { AddOutboundClientDialog } from './add-outbound-client-dialog';
import { ConfirmDialog, ConfirmDialogData } from './confirm-dialog';

/** Polling interval (ms) for auto-refreshing MQTT connection status. */
export const MQTT_POLL_INTERVAL_MS = new InjectionToken<number>('MQTT_POLL_INTERVAL_MS', {
  providedIn: 'root',
  factory: () => 5000,
});

@Component({
  selector: 'app-connection-page',
  imports: [
    DatePipe,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
  ],
  templateUrl: './connection-page.html',
  styleUrl: './connection-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionPage implements OnInit {
  private readonly api = inject(MqttHttpService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pollIntervalMs = inject(MQTT_POLL_INTERVAL_MS);

  readonly status = this.api.status;
  readonly loading = this.api.loading;
  readonly refreshing = this.api.refreshing;
  readonly brokerBusy = this.api.brokerBusy;
  readonly addingClient = this.api.addingClient;
  readonly deletingClientIds = this.api.deletingClientIds;
  readonly error = this.api.error;
  readonly hasError = this.api.hasError;
  readonly lastUpdated = this.api.lastUpdated;

  readonly autoRefresh = signal(true);

  readonly broker = computed(() => this.status()?.broker ?? null);
  readonly brokerClients = computed(() => this.broker()?.brokerClients ?? []);
  readonly outboundClients = computed(() => this.status()?.outboundClients ?? []);
  readonly connectedOutboundCount = computed(
    () => this.outboundClients().filter((c) => c.connected).length,
  );
  readonly pollSeconds = computed(() => Math.max(1, Math.round(this.pollIntervalMs / 1000)));

  ngOnInit(): void {
    void this.refresh();
    this.setupAutoRefresh();
  }

  async refresh(options?: { silent?: boolean }): Promise<void> {
    try {
      await firstValueFrom(this.api.getStatus(options));
    } catch {
      // Error is already surfaced via the api.error signal.
    }
  }

  toggleAutoRefresh(): void {
    this.autoRefresh.update((on) => !on);
  }

  dismissError(): void {
    this.api.clearError();
  }

  isDeleting(clientId: string): boolean {
    return this.deletingClientIds().has(clientId);
  }

  async startBroker(): Promise<void> {
    if (this.brokerBusy()) return;

    try {
      await firstValueFrom(this.api.startBroker());
      await this.refresh({ silent: true });
    } catch {
      // Error is already surfaced via the api.error signal.
    }
  }

  async confirmStopBroker(): Promise<void> {
    if (this.brokerBusy()) return;

    const clientCount = this.brokerClients().length;
    const port = this.broker()?.port;
    const message =
      clientCount > 0
        ? `Stopping the embedded broker will disconnect ${clientCount} connected ${clientCount === 1 ? 'client' : 'clients'}.`
        : `Stop the embedded MQTT broker listening on port ${port ?? '—'}?`;

    const confirmed = await this.openConfirm({
      title: 'Stop MQTT broker?',
      message,
      confirmLabel: 'Stop broker',
      tone: 'danger',
    });

    if (!confirmed) return;

    try {
      await firstValueFrom(this.api.stopBroker());
      await this.refresh({ silent: true });
    } catch {
      // Error is already surfaced via the api.error signal.
    }
  }

  async openAddClientDialog(): Promise<void> {
    if (this.addingClient()) return;

    const dialogRef = this.dialog.open<
      AddOutboundClientDialog,
      void,
      CreateOutboundClientInput | undefined
    >(AddOutboundClientDialog, {
      autoFocus: 'first-tabbable',
    });

    const input = await firstValueFrom(dialogRef.afterClosed());
    if (!input) return;

    try {
      await firstValueFrom(this.api.addOutboundClient(input));
      await this.refresh({ silent: true });
    } catch {
      // Error is already surfaced via the api.error signal.
    }
  }

  async confirmDeleteClient(client: MqttOutboundClient): Promise<void> {
    if (this.isDeleting(client.clientId)) return;

    const confirmed = await this.openConfirm({
      title: 'Delete outbound client?',
      message: `Disconnect and remove outbound client "${client.clientId}" (${client.host}:${client.port})?`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });

    if (!confirmed) return;

    try {
      await firstValueFrom(this.api.deleteOutboundClient(client.clientId));
      await this.refresh({ silent: true });
    } catch {
      // Error is already surfaced via the api.error signal.
    }
  }

  private async openConfirm(data: ConfirmDialogData): Promise<boolean> {
    const dialogRef = this.dialog.open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
      data,
    });
    return (await firstValueFrom(dialogRef.afterClosed())) === true;
  }

  private setupAutoRefresh(): void {
    if (this.pollIntervalMs <= 0) return;

    const timerId = window.setInterval(() => {
      if (this.autoRefresh() && document.visibilityState !== 'hidden' && !this.refreshing()) {
        void this.refresh({ silent: true });
      }
    }, this.pollIntervalMs);

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible' && this.autoRefresh() && !this.refreshing()) {
        void this.refresh({ silent: true });
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    this.destroyRef.onDestroy(() => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    });
  }
}
