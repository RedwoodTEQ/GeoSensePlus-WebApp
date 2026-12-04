import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { GroupTemplateList } from './group-template-list';
import { provideApi } from '../api/openapi/generated';

/** Route stub for the detail page the rows link to. */
@Component({ template: '' })
class DummyDetail {}

/** .NET's default DateTime, as serialized by the real server. */
const EPOCH = '0001-01-01T00:00:00+00:00';

const TEMPLATES = [
  {
    id: 1,
    name: 'monthly-energy',
    description: 'Monthly energy rollup',
    definition: { points: [] },
    createdAt: EPOCH,
    updatedAt: EPOCH,
    isDeleted: false,
  },
  {
    id: 2,
    name: 'temps',
    description: null,
    definition: null,
    createdAt: EPOCH,
    updatedAt: EPOCH,
    isDeleted: false,
  },
];

describe('GroupTemplateList', () => {
  let component: GroupTemplateList;
  let fixture: ComponentFixture<GroupTemplateList>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GroupTemplateList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApi(''),
        provideRouter([{ path: 'group-templates/:id', component: DummyDetail }]),
      ],
    })
      .compileComponents();

    fixture = TestBed.createComponent(GroupTemplateList);
    httpMock = TestBed.inject(HttpTestingController);
    component = fixture.componentInstance;
    // ngOnInit -> getTemplates -> GET /api/point-group-templates
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    const req = httpMock.expectOne('/api/point-group-templates');
    req.flush(TEMPLATES);
    expect(component).toBeTruthy();
  });

  it('loads all templates and renders one row per template', async () => {
    httpMock.expectOne('/api/point-group-templates').flush(TEMPLATES);
    await fixture.whenStable();
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    const el: HTMLElement = fixture.nativeElement;
    const rows = el.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(el.textContent).toContain('monthly-energy');
    expect(el.textContent).toContain('Monthly energy rollup');
  });

  it('navigates to the template detail route when a row is clicked', async () => {
    httpMock.expectOne('/api/point-group-templates').flush(TEMPLATES);
    await fixture.whenStable();
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    rows[0].click();
    await fixture.whenStable();

    expect(TestBed.inject(Location).path()).toBe('/group-templates/1');
  });

  it('renders an empty state when the server returns none', async () => {
    httpMock.expectOne('/api/point-group-templates').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('tbody tr')).toBeNull();
    expect(el.textContent).toContain('No group templates yet');
  });
});
