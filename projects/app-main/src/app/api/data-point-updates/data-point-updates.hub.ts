import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  IRetryPolicy,
  LogLevel,
} from '@microsoft/signalr';

import { BASE_PATH, DataPointValueType } from '../openapi/generated';

/**
 * One `ReceivePointUpdate` payload, as pushed by the server-side
 * `DataPoints` hub. camelCase on the wire.
 */
export interface PointUpdate {
  /**
   * Present on REST-originated updates and OMITTED on MQTT-originated ones —
   * a missing field arrives as `undefined`, never as 0.
   */
  pointId?: number;
  /** id of the point's direct parent group */
  groupId: number;
  /** unique within the parent group */
  pointName: string;
  /**
   * The point's value type. Like `pointId`, present on REST-originated
   * updates and OMITTED on MQTT-originated ones — a client that knows its
   * points doesn't need it, since the type never changes for a point.
   */
  valueType?: DataPointValueType;
  /**
   * New value as display text: a number in the server's invariant format
   * ("23.5"), "true" / "false", or the text of a string point. An
   * MQTT-originated update carries the payload's text, which can differ
   * cosmetically from the stored one ("007" vs "7").
   */
  value: string;
  /** ISO-8601 UTC timestamp of the server-side write */
  updatedAt: string;
}

/** Connection state a view can show as a live / stale indicator. */
export type PointUpdateHubState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

/** The one server-to-client method: `ReceivePointUpdate(PointUpdate)`. */
const RECEIVE_METHOD = 'ReceivePointUpdate';

/** Longest wait between reconnect attempts. */
const MAX_RECONNECT_DELAY_MS = 30_000;

/**
 * Never gives up: the stock policy stops (state -> Disconnected) after four
 * failed attempts, which would silently freeze the live values. Here the
 * first retry is immediate, then 1 s, 2 s, 4 s … capped at 30 s, so the state
 * stays `reconnecting` (shown as "stale") until the hub is back or the user
 * switches live off.
 */
const RECONNECT_POLICY: IRetryPolicy = {
  nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
    previousRetryCount === 0
      ? 0
      : Math.min(1000 * 2 ** (previousRetryCount - 1), MAX_RECONNECT_DELAY_MS),
};

const STATE_BY_HUB_STATE: Record<HubConnectionState, PointUpdateHubState> = {
  [HubConnectionState.Connecting]: 'connecting',
  [HubConnectionState.Connected]: 'connected',
  [HubConnectionState.Disconnecting]: 'disconnected',
  [HubConnectionState.Disconnected]: 'disconnected',
  [HubConnectionState.Reconnecting]: 'reconnecting',
};

/**
 * Client of the backend's `DataPoints` SignalR hub
 * (`{apiBaseUrl}/hubs/data-points`).
 *
 * Pure broadcast: the client calls nothing on the server and cannot
 * subscribe or filter — once connected it receives EVERY data point update.
 * Filtering to what a view displays is the consumer's job.
 *
 * Nothing connects until `start()` is called, so injecting this service is
 * free (and safe in specs). The connection is anonymous.
 */
@Injectable({
  providedIn: 'root'
})
export class DataPointUpdatesHubService {
  private readonly zone = inject(NgZone);
  // same base the generated REST client uses ('' -> same origin, so the
  // hub goes through the dev-server proxy like every /api call)
  private readonly basePath = inject(BASE_PATH, { optional: true }) ?? '';

  private connection: HubConnection | null = null;
  private starting: Promise<void> | null = null;

  private readonly _state = signal<PointUpdateHubState>('disconnected');
  /** connection state, for a live / stale indicator */
  readonly state = this._state.asReadonly();

  private readonly updates = new Subject<PointUpdate>();
  /**
   * Every `ReceivePointUpdate` payload, in arrival order. Nothing is
   * deduped or filtered here — the server does re-notify same-value writes.
   */
  readonly updates$ = this.updates.asObservable();

  private readonly connected = new Subject<void>();
  /**
   * Fires each time the connection goes live — the first connect AND every
   * reconnect. There is no server-side subscription to restore, but updates
   * may have been missed in between, so consumers refresh their snapshot.
   */
  readonly connected$ = this.connected.asObservable();

  /**
   * Connect (no-op when already connected, connecting or reconnecting).
   * Never rejects: a failed attempt ends in state `disconnected`, and
   * calling this again retries.
   */
  start(): Promise<void> {
    const connection = this.ensureConnection();

    if (this.starting) return this.starting;
    if (connection.state !== HubConnectionState.Disconnected) return Promise.resolve();

    this._state.set('connecting');
    this.starting = connection.start().then(
      () => {
        this.starting = null;
        this.syncState();
        // same reason as below: writes made before this connection existed
        // never reached the client
        this.connected.next();
      },
      (error: unknown) => {
        this.starting = null;
        this.syncState();
        console.warn('[data-point-updates] hub connection failed:', error);
      },
    );
    return this.starting;
  }

  /** Disconnect (no-op when not connected). */
  async stop(): Promise<void> {
    // let a start that is already in flight settle first
    await this.starting;
    await this.connection?.stop();
    this.syncState();
  }

  /** The bare connection to the hub; reconnection and event handling are wired on in `ensureConnection()`. */
  protected buildConnection(): HubConnection {
    return new HubConnectionBuilder()
      .withUrl(`${this.basePath}/hubs/data-points`)
      .withAutomaticReconnect(RECONNECT_POLICY)
      // the default (Information) logs every handshake to the console
      .configureLogging(LogLevel.Warning)
      .build();
  }

  private ensureConnection(): HubConnection {
    // one connection object for the service's lifetime: start() can be
    // called again on it after a stop or a failed attempt
    if (this.connection) return this.connection;

    const connection = this.buildConnection();
    connection.on(RECEIVE_METHOD, (update: PointUpdate) => {
      // hub callbacks may land outside Angular's zone
      this.zone.run(() => this.updates.next(update));
    });
    connection.onreconnecting(() => this.zone.run(() => this.syncState()));
    connection.onreconnected(() =>
      // the connection looks brand-new to the server: anything missed meanwhile
      // has to come from a fresh REST snapshot
      this.zone.run(() => {
        this.syncState();
        this.connected.next();
      }),
    );
    connection.onclose(() => this.zone.run(() => this.syncState()));

    return (this.connection = connection);
  }

  private syncState(): void {
    this._state.set(
      this.connection ? STATE_BY_HUB_STATE[this.connection.state] : 'disconnected',
    );
  }
}
