import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { PointList } from './point-list';
import { provideApi } from '../api/openapi/generated';

/** .NET's default DateTime, as serialized by the real server. */
const EPOCH = '0001-01-01T00:00:00+00:00';

describe('PointList', () => {
  let component: PointList;
  let fixture: ComponentFixture<PointList>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PointList],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideApi(''), provideRouter([])],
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
    req.flush([
      {
        id: 10,
        name: 'temperature',
        description: 'living room sensor',
        parentId: 1,
        scalarValue: 21.5,
        createdAt: EPOCH,
        updatedAt: EPOCH,
        isDeleted: false,
      },
      {
        id: 11,
        name: 'humidity',
        description: null,
        parentId: 1,
        scalarValue: null,
        createdAt: EPOCH,
        updatedAt: EPOCH,
        isDeleted: false,
      },
    ]);
    await fixture.whenStable();
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    const rows = fixture.nativeElement.querySelectorAll('tr.mat-mdc-row');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('temperature');
    expect(rows[0].textContent).toContain('21.5');
    expect(rows[1].textContent).toContain('humidity');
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

  it('polls the points every second while live is on', async () => {
    // initial load issued by the beforeEach detectChanges
    httpMock.expectOne('/api/point-groups/1/points').flush([]);

    fixture.componentRef.setInput('live', true);
    fixture.detectChanges(); // effect re-runs: immediate reload + interval starts
    httpMock.expectOne('/api/point-groups/1/points').flush([]);

    // wait out one real poll interval (timer + zone need real time here)
    await new Promise((resolve) => setTimeout(resolve, 1100));
    httpMock.expectOne('/api/point-groups/1/points').flush([]);
  });
});
