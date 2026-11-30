import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NestedTree1, NodeData } from './nested-tree1';

/** root -> child -> grandchild, all collapsed */
const TREE: NodeData[] = [
  {
    id: 1,
    name: 'Root',
    isExpanded: false,
    children: [
      {
        id: 2,
        name: 'Child',
        isExpanded: false,
        children: [{ id: 3, name: 'GrandChild', isExpanded: false }],
      },
    ],
  },
];

describe('NestedTree1', () => {
  let component: NestedTree1;
  let fixture: ComponentFixture<NestedTree1>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NestedTree1]
    })
    .compileComponents();

    fixture = TestBed.createComponent(NestedTree1);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('selects the node and returns true', async () => {
    component.setData(TREE);
    await fixture.whenStable();

    expect(component.selectNode(2, {scroll: false})).toBeTrue();
    expect(component.selectedNodeId()).toBe(2);
  });

  it('returns false and keeps the previous selection for an unknown id', async () => {
    component.setData(TREE);
    await fixture.whenStable();
    component.selectNode(2, {scroll: false});

    expect(component.selectNode(99, {scroll: false})).toBeFalse();
    expect(component.selectedNodeId()).toBe(2);
  });

  it('expands the ancestor path and emits expandedChanged for each ancestor', async () => {
    component.setData(TREE);
    await fixture.whenStable();

    const emissions: {id: number, expand: boolean}[] = [];
    component.expandedChanged.subscribe((e) => emissions.push(e));

    expect(component.selectNode(3, {expandPath: true, scroll: false})).toBeTrue();
    await fixture.whenStable();

    // ancestors only — not the selected leaf itself
    expect(emissions).toContain({id: 1, expand: true});
    expect(emissions).toContain({id: 2, expand: true});
    expect(emissions).not.toContain({id: 3, expand: true});

    // the ancestors' data is flagged expanded (drives the expansion walk)
    const [root] = component.getData();
    const child = root.children![0];
    expect(root.isExpanded).toBeTrue();
    expect(child.isExpanded).toBeTrue();
  });
});
