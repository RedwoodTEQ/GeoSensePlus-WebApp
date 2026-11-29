import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { DataPointPage } from './data-point-page';
import { provideApi } from '../api/openapi/generated';

/** .NET's default DateTime, as serialized by the real server. */
const EPOCH = '0001-01-01T00:00:00+00:00';

const POINT = {
  id: 10,
  name: 'temperature',
  description: 'living room sensor',
  parentId: 1,
  scalarValue: 21.5,
  createdAt: EPOCH,
  updatedAt: EPOCH,
  isDeleted: false,
};

describe('DataPointPage', () => {
  let component: DataPointPage;
  let fixture: ComponentFixture<DataPointPage>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DataPointPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideApi(''), provideRouter([])],
    })
    .compileComponents();

    fixture = TestBed.createComponent(DataPointPage);
    httpMock = TestBed.inject(HttpTestingController);
    component = fixture.componentInstance;
    // the page is only ever reached with a routed :id
    fixture.componentRef.setInput('id', '10');
    // detectChanges() runs the effect -> loadPoint(10)
    // -> DataPointHttpService.getPoint -> GET /api/data-points/10
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    const req = httpMock.expectOne('/api/data-points/10');
    req.flush(POINT);
    expect(component).toBeTruthy();
  });

  it('loads the point and renders its properties', async () => {
    httpMock.expectOne('/api/data-points/10').flush(POINT);
    await fixture.whenStable();
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    const el: HTMLElement = fixture.nativeElement;
    // name renders in the title; description lives in the textarea's value
    expect(el.textContent).toContain('temperature');
    expect(el.querySelector('textarea')?.value).toBe('living room sensor');
    expect(el.textContent).toContain('21.5');
  });

  it('PUTs {name, description} on Save and clears the dirty flag', async () => {
    httpMock.expectOne('/api/data-points/10').flush(POINT);
    await fixture.whenStable();
    fixture.detectChanges();

    const [nameInput] = fixture.nativeElement.querySelectorAll('input, textarea');
    nameInput.value = 'renamed';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.dirty()).toBeTrue();

    const [saveButton] = fixture.nativeElement.querySelectorAll('button');
    saveButton.click();

    const put = httpMock.expectOne(req => req.method === 'PUT' && req.url === '/api/data-points/10');
    expect(put.request.body).toEqual({ name: 'renamed', description: 'living room sensor' });
    put.flush({ ...POINT, name: 'renamed' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.dirty()).toBeFalse();
  });

  it('Reset restores the last saved values', async () => {
    httpMock.expectOne('/api/data-points/10').flush(POINT);
    await fixture.whenStable();
    fixture.detectChanges();

    const [nameInput] = fixture.nativeElement.querySelectorAll('input, textarea');
    nameInput.value = 'renamed';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.dirty()).toBeTrue();

    const [, resetButton] = fixture.nativeElement.querySelectorAll('button');
    resetButton.click();
    fixture.detectChanges();

    expect(component.dirty()).toBeFalse();
    expect(component.pointModel().name).toBe('temperature');
  });
});
