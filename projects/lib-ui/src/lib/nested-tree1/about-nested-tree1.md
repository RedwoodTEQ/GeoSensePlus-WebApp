# NestedTree1

An Angular Material nested tree with extras you usually have to build yourself:
row selection, a right-click context menu, and helpers to load data and restore
a selection (expand the path and scroll into view).

## Data shape

The tree works with `NodeData` objects:

```ts
interface NodeData {
  id: number;          // must be unique — used for tracking and expansion state
  name: string;        // the label shown on the row
  isExpanded: boolean; // nodes with true here are expanded after setData()
  children?: NodeData[];   // absent or empty = a leaf node
}
```

## Basic usage

```ts
export class SomePage {
  @ViewChild(NestedTree1) tree!: NestedTree1;

  loadNodes() {
    this.tree.setData([
      { id: 1, name: 'Root', isExpanded: true, children: [
        { id: 11, name: 'Child', isExpanded: false },
      ]},
    ]);
  }

  onNodeClicked(node: NodeData) { /* left-click on a row */ }
  onExpandedChanged(e: {id: number, expand: boolean}) { /* keep your own expand state */ }
  onMenuAction(e: TreeMenuEvent) {
    // e.node — the node the menu was opened on
    // e.action — 'add' | 'delete' | 'rename' | 'apply-template'
  }
}
```

```html
<lib-nested-tree1
  (nodeClicked)="onNodeClicked($event)"
  (expandedChanged)="onExpandedChanged($event)"
  (menuAction)="onMenuAction($event)" />
```

## Features

- **Click a row** → the row stays highlighted and `nodeClicked` emits the node.
- **Right-click a row** → a small context menu opens at the cursor with
  `add` / `delete` / `rename` / `apply-template` (item list via the `menuItems`
  input). Picking an item emits `menuAction` with the node
  and the action; the component only reports, it does not change the data.
- **Expand / collapse** → `expandedChanged` emits `{id, expand}` so the host can
  update its copy of the data (the tree renders from `isExpanded` on reload).
- **Selection restore** → `selectNode(id)` highlights a node, expands its
  ancestors, and scrolls it into view — useful after navigating back to a page.

## Public API

| Member | Description |
|---|---|
| `setData(nodes)` | Replace the whole tree; then expands nodes where `isExpanded` is true. |
| `reloadData(nodes?)` | Force a UI refresh; pass new data or reuse the current data. |
| `getData()` | Return the current data array. |
| `expandAll()` | Expand every node. |
| `selectNode(id, opts?)` | Select a node by id. `opts: {expandPath?: boolean, scroll?: boolean}` (both default to true). Returns `false` when the id is not in the data. |
| `detectChanges()` | Manually run change detection, then apply `isExpanded` state again. |

## Inputs

| Input | Type | Description |
|---|---|---|
| `menuItems` | `TreeMenuItem[]` (`{action, label}`) | Items of the node context menu. Defaults to Add Group / Delete Group / Rename Group. |

## Outputs

| Output | Emits |
|---|---|
| `nodeClicked` | `NodeData` — the clicked row. |
| `expandedChanged` | `{id: number, expand: boolean}` — a node was expanded or collapsed. |
| `menuAction` | `TreeMenuEvent` (`{node, action}`) — a context-menu item was picked. |
