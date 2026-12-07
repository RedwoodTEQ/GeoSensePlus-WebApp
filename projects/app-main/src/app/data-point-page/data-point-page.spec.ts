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
  valueType: 'numeric',
  value: '21.5',
  createdAt: EPOCH,
  updatedAt: EPOCH,
};

/** The page under test with the point of the given value type (and value). */
async function loadPoint(fixture: ComponentFixture<DataPointPage>, httpMock: HttpTestingController, point: object): Promise<void> {
  httpMock.expectOne('/api/data-points/10').flush(point);
  await fixture.whenStable();
  fixture.detectChanges(); // no auto-CD: render the signal-driven template
}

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
    await loadPoint(fixture, httpMock, POINT);

    const el: HTMLElement = fixture.nativeElement;
    // name renders in the title; description lives in the textarea's value
    expect(el.textContent).toContain('temperature');
    expect(el.querySelector('textarea')?.value).toBe('living room sensor');
    // the numeric value sits in the number input; the type is a read-only property
    expect(el.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe('21.5');
    expect(el.textContent).toContain('numeric');
  });

  it('PUTs {name, description} on Save and clears the dirty flag', async () => {
    await loadPoint(fixture, httpMock, POINT);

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
    await loadPoint(fixture, httpMock, POINT);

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

  describe('value editing', () => {
    it('sends a changed numeric value as scalarValue', async () => {
      await loadPoint(fixture, httpMock, POINT);
      const el: HTMLElement = fixture.nativeElement;

      const valueInput = el.querySelector<HTMLInputElement>('input[type="number"]')!;
      valueInput.value = '30';
      valueInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(component.dirty()).toBeTrue();

      el.querySelector<HTMLButtonElement>('button')!.click();

      const put = httpMock.expectOne(req => req.method === 'PUT' && req.url === '/api/data-points/10');
      expect(put.request.body).toEqual({ name: 'temperature', description: 'living room sensor', scalarValue: 30 });
      put.flush({ ...POINT, value: '30' });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.dirty()).toBeFalse();
      expect(component.pointModel().value).toBe('30');
    });

    it('blocks saving a cleared numeric value (the server cannot clear a value)', async () => {
      await loadPoint(fixture, httpMock, POINT);
      const el: HTMLElement = fixture.nativeElement;

      const valueInput = el.querySelector<HTMLInputElement>('input[type="number"]')!;
      valueInput.value = '';
      valueInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(component.valueInvalid()).toBeTrue();
      expect(el.querySelector<HTMLButtonElement>('button')!.disabled).toBeTrue();
    });

    it('edits a string point as text and sends stringValue', async () => {
      await loadPoint(fixture, httpMock, { ...POINT, valueType: 'string', value: 'running' });
      const el: HTMLElement = fixture.nativeElement;

      // the value editor is the input after the name field (no type attribute)
      const inputs = el.querySelectorAll<HTMLInputElement>('input');
      const editor = inputs[inputs.length - 1];
      expect(editor.value).toBe('running');

      editor.value = 'stopped';
      editor.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      el.querySelector<HTMLButtonElement>('button')!.click();

      const put = httpMock.expectOne(req => req.method === 'PUT' && req.url === '/api/data-points/10');
      expect(put.request.body).toEqual({ name: 'temperature', description: 'living room sensor', stringValue: 'stopped' });
      put.flush({ ...POINT, valueType: 'string', value: 'stopped' });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.dirty()).toBeFalse();
    });

    it('edits a boolean point with the toggle and sends booleanValue', async () => {
      await loadPoint(fixture, httpMock, { ...POINT, valueType: 'boolean', value: 'true' });
      const el: HTMLElement = fixture.nativeElement;

      // Material's slide toggle renders a role="switch" button, no inner input
      const switchButton = el.querySelector<HTMLButtonElement>('mat-slide-toggle button')!;
      expect(switchButton.getAttribute('aria-checked')).toBe('true');

      switchButton.click();
      fixture.detectChanges();

      expect(component.pointModel().value).toBe('false');

      // .actions: the switch button above would match a bare 'button' query
      el.querySelector<HTMLButtonElement>('.actions button')!.click();

      const put = httpMock.expectOne(req => req.method === 'PUT' && req.url === '/api/data-points/10');
      expect(put.request.body).toEqual({ name: 'temperature', description: 'living room sensor', booleanValue: false });
      put.flush({ ...POINT, valueType: 'boolean', value: 'false' });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.dirty()).toBeFalse();
    });
  });
});
