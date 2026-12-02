import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, tap, throwError } from 'rxjs';

import {
  ApiInfluxMetricUnitRangeGetRangeParameter,
  CreateOutboundClientRequest,
  MqttBrokerClientStatus,
  MqttOutboundClientStatus,
  MqttService,
  MqttStatusResponse,
} from '../openapi/generated';

export interface MqttBrokerClient {
  clientId: string;
  endpoint: string;
  connectedAt: string;
}

export interface MqttBroker {
  running: boolean;
  port: number;
  brokerClients: MqttBrokerClient[];
}

export interface MqttOutboundClient {
  clientId: string;
  host: string;
  port: number;
  connected: boolean;
}

export interface MqttStatus {
  broker: MqttBroker;
  outboundClients: MqttOutboundClient[];
}

export interface CreateOutboundClientInput {
  host: string;
  port: number;
  clientId?: string;
}

/**
 * Coerce the generated OpenAPI union wart (`ApiInfluxMetricUnitRangeGetRangeParameter`)
 * into a finite port number.
 */
function toPortNumber(raw: ApiInfluxMetricUnitRangeGetRangeParameter | number | string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function normalizeBrokerClient(raw: MqttBrokerClientStatus): MqttBrokerClient {
  return {
    clientId: raw.clientId ?? '',
    endpoint: raw.endpoint ?? '',
    connectedAt: raw.connectedAt,
  };
}

function normalizeOutboundClient(raw: MqttOutboundClientStatus): MqttOutboundClient {
  return {
    clientId: raw.clientId ?? '',
    host: raw.host ?? '',
    port: toPortNumber(raw.port),
    connected: Boolean(raw.connected),
  };
}

function normalizeStatus(raw: MqttStatusResponse): MqttStatus {
  return {
    broker: {
      running: Boolean(raw.broker?.running),
      port: toPortNumber(raw.broker?.port),
      brokerClients: (raw.broker?.brokerClients ?? []).map(normalizeBrokerClient),
    },
    outboundClients: (raw.outboundClients ?? []).map(normalizeOutboundClient),
  };
}

/**
 * Façade over the generated OpenAPI `MqttService`.
 *
 * Centralizes signal-based status/loading/error state and isolates the
 * generated client's OpenAPI int/string union wart on `port`.
 */
@Injectable({
  providedIn: 'root',
})
export class MqttHttpService {
  private readonly mqttApi = inject(MqttService);

  private readonly _status = signal<MqttStatus | null>(null);
  private readonly _loading = signal(false);
  private readonly _refreshing = signal(false);
  private readonly _brokerBusy = signal(false);
  private readonly _addingClient = signal(false);
  private readonly _deletingClientIds = signal<ReadonlySet<string>>(new Set());
  private readonly _error = signal<string | null>(null);
  private readonly _lastUpdated = signal<Date | null>(null);

  readonly status = this._status.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly refreshing = this._refreshing.asReadonly();
  readonly brokerBusy = this._brokerBusy.asReadonly();
  readonly addingClient = this._addingClient.asReadonly();
  readonly deletingClientIds = this._deletingClientIds.asReadonly();
  readonly error = this._error.asReadonly();
  readonly hasError = computed(() => this._error() !== null);
  readonly lastUpdated = this._lastUpdated.asReadonly();

  /**
   * Fetch the full MQTT broker and outbound-client status snapshot.
   * GET /api/mqtt/status
   */
  getStatus(options?: { silent?: boolean }): Observable<MqttStatus> {
    const silent = options?.silent ?? false;
    if (!silent) {
      this._loading.set(true);
    }
    this._refreshing.set(true);

    return this.mqttApi.apiMqttStatusGet().pipe(
      map(normalizeStatus),
      tap((status) => {
        this._status.set(status);
        this._lastUpdated.set(new Date());
        this._error.set(null);
        this._loading.set(false);
        this._refreshing.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this._loading.set(false);
        this._refreshing.set(false);
        this.handleError(error, 'Failed to load MQTT status');
        return throwError(() => error);
      }),
    );
  }

  /**
   * Start the embedded MQTT broker.
   * POST /api/mqtt/broker/start
   */
  startBroker(): Observable<void> {
    this._brokerBusy.set(true);
    this._error.set(null);

    return this.mqttApi.apiMqttBrokerStartPost().pipe(
      map(() => undefined),
      tap(() => {
        this._brokerBusy.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this._brokerBusy.set(false);
        this.handleError(error, 'Failed to start MQTT broker');
        return throwError(() => error);
      }),
    );
  }

  /**
   * Stop the embedded MQTT broker.
   * POST /api/mqtt/broker/stop
   */
  stopBroker(): Observable<void> {
    this._brokerBusy.set(true);
    this._error.set(null);

    return this.mqttApi.apiMqttBrokerStopPost().pipe(
      map(() => undefined),
      tap(() => {
        this._brokerBusy.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this._brokerBusy.set(false);
        this.handleError(error, 'Failed to stop MQTT broker');
        return throwError(() => error);
      }),
    );
  }

  /**
   * Add a new outbound MQTT client connection.
   * POST /api/mqtt/outbound-clients
   */
  addOutboundClient(input: CreateOutboundClientInput): Observable<MqttOutboundClient> {
    this._addingClient.set(true);
    this._error.set(null);

    const trimmedClientId = input.clientId?.trim();
    const createOutboundClientRequest: CreateOutboundClientRequest = {
      host: input.host.trim(),
      port: input.port as unknown as ApiInfluxMetricUnitRangeGetRangeParameter,
      ...(trimmedClientId ? { clientId: trimmedClientId } : {}),
    };

    return this.mqttApi.apiMqttOutboundClientsPost({ createOutboundClientRequest }).pipe(
      map(normalizeOutboundClient),
      tap(() => {
        this._addingClient.set(false);
      }),
      catchError((error: HttpErrorResponse) => {
        this._addingClient.set(false);
        this.handleError(error, 'Failed to add outbound client');
        return throwError(() => error);
      }),
    );
  }

  /**
   * Disconnect and remove an outbound MQTT client.
   * DELETE /api/mqtt/outbound-clients/{clientId}
   */
  deleteOutboundClient(clientId: string): Observable<void> {
    this.setClientDeleting(clientId, true);
    this._error.set(null);

    return this.mqttApi.apiMqttOutboundClientsClientIdDelete({ clientId }).pipe(
      map(() => undefined),
      tap(() => {
        this.setClientDeleting(clientId, false);
      }),
      catchError((error: HttpErrorResponse) => {
        this.setClientDeleting(clientId, false);
        this.handleError(error, `Failed to delete outbound client "${clientId}"`);
        return throwError(() => error);
      }),
    );
  }

  clearError(): void {
    this._error.set(null);
  }

  clearState(): void {
    this._status.set(null);
    this._loading.set(false);
    this._refreshing.set(false);
    this._brokerBusy.set(false);
    this._addingClient.set(false);
    this._deletingClientIds.set(new Set());
    this._error.set(null);
    this._lastUpdated.set(null);
  }

  private setClientDeleting(clientId: string, deleting: boolean): void {
    this._deletingClientIds.update((prev) => {
      const next = new Set(prev);
      if (deleting) {
        next.add(clientId);
      } else {
        next.delete(clientId);
      }
      return next;
    });
  }

  private handleError(error: HttpErrorResponse, message: string): void {
    let errorMessage = message;

    if (error.error instanceof ErrorEvent) {
      errorMessage = `${message}: ${error.error.message}`;
    } else if (error.status === 0) {
      errorMessage = 'Network error: Unable to connect to the server';
    } else {
      const serverDetail =
        (typeof error.error === 'string' && error.error.trim()) ||
        error.error?.detail ||
        error.error?.message ||
        error.error?.title ||
        error.message;

      if (error.status >= 400 && error.status < 500) {
        errorMessage = `${message}: ${serverDetail}`;
      } else if (error.status >= 500) {
        errorMessage = `Server error (${error.status}): ${serverDetail}`;
      } else {
        errorMessage = `${message}: ${serverDetail}`;
      }
    }

    this._error.set(errorMessage);
    console.error('HTTP Error:', errorMessage, error);
  }
}
