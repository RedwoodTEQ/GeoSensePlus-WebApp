import {
  ChangeDetectionStrategy,
  Component,
  ChangeDetectorRef,
  ElementRef,
  inject,
  ViewChild,
  ViewRef,
  input,
  output,
  signal
} from '@angular/core';
import {MatTreeModule, MatTree, MatTreeNestedDataSource} from '@angular/material/tree';
import {MatIconModule} from '@angular/material/icon';
import {MatButtonModule} from '@angular/material/button';
import {DragDropModule } from '@angular/cdk/drag-drop';
import {CdkMenuModule} from '@angular/cdk/menu';
import {CommonModule} from '@angular/common';
import {CdkContextMenu1} from '../cdk-context-menu1/cdk-context-menu1';

export interface NodeData {
  id: number;
  name: string;
  isExpanded: boolean;
  children?: NodeData[];
}

/** actions offered by the node context menu */
export type TreeMenuAction = 'add' | 'delete' | 'rename' | 'apply-template' | 'save-as-template';

/** one item of the node context menu */
export interface TreeMenuItem {
  action: TreeMenuAction;
  label: string;
}

/** emitted when a context-menu item is picked for a node */
export interface TreeMenuEvent {
  node: NodeData;
  action: TreeMenuAction;
}

@Component({
  selector: 'lib-nested-tree1',
  imports: [
    MatTreeModule,
    MatButtonModule,
    MatIconModule,
    DragDropModule,
    CdkMenuModule,
    CdkContextMenu1,
    CommonModule    // _note: for json pipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nested-tree1.html',
  styleUrl: './nested-tree1.scss'
})
export class NestedTree1 {
  constructor(private cdr: ChangeDetectorRef) {
  }

  private readonly elementRef = inject(ElementRef<HTMLElement>);

  @ViewChild('tree') tree: MatTree<NodeData> | undefined;
  dataSource : MatTreeNestedDataSource<NodeData> = new MatTreeNestedDataSource<NodeData>;

  childrenAccessor = (node: NodeData) => node.children ?? [];
  hasChild = (_: number, node: NodeData) => !!node.children && node.children.length > 0;
  trackByFn = (index: number, node: NodeData) => node.id;
  expansionKeyFn = (node: NodeData) => node.id;

  nodeClicked = output<NodeData>();

  /** id of the last clicked node; its row stays highlighted until another node is clicked */
  selectedNodeId = signal<number | undefined>(undefined);

  onClick(nodeData: NodeData){
    this.selectedNodeId.set(nodeData.id);
    this.nodeClicked.emit(nodeData);
  }

  menuAction = output<TreeMenuEvent>();

  /** context-menu items; hosts can override via [menuItems] binding */
  menuItems = input<TreeMenuItem[]>([
    { action: 'add',    label: 'Add Group' },
    { action: 'delete', label: 'Delete Group' },
    { action: 'rename', label: 'Rename Group' },
  ]);

  /** the node the context menu was opened for (null while the menu is closed) */
  contextMenuNode = signal<NodeData | null>(null);

  /**
   * The CDK context-menu trigger (cdkContextMenuTriggerFor) on the node rows opens
   * the menu at the cursor and keeps it inside the viewport; this only records which
   * node it was opened for. It runs before the menu content is rendered.
   * (No selection change: only a left-click sets the highlight.)
   */
  onContextMenuOpened(nodeData: NodeData) {
    this.contextMenuNode.set(nodeData);
  }

  onMenuItemClicked(action: TreeMenuAction) {
    const node = this.contextMenuNode();
    if (node) {
      this.contextMenuNode.set(null);
      this.menuAction.emit({node, action});
    }
  }

  /** the shared menu's itemPick callback (a bare method reference would lose `this`) */
  readonly menuPicked = (action: TreeMenuAction) => this.onMenuItemClicked(action);

  expandedChanged = output<{id: number, expand: boolean}>();
  onExpandedChange(nodeId: number, expanded: boolean) {
    this.expandedChanged.emit( {id: nodeId, expand: expanded} );
  }

  public expandAll(){
    this.tree?.expandAll();
  }
  
  public getData():NodeData[] {
    return this.dataSource.data;
  }

  public setData(newData: NodeData[]) {
    this.dataSource.data = newData;

    // After setting data, expand nodes that should be initially expanded
    setTimeout(() => {
      this.expandNodesBasedOnState(newData);
    });
  }

  public reloadData(newData: NodeData[] | null = null){
    let _data = this.dataSource.data;
    if (newData != null) {
      _data = newData;
    }
    this.dataSource.data = [];  // to trigger change detection to refresh UI
    this.dataSource.data = _data;
  }

  public detectChanges(){
    this.cdr.detectChanges();

    // After setting data, expand nodes that should be initially expanded
    setTimeout(() => {
      this.expandNodesBasedOnState(this.dataSource.data);
    });
  }

  /**
   * Depth-first search for the node with `id`; returns the path from the
   * root to it as [root, ..., node], or null when no such node exists.
   */
  private findNodePath(nodes: NodeData[], id: number, path: NodeData[]): NodeData[] | null {
    for (const node of nodes) {
      path.push(node);
      if (node.id === id) {
        return path;
      }
      const found = this.findNodePath(node.children ?? [], id, path);
      if (found) {
        return found;
      }
      path.pop();
    }
    return null;
  }

  /**
   * Programmatically select (highlight) the node with `id`, optionally
   * expand its ancestor path and scroll it into view — e.g. to restore a
   * selection when the host re-creates this component after navigation.
   * Returns false (selection untouched) when no such node exists in the
   * current data; the caller owns the stale-id policy.
   *
   * For each expanded ancestor, `isExpanded` is set locally AND
   * `expandedChanged` is emitted, so hosts keep their expansion bookkeeping
   * through the same output they already handle for user toggles. (The
   * tree's own node-level expandedChange cannot be relied on here: CDK only
   * emits it for rows that are currently rendered, and on restore the
   * ancestors are not rendered yet.)
   */
  public selectNode(id: number, opts?: {expandPath?: boolean; scroll?: boolean}): boolean {
    const path = this.findNodePath(this.dataSource.data, id, []);
    if (!path) return false;

    this.selectedNodeId.set(id);

    if (opts?.expandPath !== false) {
      for (const ancestor of path.slice(0, -1)) {
        ancestor.isExpanded = true;
        this.expandedChanged.emit({id: ancestor.id, expand: true});
      }
    }

    // Timer registered after setData's (same tick) -> runs after it; both
    // expansion walks are idempotent (expansionKey is node.id).
    setTimeout(() => {
      this.expandNodesBasedOnState(this.dataSource.data);
      if (!(this.cdr as ViewRef).destroyed) {
        this.cdr.detectChanges();
      }
      if (opts?.scroll !== false) {
        // nested timer: the expanded rows must be rendered (and laid out)
        // before scrolling to the target
        setTimeout(() => {
          this.elementRef.nativeElement
            .querySelector(`[data-node-id="${id}"]`)
            ?.scrollIntoView({block: 'nearest', inline: 'nearest'});
        });
      }
    });

    return true;
  }

  private expandNodesBasedOnState(nodes: NodeData[]) {
    if (!this.tree) return;
    
    for (const node of nodes) {
      if (node.isExpanded) {
        this.tree.expand(node);
      }
      
      // Recursively check children
      if (node.children && node.children.length > 0) {
        this.expandNodesBasedOnState(node.children);
      }
    }
  }
}
