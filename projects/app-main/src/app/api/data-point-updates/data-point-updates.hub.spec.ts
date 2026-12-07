import { TestBed } from '@angular/core/testing';
import { HubConnection, HubConnectionState } from '@microsoft/signalr';

import { DataPointUpdatesHubService, PointUpdate } from './data-point-updates.hub';
import { DataPointValueType } from '../openapi/generated';

/** A `ReceivePointUpdate` payload as the server sends it (REST-originated). */
const BY_ID: PointUpdate = {
  pointId: 10,
  groupId: 1,
  pointName: 'temperature',
  valueType: DataPointValueType.Numeric,
  value: '22',
  updatedAt: '2026-12-06T10:00:00Z',
};

/**
 * Scriptable stand-in for the SignalR connection: the handlers the service
 * registers are captured so a test can fire them the way the library would.
 */
function fakeHubConnection(): {
  connection: jasmine.SpyObj<HubConnection>;
  handlers: Record<string, (...args: any[]) => void>;
  setState(state: HubConnectionState): void;
} {
  const handlers: Record<string, (...args: any[]) => void> = {};
  let state = HubConnectionState.Disconnected;
  const setState = (next: HubConnectionState): void => {
    state = next;
  };

  const connection = jasmine.createSpyObj<HubConnection>('HubConnection', [
    'start',
    'stop',
    'on',
    'onclose',
    'onreconnecting',
    'onreconnected',
  ]);
  Object.defineProperty(connection, 'state', { get: () => state });

  connection.on.and.callFake((method: string, handler: (...args: any[]) => void) => {
    handlers[method] = handler;
  });
  connection.onclose.and.callFake((handler) => (handlers['close'] = handler));
  connection.onreconnecting.and.callFake((handler) => (handlers['reconnecting'] = handler));
  connection.onreconnected.and.callFake((handler) => (handlers['reconnected'] = handler));
  // start() resolves once the library has the connection up
  connection.start.and.callFake(async () => setState(HubConnectionState.Connected));
  // a deliberate stop closes the connection like a dropped one
  connection.stop.and.callFake(async () => {
    setState(HubConnectionState.Disconnected);
    handlers['close']?.();
  });

  return { connection, handlers, setState };
}

describe('DataPointUpdatesHubService', () => {
  let hub: DataPointUpdatesHubService;
  let fake: ReturnType<typeof fakeHubConnection>;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    hub = TestBed.inject(DataPointUpdatesHubService);

    // the service builds its connection lazily, so swap in the fake first
    fake = fakeHubConnection();
    const internals = hub as unknown as { buildConnection: () => HubConnection };
    spyOn(internals, 'buildConnection').and.returnValue(fake.connection);
  });

  it('does not connect until started', () => {
    expect(hub.state()).toBe('disconnected');
    expect(fake.connection.start).not.toHaveBeenCalled();
  });

  it('reports connecting, then connected', async () => {
    let resolveStart!: () => void;
    fake.connection.start.and.returnValue(new Promise<void>((resolve) => (resolveStart = resolve)));

    const starting = hub.start();
    expect(hub.state()).toBe('connecting');

    fake.setState(HubConnectionState.Connected);
    resolveStart();
    await starting;
    expect(hub.state()).toBe('connected');
  });

  it('ignores start while already connected or connecting', async () => {
    let resolveStart!: () => void;
    fake.connection.start.and.returnValue(new Promise<void>((resolve) => (resolveStart = resolve)));

    const first = hub.start();
    const second = hub.start();
    fake.setState(HubConnectionState.Connected);
    resolveStart();
    await Promise.all([first, second]);
    await hub.start();

    expect(fake.connection.start).toHaveBeenCalledTimes(1);
  });

  it('ends disconnected (not rejected) when the first connect fails, and retries on the next start', async () => {
    fake.connection.start.and.returnValue(Promise.reject(new Error('refused')));

    await hub.start(); // must not throw
    expect(hub.state()).toBe('disconnected');

    fake.connection.start.and.callFake(async () => fake.setState(HubConnectionState.Connected));
    await hub.start();
    expect(hub.state()).toBe('connected');
    expect(fake.connection.start).toHaveBeenCalledTimes(2);
  });

  it('forwards ReceivePointUpdate payloads on updates$', async () => {
    const received: PointUpdate[] = [];
    hub.updates$.subscribe((update) => received.push(update));

    // the connection (and with it the handler registration) only exists once started
    await hub.start();
    expect(fake.connection.on).toHaveBeenCalledWith('ReceivePointUpdate', jasmine.any(Function));
    fake.handlers['ReceivePointUpdate'](BY_ID);

    expect(received).toEqual([BY_ID]);
  });

  it('maps the connection events to the exposed state', async () => {
    await hub.start();

    // the library flips its own state before it fires each event
    fake.setState(HubConnectionState.Reconnecting);
    fake.handlers['reconnecting'](new Error('lost'));
    expect(hub.state()).toBe('reconnecting');

    fake.setState(HubConnectionState.Connected);
    fake.handlers['reconnected']();
    expect(hub.state()).toBe('connected');

    fake.setState(HubConnectionState.Disconnected);
    fake.handlers['close']();
    expect(hub.state()).toBe('disconnected');
  });

  it('announces a reconnect on connected$', async () => {
    let connects = 0;
    hub.connected$.subscribe(() => connects++);

    await hub.start();
    expect(connects).toBe(1); // the first connect is announced too: the snapshot predates it
    fake.handlers['ReceivePointUpdate'](BY_ID);
    expect(connects).toBe(1); // a plain update is not a (re)connect

    fake.setState(HubConnectionState.Connected);
    fake.handlers['reconnected']('connection-2');
    expect(connects).toBe(2);
  });

  it('stops when asked, and can start again afterwards', async () => {
    await hub.start();
    expect(hub.state()).toBe('connected');

    await hub.stop();
    expect(fake.connection.stop).toHaveBeenCalledTimes(1);
    expect(hub.state()).toBe('disconnected');

    await hub.start();
    expect(hub.state()).toBe('connected');
    expect(fake.connection.start).toHaveBeenCalledTimes(2);
  });
});
