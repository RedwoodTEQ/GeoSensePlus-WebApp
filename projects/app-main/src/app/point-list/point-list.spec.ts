import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { PointList } from './point-list';
import { DataPointValueType, provideApi } from '../api/openapi/generated';
import { DataPointUpdatesHubService, PointUpdate } from '../api/data-point-updates/data-point-updates.hub';
import { FakeDataPointUpdatesHub } from '../../testing/fake-data-point-updates-hub';

/** .NET's default DateTime, as serialized by the real server. */
const EPOCH = '0001-01-01T00:00:00+00:00';

const TEMPERATURE = {
  id: 10,
  name: 'temperature',
  description: 'living room sensor',
  parentId: 1,
  valueType: 'numeric',
  value: '21.5',
  createdAt: EPOCH,
  updatedAt: EPOCH,
};

const HUMIDITY = {
  id: 11,
  name: 'humidity',
  description: null,
  parentId: 1,
  valueType: 'numeric',
  value: '40',
  createdAt: EPOCH,
  updatedAt: EPOCH,
};

/** A string point that has no value yet. */
const STATUS = {
  id: 12,
  name: 'status',
  description: null,
  parentId: 1,
  valueType: 'string',
  value: null,
  createdAt: EPOCH,
  updatedAt: EPOCH,
};

/** A REST-originated update: identified by `pointId`, carrying the value type. */
const BY_ID: PointUpdate = {
  pointId: 10,
  groupId: 1,
  pointName: 'temperature',
  valueType: DataPointValueType.Numeric,
  value: '22',
  updatedAt: '2026-12-06T10:00:00Z',
};

/** An MQTT-originated update: no `pointId`, no `valueType`. */
const BY_NAME: PointUpdate = {
  groupId: 1,
  pointName: 'temperature',
  value: '23',
  updatedAt: '2026-12-06T10:00:05Z',
};

describe('PointList', () => {
  let component: PointList;
  let fixture: ComponentFixture<PointList>;
  let httpMock: HttpTestingController;
  let hub: FakeDataPointUpdatesHub;

  beforeEach(async () => {
    hub = new FakeDataPointUpdatesHub();

    await TestBed.configureTestingModule({
      imports: [PointList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApi(''),
        provideRouter([]),
        { provide: DataPointUpdatesHubService, useValue: hub },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(PointList);
    httpMock = TestBed.inject(HttpTestingController);
    component = fixture.componentInstance;
    // the component is only ever instantiated with a selected group
    fixture.componentRef.setInput('groupId', 1);
    // detectChanges() runs the effect -> loadPoints(1)
    // -> PointListHttpService.getPoints -> GET /api/point-groups/1/points
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    const req = httpMock.expectOne('/api/point-groups/1/points');
    req.flush([]);
    expect(component).toBeTruthy();
  });

  it('renders one row per point', async () => {
    const req = httpMock.expectOne('/api/point-groups/1/points');
    req.flush([TEMPERATURE, HUMIDITY, STATUS]);
    await fixture.whenStable();
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    const rows = fixture.nativeElement.querySelectorAll('tr.mat-mdc-row');
    expect(rows.length).toBe(3);
    expect(rows[0].textContent).toContain('temperature');
    expect(rows[0].textContent).toContain('numeric');   // the type column
    expect(rows[0].textContent).toContain('21.5');
    expect(rows[1].textContent).toContain('humidity');
    expect(rows[2].textContent).toContain('—');         // a point without a value
  });

  /** Load the group's points (group 1) and render them. */
  async function loadPoints(): Promise<void> {
    httpMock.expectOne('/api/point-groups/1/points').flush([TEMPERATURE, HUMIDITY, STATUS]);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  describe('live updates from the data-points hub', () => {
    it('patches the value of the point matching pointId, in the table', async () => {
      await loadPoints();

      hub.push(BY_ID);
      fixture.detectChanges();

      const [temperature] = component.points();
      expect(temperature.value).toBe('22');
      expect(temperature.updatedAt).toBe(BY_ID.updatedAt);
      expect(fixture.nativeElement.querySelector('tr.mat-mdc-row').textContent).toContain('22');
    });

    it('matches by (groupId, pointName) when pointId is absent (MQTT-originated)', async () => {
      await loadPoints();

      hub.push(BY_NAME);
      fixture.detectChanges();

      expect(component.points()[0].value).toBe('23');
      expect(component.points()[1].value).toBe('40'); // humidity untouched
    });

    it('patches a string point from an update without valueType (MQTT-originated)', async () => {
      await loadPoints();

      hub.push({ groupId: 1, pointName: 'status', value: 'stopped', updatedAt: '2026-12-06T10:00:07Z' });
      fixture.detectChanges();

      const status = component.points().find(p => p.name === 'status');
      expect(status?.value).toBe('stopped');
    });

    it('ignores updates for points that are not in the listed group', async () => {
      await loadPoints();
      const before = component.points();

      // same point name, but a sibling group's point
      hub.push({ ...BY_NAME, groupId: 2 });
      // by name only, and no such point here
      hub.push({ groupId: 1, pointName: 'pressure', value: '1013', updatedAt: BY_NAME.updatedAt });
      fixture.detectChanges();

      expect(component.points()).toBe(before);
    });

    it('skips a same-value re-notification, so the table is not re-rendered', async () => {
      await loadPoints();
      const before = component.points();

      hub.push(BY_ID);
      const once = component.points();
      hub.push(BY_ID); // the server re-notifies same-value writes

      expect(once).not.toBe(before);
      expect(component.points()).toBe(once);
    });

    it('replays an update that arrived while a load was in flight, on top of the snapshot', () => {
      // the initial load (beforeEach) is still in flight
      hub.push(BY_NAME);

      // the snapshot was read before that write landed
      httpMock.expectOne('/api/point-groups/1/points').flush([TEMPERATURE]);

      expect(component.points()[0].value).toBe('23');
    });

    it('reloads the points when the hub (re)connects, to catch up on missed updates', async () => {
      await loadPoints();

      hub.reconnect();
      httpMock.expectOne('/api/point-groups/1/points').flush([{ ...TEMPERATURE, value: '30' }]);
      await fixture.whenStable();

      expect(component.points()[0].value).toBe('30');
    });
  });

  it('shows the empty hint when the group has no points', async () => {
    const req = httpMock.expectOne('/api/point-groups/1/points');
    req.flush([]);
    await fixture.whenStable();
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    expect(fixture.nativeElement.querySelector('tr.mat-mdc-row')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('This group has no points.');
  });

  it('reloads when the groupId input changes', async () => {
    const first = httpMock.expectOne('/api/point-groups/1/points');
    first.flush([]);

    fixture.componentRef.setInput('groupId', 2);
    fixture.detectChanges();
    const second = httpMock.expectOne('/api/point-groups/2/points');
    second.flush([]);

    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.groupId()).toBe(2);
  });
});
