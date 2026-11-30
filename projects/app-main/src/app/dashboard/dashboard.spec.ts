import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  let component: Dashboard;
  let fixture: ComponentFixture<Dashboard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Dashboard);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders the four KPI tiles', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    for (const label of ['Groups', 'Points', 'MQTT connections', 'Active alarms']) {
      expect(text).toContain(label);
    }
  });

  it('renders the chart panels', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    for (const title of ['Message throughput', 'Alarms by severity', 'Points by group', 'System health']) {
      expect(text).toContain(title);
    }
  });
});
