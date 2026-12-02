import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';

import { provideApi } from '../api/openapi/generated';
import { MqttHttpService } from '../api/mqtt/mqtt.http';
import { AddOutboundClientDialog } from './add-outbound-client-dialog';
import { ConnectionPage, MQTT_POLL_INTERVAL_MS } from './connection-page';

const STATUS_RUNNING = {
  broker: {
    running: true,
    port: 11883,
    brokerClients: [
      {
        clientId: 'sensor-gateway-1',
        endpoint: '127.0.0.1:62654',
        connectedAt: '2026-12-02T14:35:18.000Z',
      },
    ],
  },
  outboundClients: [
    {
      clientId: 'bridge-a',
      host: 'localhost',
      port: 1883,
      connected: true,
    },
    {
      clientId: 'bridge-b',
      host: 'broker.remote.local',
      port: 8883,
      connected: false,
    },
  ],
};

const STATUS_STOPPED = {
  broker: {
    running: false,
    port: 11883,
    brokerClients: [],
  },
  outboundClients: [],
};

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('ConnectionPage', () => {
  let component: ConnectionPage;
  let fixture: ComponentFixture<ConnectionPage>;
  let httpMock: HttpTestingController;
  let dialogSpy: jasmine.SpyObj<MatDialog>;

  beforeEach(async () => {
    dialogSpy = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [ConnectionPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApi(''),
        { provide: MQTT_POLL_INTERVAL_MS, useValue: 0 },
      ],
    })
      .overrideComponent(ConnectionPage, {
        set: {
          providers: [{ provide: MatDialog, useValue: dialogSpy }],
        },
      })
      .compileComponents();

    // Ensure singleton HTTP service starts clean across tests
    TestBed.inject(MqttHttpService).clearState();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ConnectionPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create and render broker, broker clients, and external broker connections (outbound clients)', async () => {
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_RUNNING);
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(component).toBeTruthy();
    expect(text).toContain('Running');
    expect(text).toContain('11883');
    expect(text).toContain('sensor-gateway-1');
    expect(text).toContain('127.0.0.1:62654');
    expect(text).toContain('bridge-a');
    expect(text).toContain('broker.remote.local');
    expect(text).toContain('1 of 2 connected');
  });

  it('starts a stopped broker and refreshes status', async () => {
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_STOPPED);
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Stopped');

    const startBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Start broker'),
    );
    expect(startBtn).toBeTruthy();
    startBtn!.click();

    const startReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url === '/api/mqtt/broker/start',
    );
    startReq.flush(null);

    await Promise.resolve();
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_RUNNING);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('Running');
  });

  it('asks for confirmation before stopping the broker and skips when cancelled', async () => {
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_RUNNING);
    await fixture.whenStable();
    fixture.detectChanges();

    dialogSpy.open.and.returnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown>);

    const el = fixture.nativeElement as HTMLElement;
    const stopBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Stop broker'),
    );
    expect(stopBtn).toBeTruthy();
    stopBtn!.click();

    await fixture.whenStable();
    expect(dialogSpy.open).toHaveBeenCalledTimes(1);
    httpMock.expectNone('/api/mqtt/broker/stop');
  });

  it('stops the broker after confirmation and refreshes status', async () => {
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_RUNNING);
    await fixture.whenStable();
    fixture.detectChanges();

    dialogSpy.open.and.returnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown>);

    const el = fixture.nativeElement as HTMLElement;
    const stopBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Stop broker'),
    );
    stopBtn!.click();

    await flushMicrotasks();
    const stopReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url === '/api/mqtt/broker/stop',
    );
    stopReq.flush(null);

    await flushMicrotasks();
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_STOPPED);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('Stopped');
  });

  it('adds an outbound client from the dialog and refreshes status', async () => {
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_STOPPED);
    await fixture.whenStable();
    fixture.detectChanges();

    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ host: 'mqtt.internal', port: 1883, clientId: 'edge-1' }),
    } as MatDialogRef<unknown>);

    const el = fixture.nativeElement as HTMLElement;
    const addBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add client'),
    );
    expect(addBtn).toBeTruthy();
    addBtn!.click();

    await flushMicrotasks();
    const postReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url === '/api/mqtt/outbound-clients',
    );
    expect(postReq.request.body).toEqual({
      host: 'mqtt.internal',
      port: 1883,
      clientId: 'edge-1',
    });
    postReq.flush({
      clientId: 'edge-1',
      host: 'mqtt.internal',
      port: 1883,
      connected: true,
    });

    await flushMicrotasks();
    httpMock.expectOne('/api/mqtt/status').flush({
      ...STATUS_STOPPED,
      outboundClients: [
        { clientId: 'edge-1', host: 'mqtt.internal', port: 1883, connected: true },
      ],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('edge-1');
    expect(el.textContent).toContain('mqtt.internal');
  });

  it('deletes an outbound client after confirmation and refreshes status', async () => {
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_RUNNING);
    await fixture.whenStable();
    fixture.detectChanges();

    dialogSpy.open.and.returnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown>);

    const el = fixture.nativeElement as HTMLElement;
    const deleteBtn = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete outbound client bridge-a"]',
    );
    expect(deleteBtn).toBeTruthy();
    deleteBtn!.click();

    await flushMicrotasks();
    const delReq = httpMock.expectOne(
      (req) => req.method === 'DELETE' && req.url === '/api/mqtt/outbound-clients/bridge-a',
    );
    delReq.flush(null);

    await flushMicrotasks();
    httpMock.expectOne('/api/mqtt/status').flush({
      ...STATUS_RUNNING,
      outboundClients: [STATUS_RUNNING.outboundClients[1]],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).not.toContain('bridge-a');
    expect(el.textContent).toContain('bridge-b');
  });

  it('shows an error banner with Retry when initial fetch fails', async () => {
    httpMock
      .expectOne('/api/mqtt/status')
      .flush('Service unavailable', { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Server error (503)');

    const retryBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry'),
    );
    expect(retryBtn).toBeTruthy();
    retryBtn!.click();

    httpMock.expectOne('/api/mqtt/status').flush(STATUS_RUNNING);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('Running');
  });

  it('toggles auto-refresh state', async () => {
    httpMock.expectOne('/api/mqtt/status').flush(STATUS_RUNNING);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.autoRefresh()).toBeTrue();
    const toggleBtn = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '.poll-chip',
    );
    expect(toggleBtn).toBeTruthy();
    toggleBtn!.click();
    fixture.detectChanges();

    expect(component.autoRefresh()).toBeFalse();
    expect(toggleBtn!.textContent).toContain('Auto-refresh paused');
  });
});

describe('AddOutboundClientDialog', () => {
  let component: AddOutboundClientDialog;
  let fixture: ComponentFixture<AddOutboundClientDialog>;
  let dialogRefSpy: jasmine.SpyObj<MatDialogRef<AddOutboundClientDialog>>;

  beforeEach(async () => {
    dialogRefSpy = jasmine.createSpyObj<MatDialogRef<AddOutboundClientDialog>>('MatDialogRef', [
      'close',
    ]);

    await TestBed.configureTestingModule({
      imports: [AddOutboundClientDialog],
      providers: [{ provide: MatDialogRef, useValue: dialogRefSpy }],
    }).compileComponents();

    fixture = TestBed.createComponent(AddOutboundClientDialog);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('validates host and port and submits trimmed payload', () => {
    const el = fixture.nativeElement as HTMLElement;
    const hostInput = el.querySelector<HTMLInputElement>('input[name="host"]')!;
    const portInput = el.querySelector<HTMLInputElement>('input[name="port"]')!;
    const submitBtn = el.querySelector<HTMLButtonElement>('button[type="submit"]')!;

    // Initially host is empty -> invalid
    expect(component.isValid()).toBeFalse();
    expect(submitBtn.disabled).toBeTrue();

    // Enter valid host (port defaults to 1883)
    hostInput.value = '  localhost  ';
    hostInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.isValid()).toBeTrue();
    expect(submitBtn.disabled).toBeFalse();

    // Invalid port -> invalid
    portInput.value = '70000';
    portInput.dispatchEvent(new Event('input'));
    portInput.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(component.isValid()).toBeFalse();
    expect(component.portError()).toContain('1 and 65535');

    // Valid port, blank clientId -> closes without clientId
    portInput.value = '1883';
    portInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const form = el.querySelector<HTMLFormElement>('form')!;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(dialogRefSpy.close).toHaveBeenCalledWith({ host: 'localhost', port: 1883 });
  });
});
