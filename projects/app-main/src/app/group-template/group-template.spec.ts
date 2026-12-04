import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';

import { GroupTemplate } from './group-template';
import { provideApi } from '../api/openapi/generated';

/** .NET's default DateTime, as serialized by the real server. */
const EPOCH = '0001-01-01T00:00:00+00:00';

const DEFINITION = {
  points: [{ path: 'site.energy/main', aggregate: 'sum' }],
};

const TEMPLATE = {
  id: 7,
  name: 'monthly-energy',
  description: 'Monthly energy rollup',
  definition: DEFINITION,
  createdAt: EPOCH,
  updatedAt: EPOCH,
  isDeleted: false,
};

describe('GroupTemplate', () => {
  let component: GroupTemplate;
  let fixture: ComponentFixture<GroupTemplate>;
  let httpMock: HttpTestingController;
  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let router: Router;

  beforeEach(async () => {
    dialogSpy = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [GroupTemplate],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApi(''),
        provideRouter([]),
        { provide: MatDialog, useValue: dialogSpy },
      ],
    })
      .compileComponents();

    fixture = TestBed.createComponent(GroupTemplate);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    component = fixture.componentInstance;
    // the page is only ever reached with a routed :id
    fixture.componentRef.setInput('id', '7');
    // detectChanges() runs the effect -> loadTemplate(7)
    // -> GroupTemplateHttpService.getTemplate -> GET /api/point-group-templates/7
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    const req = httpMock.expectOne('/api/point-group-templates/7');
    req.flush(TEMPLATE);
    expect(component).toBeTruthy();
  });

  it('loads the template and pretty-prints the definition into the editor', async () => {
    httpMock.expectOne('/api/point-group-templates/7').flush(TEMPLATE);
    await fixture.whenStable();
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('monthly-energy');
    // the CodeMirror editor mounted and received the pretty-printed jsonb
    expect(el.querySelector('.cm-editor')).toBeTruthy();
    expect(component.model().definitionText).toBe(JSON.stringify(DEFINITION, null, 2));
    expect(component.dirty()).toBeFalse();
  });

  it('PUTs {name, description, definition} on Save and clears the dirty flag', async () => {
    httpMock.expectOne('/api/point-group-templates/7').flush(TEMPLATE);
    await fixture.whenStable();
    fixture.detectChanges();

    const nameInput = fixture.nativeElement.querySelector('input[matInput]');
    nameInput.value = 'renamed';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.dirty()).toBeTrue();

    const saveButton = fixture.nativeElement.querySelector('button[type="submit"]');
    saveButton.click();

    const put = httpMock.expectOne(
      (req) => req.method === 'PUT' && req.url === '/api/point-group-templates/7',
    );
    // definition is sent parsed, not as text
    expect(put.request.body).toEqual({
      name: 'renamed',
      description: 'Monthly energy rollup',
      definition: DEFINITION,
    });
    put.flush({ ...TEMPLATE, name: 'renamed' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.dirty()).toBeFalse();
  });

  it('blocks Save while the definition is not valid JSON', async () => {
    httpMock.expectOne('/api/point-group-templates/7').flush(TEMPLATE);
    await fixture.whenStable();
    fixture.detectChanges();

    component.onDefinitionChange('{ not valid json');
    fixture.detectChanges();

    expect(component.jsonError()).not.toBeNull();
    expect(component.canSave()).toBeFalse();

    const saveButton = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(saveButton.disabled).toBeTrue();
  });

  it('Reset restores the last saved values', async () => {
    httpMock.expectOne('/api/point-group-templates/7').flush(TEMPLATE);
    await fixture.whenStable();
    fixture.detectChanges();

    component.onDefinitionChange('{"points": []}');
    fixture.detectChanges();
    expect(component.dirty()).toBeTrue();

    // .actions order is [Reset, Save] — Reset is the plain button
    const resetButton = fixture.nativeElement.querySelector('.actions button[type="button"]');
    resetButton.click();
    fixture.detectChanges();

    expect(component.dirty()).toBeFalse();
    expect(component.model().definitionText).toBe(JSON.stringify(DEFINITION, null, 2));
  });

  it('deletes the template after confirmation and returns to the list', async () => {
    httpMock.expectOne('/api/point-group-templates/7').flush(TEMPLATE);
    await fixture.whenStable();
    fixture.detectChanges();

    dialogSpy.open.and.returnValue({
      afterClosed: () => of(true),
    } as MatDialogRef<unknown>);
    spyOn(router, 'navigate').and.resolveTo(true);

    const deleteButton = fixture.nativeElement.querySelector('button.delete-btn');
    deleteButton.click();
    await fixture.whenStable();

    const del = httpMock.expectOne(
      (req) => req.method === 'DELETE' && req.url === '/api/point-group-templates/7',
    );
    del.flush(null);
    await fixture.whenStable();

    expect(dialogSpy.open).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/group-templates']);
  });
});
