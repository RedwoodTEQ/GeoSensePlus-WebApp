import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { StateDirectory } from './state-directory';
import { StateDirectoryService } from './state-directory.service';
import { provideApi } from '../api/openapi/generated';

/** .NET's default DateTime, as serialized by the real server. */
const EPOCH = '0001-01-01T00:00:00+00:00';

describe('StateDirectory', () => {
  let component: StateDirectory;
  let fixture: ComponentFixture<StateDirectory>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StateDirectory],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideApi('')],
    })
    .compileComponents();

    fixture = TestBed.createComponent(StateDirectory);
    httpMock = TestBed.inject(HttpTestingController);
    component = fixture.componentInstance;
    // detectChanges() triggers ngAfterViewInit -> setNewData() -> loadData()
    // -> StateDirectoryHttpService.getGroupTree(ROOT_GROUP_ID = null)
    // -> GET /api/point-groups (id omitted -> every root group tree)
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    const req = httpMock.expectOne('/api/point-groups');
    req.flush([]); // empty forest -> empty tree
    expect(component).toBeTruthy();
  });

  it('shows the point list in the right pane when a node is clicked', async () => {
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
  });

  it('maps the forest payload to a node hierarchy', async () => {
    const req = httpMock.expectOne('/api/point-groups');
    req.flush([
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
    ]);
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
});
