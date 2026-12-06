import { signal } from '@angular/core';
import { Subject } from 'rxjs';

import {
  DataPointUpdatesHubService,
  PointUpdate,
  PointUpdateHubState,
} from '../app/api/data-point-updates/data-point-updates.hub';

/** The slice of the hub service that components consume. */
export type PointUpdatesHubApi = Pick<
  DataPointUpdatesHubService,
  'state' | 'updates$' | 'connected$' | 'start' | 'stop'
>;

/**
 * In-memory stand-in for `DataPointUpdatesHubService`: no socket is opened,
 * and a spec drives it by hand. Register it with
 * `{ provide: DataPointUpdatesHubService, useValue: hub }`.
 */
export class FakeDataPointUpdatesHub implements PointUpdatesHubApi {
  readonly state = signal<PointUpdateHubState>('disconnected');

  private readonly updates = new Subject<PointUpdate>();
  readonly updates$ = this.updates.asObservable();

  private readonly connected = new Subject<void>();
  readonly connected$ = this.connected.asObservable();

  /** how many times the page asked to connect / disconnect */
  startCalls = 0;
  stopCalls = 0;

  /**
   * When set, the next `start()` fails the way a refused first connect does:
   * it resolves, but the state stays `disconnected`.
   */
  failNextStart = false;

  /** Simulates `start()`. */
  async start(): Promise<void> {
    this.startCalls++;
    const failed = this.failNextStart;
    this.failNextStart = false;
    this.state.set(failed ? 'disconnected' : 'connected');
  }

  async stop(): Promise<void> {
    this.stopCalls++;
    this.state.set('disconnected');
  }

  /** Push one `ReceivePointUpdate` payload. */
  push(update: PointUpdate): void {
    this.updates.next(update);
  }

  /** Simulate the connection going live: state flips and `connected$` fires. */
  reconnect(): void {
    this.state.set('connected');
    this.connected.next();
  }
}
