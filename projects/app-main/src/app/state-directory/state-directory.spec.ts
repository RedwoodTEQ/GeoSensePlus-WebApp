import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSelectChange } from '@angular/material/select';
import { of } from 'rxjs';

import { StateDirectory } from './state-directory';
import { StateDirectoryService, SELECTED_NODE_STORAGE_KEY } from './state-directory.service';
import { ApplyTemplateDialog } from './apply-template-dialog';
import { provideApi } from '../api/openapi/generated';
import { DataPointUpdatesHubService } from '../api/data-point-updates/data-point-updates.hub';
import { FakeDataPointUpdatesHub } from '../../testing/fake-data-point-updates-hub';

/** .NET's default DateTime, as serialized by the real server. */
const EPOCH = '0001-01-01T00:00:00+00:00';

/** root -> Child(2) -> GrandChild(3), the shape the real API returns */
const FOREST = [
  {
    id: 1,
    name: 'Root',
    parentId: null,
    description: null,
    children: [
      {
        id: 2,
        name: 'Child',
        parentId: 1,
        description: null,
        children: [
          {
            id: 3,
            name: 'GrandChild',
            parentId: 2,
            description: null,
            children: [],
            createdAt: EPOCH,
            updatedAt: EPOCH,
            isDeleted: false,
          },
        ],
        createdAt: EPOCH,
        updatedAt: EPOCH,
        isDeleted: false,
      },
    ],
    createdAt: EPOCH,
    updatedAt: EPOCH,
    isDeleted: false,
  },
];

describe('StateDirectory', () => {
  let component: StateDirectory;
  let fixture: ComponentFixture<StateDirectory>;
  let httpMock: HttpTestingController;
  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let hub: FakeDataPointUpdatesHub;

  beforeEach(async () => {
    // the persisted selection leaks across tests (same-origin Karma context,
    // and onNodeClicked now writes it) — always start clean
    localStorage.removeItem(SELECTED_NODE_STORAGE_KEY);

    dialogSpy = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    hub = new FakeDataPointUpdatesHub();

    await TestBed.configureTestingModule({
      imports: [StateDirectory],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApi(''),
        { provide: MatDialog, useValue: dialogSpy },
        { provide: DataPointUpdatesHubService, useValue: hub },
      ],
    })
    .compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  /** Create the page — tests that seed the persisted selection do so first. */
  function createComponent(): void {
    fixture = TestBed.createComponent(StateDirectory);
    component = fixture.componentInstance;
    // detectChanges() triggers ngAfterViewInit -> setNewData() -> loadData()
    // -> StateDirectoryHttpService.getGroupTree(ROOT_GROUP_ID = null)
    // -> GET /api/point-groups (id omitted -> every root group tree)
    fixture.detectChanges();
  }

  afterEach(() => {
    localStorage.removeItem(SELECTED_NODE_STORAGE_KEY);
    httpMock.verify();
  });

  it('should create', () => {
    createComponent();
    const req = httpMock.expectOne('/api/point-groups');
    req.flush([]); // empty forest -> empty tree
    expect(component).toBeTruthy();
  });

  it('shows the point list in the right pane when a node is clicked', async () => {
    createComponent();
    const req = httpMock.expectOne('/api/point-groups');
    req.flush([]);
    await fixture.whenStable();

    // no node selected yet -> hint only, no point-list instantiated
    expect(fixture.nativeElement.querySelector('app-point-list')).toBeNull();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();

    // the clicked node's id becomes the groupId -> points are fetched
    expect(fixture.nativeElement.querySelector('app-point-list')).not.toBeNull();
    const pointsReq = httpMock.expectOne('/api/point-groups/2/points');
    pointsReq.flush([]);
    // the click also queries the group's full path for the expansion panel
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');
  });

  it('shows the selected group\'s full path in the expansion panel', async () => {
    createComponent();
    const req = httpMock.expectOne('/api/point-groups');
    req.flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 3, name: 'GrandChild', isExpanded: false });
    fixture.detectChanges();

    httpMock.expectOne('/api/point-groups/3/points').flush([]);
    httpMock.expectOne('/api/point-groups/3/path').flush('Root/Child/GrandChild');
    await fixture.whenStable();
    fixture.detectChanges(); // render the path signal into the panel

    const panel = fixture.nativeElement.querySelector('mat-expansion-panel');
    expect(panel).not.toBeNull();
    expect(panel.textContent).toContain('Root/Child/GrandChild');
  });

  it('subscribes to the selected group and shows the returned topic', async () => {
    createComponent();
    const req = httpMock.expectOne('/api/point-groups');
    req.flush([]);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    // subscribe() issues the POST synchronously; flush it, then await
    const subscribing = component.subscribe();
    const subReq = httpMock.expectOne('/api/point-groups/2/subscribe');
    subReq.flush({ topic: 'gsp/root/child', outboundClientIds: ['client-1'] });
    await subscribing;
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('topic: gsp/root/child');
  });

  it('maps the forest payload to a node hierarchy', async () => {
    createComponent();
    const req = httpMock.expectOne('/api/point-groups');
    req.flush(FOREST);
    await fixture.whenStable();

    const tree = TestBed.inject(StateDirectoryService).getTreeData();
    expect(tree.length).toBe(1);
    expect(tree[0].id).toBe(1);
    expect(tree[0].name).toBe('Root');
    // sub-groups become child nodes; a childless group is a leaf
    expect(tree[0].children?.map((n) => n.name)).toEqual(['Child']);
    expect(tree[0].children?.[0].id).toBe(2);
    expect(tree[0].children?.[0].children?.map((n) => n.name)).toEqual(['GrandChild']);
    expect(tree[0].children?.[0].children?.[0].children).toBeUndefined();
  });

  it('restores the selected node, its pane and the ancestor path from localStorage', async () => {
    // seed the persisted selection before the service is constructed, the
    // way a previous session's click would have left it (GrandChild: 3)
    localStorage.setItem(SELECTED_NODE_STORAGE_KEY, '3');
    createComponent();

    const req = httpMock.expectOne('/api/point-groups');
    req.flush(FOREST);
    await fixture.whenStable();  // flushes the restore timers
    fixture.detectChanges();     // render the @if (selectedNode()) block

    // right pane restored
    expect(component.selectedNode()?.id).toBe(3);
    expect(fixture.nativeElement.querySelector('app-point-list')).not.toBeNull();
    httpMock.expectOne('/api/point-groups/3/points').flush([]);
    // the restored selection also fetches its path for the panel
    httpMock.expectOne('/api/point-groups/3/path').flush('Root/Child/GrandChild');

    // tree highlight restored
    expect(component.tree1?.selectedNodeId()).toBe(3);
    expect(fixture.nativeElement.querySelector('[data-node-id="3"].node-selected')).not.toBeNull();

    // the ancestor path (Root, Child) was expanded
    const [root] = component.tree1!.getData();
    const child = root.children![0];
    expect(root.isExpanded).toBeTrue();
    expect(child.isExpanded).toBeTrue();
  });

  it('drops a persisted selection whose group no longer exists', async () => {
    localStorage.setItem(SELECTED_NODE_STORAGE_KEY, '999');
    createComponent();

    const req = httpMock.expectOne('/api/point-groups');
    req.flush(FOREST);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.selectedNode()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-point-list')).toBeNull();
    expect(TestBed.inject(StateDirectoryService).getSelectedNodeId()).toBeUndefined();
    expect(localStorage.getItem(SELECTED_NODE_STORAGE_KEY)).toBeNull();
  });

  it('applies a picked template, then reloads the tree and the point list', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    // dialog confirms with a template picked
    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ templateId: 5, name: 'pump', number: 2 }),
    } as MatDialogRef<unknown>);

    // the context-menu item picked on node 2 — the right-clicked node is
    // the target, independent of the selection
    component.onMenuAction({ node: { id: 2, name: 'Child', isExpanded: false }, action: 'apply-template' });

    // let the dialog-close promise resolve before the POST is issued
    await new Promise((resolve) => setTimeout(resolve, 0));
    const applyReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url === '/api/point-groups/2/apply-template',
    );
    expect(applyReq.request.body).toEqual({ templateId: 5, name: 'pump', number: 2 });
    applyReq.flush([]);

    // applyTemplate() refreshes the tree …
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock.expectOne('/api/point-groups').flush(FOREST);

    // … and bumps the point-list reload tick
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.applying()).toBeFalse();
    expect(component.panelError()).toBeNull();
    expect(component.pointListReloadTick()).toBe(1);
  });

  it('shows a panel error when applying fails', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ templateId: 5, name: 'pump' }),
    } as MatDialogRef<unknown>);

    const applying = component.openApplyTemplateDialog();
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock
      .expectOne((req) => req.method === 'POST' && req.url === '/api/point-groups/2/apply-template')
      .flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    await applying;
    fixture.detectChanges();

    expect(component.panelError()).toBe('Failed to apply template');
    expect(component.applying()).toBeFalse();
    // failed apply does not bump the point-list reload
    expect(component.pointListReloadTick()).toBe(0);
  });

  it('saves a node as a template via the dialog', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    // the right-clicked node is the target, independent of the selection
    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ name: 'pump-line' }),
    } as MatDialogRef<unknown>);

    component.onMenuAction({ node: { id: 2, name: 'Child', isExpanded: false }, action: 'save-as-template' });

    await new Promise((resolve) => setTimeout(resolve, 0));
    const saveReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url === '/api/point-groups/2/save-as-template',
    );
    expect(saveReq.request.body).toEqual({ name: 'pump-line' });
    saveReq.flush({ id: 7, name: 'pump-line' });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(component.savingTemplate()).toBeFalse();
    expect(component.panelError()).toBeNull();
    // templates live outside the tree: only the tree load ran, no re-fetch
    httpMock.verify();
  });

  it('does not save a template when the dialog is dismissed', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    dialogSpy.open.and.returnValue({
      afterClosed: () => of(undefined),
    } as MatDialogRef<unknown>);

    await component.openSaveAsTemplateDialog({ id: 2, name: 'Child', isExpanded: false });

    expect(component.savingTemplate()).toBeFalse();
    // dismissed dialog issues no POST
    httpMock.verify();
  });

  it('shows a panel error when saving as template fails', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ name: 'pump-line' }),
    } as MatDialogRef<unknown>);

    const saving = component.openSaveAsTemplateDialog({ id: 2, name: 'Child', isExpanded: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock
      .expectOne((req) => req.method === 'POST' && req.url === '/api/point-groups/2/save-as-template')
      .flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    await saving;

    expect(component.panelError()).toBe('Failed to save group as template');
    expect(component.savingTemplate()).toBeFalse();
  });

  it('adds a point via the dialog, then reloads the point list', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    // dialog confirms with a name and a value type
    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ name: 'temp', valueType: 'numeric' }),
    } as MatDialogRef<unknown>);

    const adding = component.openAddPointDialog();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // POST /api/data-points carries the dialog's fields and the group id
    const addReq = httpMock.expectOne(
      (req) => req.method === 'POST' && req.url === '/api/data-points',
    );
    expect(addReq.request.body).toEqual({ name: 'temp', groupId: 2, valueType: 'numeric' });
    addReq.flush({ id: 9, name: 'temp', groupId: 2, valueType: 'numeric' });

    await adding;
    // the bumped reload tick re-fetches the point list
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    await fixture.whenStable();

    expect(component.addingPoint()).toBeFalse();
    expect(component.panelError()).toBeNull();
    // the created point shows up in the list via the reload tick
    expect(component.pointListReloadTick()).toBe(1);
  });

  it('does not add a point when the dialog is dismissed', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    dialogSpy.open.and.returnValue({
      afterClosed: () => of(undefined),
    } as MatDialogRef<unknown>);

    await component.openAddPointDialog();

    expect(component.addingPoint()).toBeFalse();
    expect(component.pointListReloadTick()).toBe(0);
    // dismissed dialog issues no POST
    httpMock.verify();
  });

  it('shows a panel error when adding a point fails', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ name: 'temp', valueType: 'numeric' }),
    } as MatDialogRef<unknown>);

    const adding = component.openAddPointDialog();
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock
      .expectOne((req) => req.method === 'POST' && req.url === '/api/data-points')
      .flush('Server error', { status: 500, statusText: 'Internal Server Error' });
    await adding;
    fixture.detectChanges();

    expect(component.panelError()).toBe('Failed to create point');
    expect(component.addingPoint()).toBeFalse();
    // failed add does not bump the point-list reload
    expect(component.pointListReloadTick()).toBe(0);
  });

  it('deletes the confirmed group with its subtree and clears the selection when it was deleted', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    spyOn(window, 'confirm').and.returnValue(true);
    component.onMenuAction({
      node: {
        id: 2, name: 'Child', isExpanded: false,
        children: [{ id: 3, name: 'GrandChild', isExpanded: false }],
      },
      action: 'delete',
    });
    expect(window.confirm).toHaveBeenCalledWith('Delete group "Child" and all its sub-groups?');

    // let the handler's promise reach the HTTP call, then answer the DELETE
    await new Promise((resolve) => setTimeout(resolve, 0));
    const delReq = httpMock.expectOne(
      (req) => req.method === 'DELETE' && req.url === '/api/point-groups/2',
    );
    expect(delReq.request.params.get('deleteWithChildren')).toBe('true');
    delReq.flush(null);

    // deleteGroup() re-fetches the tree — now without the deleted subtree
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock.expectOne('/api/point-groups').flush([]);
    // let the refresh continuation settle (reload + selection clear), then
    // give the stability check a fresh macrotask to report on
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    // the selected node (2) was inside the deleted subtree: right pane emptied
    expect(component.selectedNode()).toBeNull();
    expect(TestBed.inject(StateDirectoryService).getSelectedNodeId()).toBeUndefined();
    expect(fixture.nativeElement.querySelector('app-point-list')).toBeNull();
  });

  it('does not delete when the confirmation is dismissed', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    spyOn(window, 'confirm').and.returnValue(false);
    component.onMenuAction({ node: { id: 2, name: 'Child', isExpanded: false }, action: 'delete' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect(window.confirm).toHaveBeenCalled();
    // afterEach's httpMock.verify() asserts no DELETE was issued
  });

  it('renames the prompted group, refreshes the tree and follows it in the right pane', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
    fixture.detectChanges();
    httpMock.expectOne('/api/point-groups/2/points').flush([]);
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');

    spyOn(window, 'prompt').and.returnValue('Renamed');
    component.onMenuAction({ node: { id: 2, name: 'Child', isExpanded: false }, action: 'rename' });
    expect(window.prompt).toHaveBeenCalledWith('Rename group "Child"', 'Child');

    // let the handler's promise reach the HTTP call, then answer the PUT
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock
      .expectOne((req) => req.method === 'PUT' && req.url === '/api/point-groups/2')
      .flush({ id: 2, name: 'Renamed', parentId: 1, description: null });

    // updateGroup() re-fetches the tree, then the pane re-loads its path
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock.expectOne('/api/point-groups/2/path').flush('Root/Renamed');
    await fixture.whenStable();
    fixture.detectChanges();

    // the renamed node was selected: signal name and server path both follow
    expect(component.selectedNode()?.name).toBe('Renamed');
    expect(component.path()).toBe('Root/Renamed');
    expect(component.panelError()).toBeNull();
  });

  it('does not rename when the prompt is dismissed, blank or unchanged', async () => {
    createComponent();
    httpMock.expectOne('/api/point-groups').flush(FOREST);
    await fixture.whenStable();

    const promptSpy = spyOn(window, 'prompt');

    promptSpy.and.returnValue(null);  // dismissed
    component.onMenuAction({ node: { id: 2, name: 'Child', isExpanded: false }, action: 'rename' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    promptSpy.and.returnValue('   ');  // blank
    component.onMenuAction({ node: { id: 2, name: 'Child', isExpanded: false }, action: 'rename' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    promptSpy.and.returnValue('Child');  // unchanged
    component.onMenuAction({ node: { id: 2, name: 'Child', isExpanded: false }, action: 'rename' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect(promptSpy).toHaveBeenCalledTimes(3);
    // afterEach's httpMock.verify() asserts no PUT was issued
  });

  describe('live point values (data-points hub)', () => {
    /** Create the page, select a group and answer all of its initial requests. */
    async function openWithSelectedGroup(): Promise<void> {
      createComponent();
      httpMock.expectOne('/api/point-groups').flush(FOREST);
      await fixture.whenStable();

      component.onNodeClicked({ id: 2, name: 'Child', isExpanded: false });
      fixture.detectChanges();
      httpMock.expectOne('/api/point-groups/2/points').flush([]);
      httpMock.expectOne('/api/point-groups/2/path').flush('Root/Child');
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** The panel's Live button, whatever its current label is. */
    function liveButton(): HTMLButtonElement {
      const buttons = Array.from(
        fixture.nativeElement.querySelectorAll('.panel-actions button'),
      ) as HTMLButtonElement[];
      return buttons.find((b) => /^(Live|Stop live|Retry live)$/.test((b.textContent ?? '').trim()))!;
    }

    it('is off by default: no hub connection, no status chip', async () => {
      await openWithSelectedGroup();

      expect(hub.startCalls).toBe(0);
      expect(liveButton().textContent).toContain('Live');
      expect(fixture.nativeElement.querySelector('.live-status')).toBeNull();
    });

    it('Live connects the hub and shows the connection state; Stop live disconnects', async () => {
      await openWithSelectedGroup();

      liveButton().click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(hub.startCalls).toBe(1);
      expect(liveButton().textContent).toContain('Stop live');
      expect(fixture.nativeElement.querySelector('.live-status.connected').textContent).toContain('live');

      liveButton().click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(hub.stopCalls).toBe(1);
      expect(liveButton().textContent).toContain('Live');
      expect(fixture.nativeElement.querySelector('.live-status')).toBeNull();
    });

    it('shows the status as stale while the hub is reconnecting', async () => {
      await openWithSelectedGroup();
      liveButton().click();
      await fixture.whenStable();

      hub.state.set('reconnecting');
      fixture.detectChanges();

      const status = fixture.nativeElement.querySelector('.live-status.reconnecting');
      expect(status.textContent).toContain('stale');
    });

    it('offers a retry instead of Stop when the first connect failed', async () => {
      await openWithSelectedGroup();

      // first attempt fails: live stays on, but the user must not be told values are live
      hub.failNextStart = true;
      liveButton().click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(hub.startCalls).toBe(1);
      expect(liveButton().textContent).toContain('Retry live');
      expect(fixture.nativeElement.querySelector('.live-status.disconnected').textContent).toContain('stale');

      // second click retries rather than switching live off
      liveButton().click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(hub.startCalls).toBe(2);
      expect(liveButton().textContent).toContain('Stop live');
    });

    it('disconnects the hub when the page is destroyed', async () => {
      await openWithSelectedGroup();
      liveButton().click();
      await fixture.whenStable();
      expect(hub.stopCalls).toBe(0);

      fixture.destroy();

      expect(hub.stopCalls).toBe(1);
    });
  });
});

const TEMPLATES = [
  {
    id: 5,
    name: 'monthly-energy',
    description: 'Monthly energy rollup',
    definition: { points: [] },
    createdAt: EPOCH,
    updatedAt: EPOCH,
    isDeleted: false,
  },
  {
    id: 6,
    name: 'temps',
    description: null,
    definition: null,
    createdAt: EPOCH,
    updatedAt: EPOCH,
    isDeleted: false,
  },
];

describe('ApplyTemplateDialog', () => {
  let component: ApplyTemplateDialog;
  let fixture: ComponentFixture<ApplyTemplateDialog>;
  let dialogRefSpy: jasmine.SpyObj<MatDialogRef<ApplyTemplateDialog>>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    dialogRefSpy = jasmine.createSpyObj<MatDialogRef<ApplyTemplateDialog>>('MatDialogRef', [
      'close',
    ]);

    await TestBed.configureTestingModule({
      imports: [ApplyTemplateDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApi(''),
        { provide: MatDialogRef, useValue: dialogRefSpy },
        { provide: MAT_DIALOG_DATA, useValue: { groupName: 'Child' } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ApplyTemplateDialog);
    httpMock = TestBed.inject(HttpTestingController);
    component = fixture.componentInstance;
    // detectChanges() runs ngOnInit -> getTemplates
    // -> GET /api/point-group-templates
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  /** Flush the template-list request every test issues on init. */
  function flushTemplates(): void {
    httpMock.expectOne('/api/point-group-templates').flush(TEMPLATES);
  }

  it('loads the template list on open', async () => {
    flushTemplates();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.templates()?.length).toBe(2);
    expect(fixture.nativeElement.querySelector('mat-select')).toBeTruthy();
    // the dialog carries the group context in its title area
    expect(fixture.nativeElement.textContent).toContain('Child');
  });

  it('stays invalid until both a template and a name are chosen, then closes with the payload', async () => {
    flushTemplates();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.isValid()).toBeFalse();

    // template picked, name still empty
    component.onTemplateSelected({ value: 5 } as MatSelectChange);
    fixture.detectChanges();
    expect(component.isValid()).toBeFalse();

    const nameInput: HTMLInputElement = fixture.nativeElement.querySelector('input[name="name"]');
    nameInput.value = '  pump  ';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.isValid()).toBeTrue();

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    // name trimmed; number defaults to 1
    expect(dialogRefSpy.close).toHaveBeenCalledWith({ templateId: 5, name: 'pump', number: 1 });
  });

  it('omits number from the payload when left blank', async () => {
    flushTemplates();
    await fixture.whenStable();
    fixture.detectChanges();

    component.onTemplateSelected({ value: 6 } as MatSelectChange);
    const nameInput: HTMLInputElement = fixture.nativeElement.querySelector('input[name="name"]');
    nameInput.value = 'pump';
    nameInput.dispatchEvent(new Event('input'));
    const numberInput: HTMLInputElement =
      fixture.nativeElement.querySelector('input[name="number"]');
    numberInput.value = '';
    numberInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(dialogRefSpy.close).toHaveBeenCalledWith({ templateId: 6, name: 'pump' });
  });

  it('rejects non-whole numbers', async () => {
    flushTemplates();
    await fixture.whenStable();
    fixture.detectChanges();

    component.onTemplateSelected({ value: 5 } as MatSelectChange);
    const nameInput: HTMLInputElement = fixture.nativeElement.querySelector('input[name="name"]');
    nameInput.value = 'pump';
    nameInput.dispatchEvent(new Event('input'));
    const numberInput: HTMLInputElement =
      fixture.nativeElement.querySelector('input[name="number"]');
    numberInput.value = '2.5';
    numberInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.isValid()).toBeFalse();
    expect(component.numberError()).toContain('whole number');
  });

  it('cancel closes the dialog without a selection', () => {
    flushTemplates();

    component.cancel();

    expect(dialogRefSpy.close).toHaveBeenCalledWith(undefined);
  });
});
