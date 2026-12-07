import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NestedTree1, NodeData, TreeMenuEvent } from './nested-tree1';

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

  describe('context menu', () => {
    /** the menu is rendered by the CDK overlay in <body>, not inside the component */
    const menuEl = () => document.querySelector<HTMLElement>('.tree-context-menu');
    const menuText = () => menuEl()?.innerText ?? '';

    /** right-click a tree row (by node id) at viewport coordinates (100, 100) */
    async function rightClick(id: number, x = 100, y = 100) {
      const row = fixture.nativeElement.querySelector(`[data-node-id="${id}"]`);
      expect(row).withContext(`row ${id} is rendered`).not.toBeNull();
      row.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, button: 2, clientX: x, clientY: y}));
      fixture.detectChanges();
      await fixture.whenStable();   // let the overlay attach and position the menu
    }

    function clickMenuItem(label: string) {
      const item = Array.from(menuEl()!.querySelectorAll<HTMLElement>('.tree-context-menu__item'))
        .find((el) => el.innerText.trim() === label);
      expect(item).withContext(`menu item "${label}"`).toBeDefined();
      item!.click();
      fixture.detectChanges();
    }

    beforeEach(async () => {
      component.setData(TREE);
      await fixture.whenStable();
    });

    it('opens at the cursor on right-click, without changing the selection', async () => {
      await rightClick(1);

      expect(menuText()).toContain('Add Group');
      expect(component.selectedNodeId()).toBeUndefined();

      // CDK opens the menu 2px down-right of the cursor point
      const rect = menuEl()!.getBoundingClientRect();
      expect(rect.left).toBe(102);
      expect(rect.top).toBe(102);
    });

    it('stays inside the viewport when opened at the bottom-right corner', async () => {
      // no size estimate is involved: the overlay measures the rendered menu
      await rightClick(1, window.innerWidth - 3, window.innerHeight - 3);

      const rect = menuEl()!.getBoundingClientRect();
      expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
      expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(rect.left).toBeGreaterThan(100);   // pushed back from the right edge
      expect(rect.top).toBeGreaterThan(100);    // ... and from the bottom edge
    });

    it('moves to the other node when another row is right-clicked', async () => {
      await rightClick(1);
      component.selectNode(2, {scroll: false});
      await fixture.whenStable();
      await rightClick(2, 120, 140);

      expect(document.querySelectorAll('.tree-context-menu').length).toBe(1);
      expect(menuEl()!.getBoundingClientRect().left).toBe(122);
    });

    it('emits menuAction with the right-clicked node when an item is picked, then closes', async () => {
      const emissions: TreeMenuEvent[] = [];
      component.menuAction.subscribe((e) => emissions.push(e));

      await rightClick(1);
      clickMenuItem('Rename Group');
      await fixture.whenStable();

      expect(emissions).toEqual([{node: TREE[0], action: 'rename'}]);
      expect(menuEl()).toBeNull();
    });

    it('closes on an outside click without emitting menuAction', async () => {
      const emissions: TreeMenuEvent[] = [];
      component.menuAction.subscribe((e) => emissions.push(e));

      await rightClick(1);
      expect(menuEl()).not.toBeNull();

      document.body.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(menuEl()).toBeNull();
      expect(emissions).toEqual([]);
    });
  });
});
