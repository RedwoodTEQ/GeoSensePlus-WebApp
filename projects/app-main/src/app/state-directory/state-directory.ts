import { AfterViewInit, Component, OnDestroy, ViewChild, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { VerticalSplit, NestedTree1, NodeData, TreeMenuEvent, TreeMenuItem } from "@geosense-plus/lib-ui";
import { StateDirectoryService } from './state-directory.service';
import { ApplyTemplateDialog, ApplyTemplateSelection } from './apply-template-dialog';
import { AddPointDialog, AddPointSelection } from './add-point-dialog';
import { SaveAsTemplateDialog, SaveAsTemplateSelection } from './save-as-template-dialog';
import { NewRootDialog, NewRootSelection } from './new-root-dialog';
import { PointList } from '../point-list/point-list';
import { DataPointUpdatesHubService } from '../api/data-point-updates/data-point-updates.hub';
import type { PointGroupSubscription } from '../api/openapi/generated';

@Component({
  selector: 'app-state-directory',
  imports: [ VerticalSplit, NestedTree1, PointList, MatButtonModule, MatExpansionModule ],
  templateUrl: './state-directory.html',
  styleUrl: './state-directory.scss'
})
export class StateDirectory implements AfterViewInit, OnDestroy {
  private service = inject(StateDirectoryService);
  private readonly dialog = inject(MatDialog);
  private readonly hub = inject(DataPointUpdatesHubService);

  ngAfterViewInit(): void {
    this.setNewData();
  }

  @ViewChild('tree1') tree1: NestedTree1 | undefined;

  /** items of the tree's node context menu, bound to lib-nested-tree1 */
  readonly treeMenuItems: TreeMenuItem[] = [
    { action: 'add',              label: 'Add Group' },
    { action: 'delete',           label: 'Delete Group' },
    { action: 'rename',           label: 'Rename Group' },
    { action: 'apply-template',   label: 'Apply Template' },
    { action: 'save-as-template', label: 'Save as template' },
  ];

  // the node clicked in the tree; the right pane lists its points
  // (the node's JSON itself goes to the browser console)
  selectedNode = signal<NodeData | null>(null);

  // --- expansion-panel state (path + subscribe + live toggle) ---

  /** full path of the selected group, e.g. "site/area/line" */
  readonly path = signal<string | null>(null);
  readonly pathLoading = signal(false);
  /** result of the last successful subscribe call (topic shown in the panel) */
  readonly subscription = signal<PointGroupSubscription | null>(null);
  readonly subscribing = signal(false);
  /** panel-level error message (path load or subscribe failure) */
  readonly panelError = signal<string | null>(null);
  /**
   * Live values in the point table, pushed by the data-points SignalR hub
   * (the hub broadcasts every update, so this page filters by what is
   * listed). Toggled from the panel; off until the user asks for it, and
   * reset by leaving the page.
   */
  readonly live = signal(false);
  /** the hub's connection state: drives the button label and the status chip */
  readonly hubState = this.hub.state;
  readonly liveButtonLabel = computed(() => {
    if (!this.live()) return 'Live';
    // a failed first connect leaves the hub disconnected: offer a retry
    return this.hubState() === 'disconnected' ? 'Retry live' : 'Stop live';
  });
  /** template application in flight (disables the Apply Template button) */
  readonly applying = signal(false);
  /** template saving in flight (blocks a re-entrant Save-as-template) */
  readonly savingTemplate = signal(false);
  /** point creation in flight (disables the Add Point button) */
  readonly addingPoint = signal(false);
  /** bump to make app-point-list re-fetch its points */
  readonly pointListReloadTick = signal(0);

  onNodeClicked(nodeData: NodeData){
    console.log('[state-directory] node clicked:', nodeData);
    this.selectedNode.set(nodeData);
    this.service.setSelectedNodeId(nodeData.id);

    // new selection: reset panel state and fetch the group's path
    // (the live push, if on, simply continues against the new group)
    this.subscription.set(null);
    this.panelError.set(null);
    void this.loadPath(nodeData.id);
  }

  /** Fetch the selected group's full path from the API. */
  private async loadPath(id: number): Promise<void> {
    this.pathLoading.set(true);
    this.path.set(null);
    try {
      this.path.set(await this.service.getGroupPath(id));
    } catch {
      // already logged by the HTTP façade
      this.panelError.set('Failed to load group path');
    } finally {
      this.pathLoading.set(false);
    }
  }

  /** POST /api/point-groups/{id}/subscribe for the selected group. */
  async subscribe(): Promise<void> {
    const node = this.selectedNode();
    if (!node || this.subscribing()) return;

    this.subscribing.set(true);
    this.panelError.set(null);
    try {
      const sub = await this.service.subscribeToGroup(node.id);
      this.subscription.set(sub);
      console.log('[state-directory] subscribed:', sub);
    } catch {
      // already logged by the HTTP façade
      this.panelError.set('Failed to subscribe to group');
    } finally {
      this.subscribing.set(false);
    }
  }

  /**
   * Toggle the live point-value push (consumed by app-point-list). Turning
   * it on connects the hub; when a first connect failed, clicking again
   * retries instead of switching it off.
   */
  async toggleLive(): Promise<void> {
    if (this.live() && this.hubState() !== 'disconnected') {
      this.live.set(false);
      await this.hub.stop();
      return;
    }

    this.live.set(true);
    // never rejects: a failed connect ends up as state 'disconnected'
    await this.hub.start();
  }

  ngOnDestroy(): void {
    // only this page shows live values: drop the connection on the way out
    void this.hub.stop();
  }

  /**
   * Open the apply-template dialog for `node` (default: the selected node)
   * and apply the picked template to it.
   */
  async openApplyTemplateDialog(node?: NodeData | null): Promise<void> {
    if (this.applying()) return;

    const target = node ?? this.selectedNode();
    const dialogRef = this.dialog.open<
      ApplyTemplateDialog,
      { groupName?: string },
      ApplyTemplateSelection | undefined
    >(ApplyTemplateDialog, {
      autoFocus: 'first-tabbable',
      data: { groupName: target?.name },
    });

    const selection = await firstValueFrom(dialogRef.afterClosed());
    if (!selection) return;

    await this.applyTemplate(selection, target);
  }

  /**
   * POST /api/point-groups/{id}/apply-template for `node` (default: the
   * selected group), then reload the tree (the template may create
   * sub-groups) and the point list.
   */
  async applyTemplate(selection: ApplyTemplateSelection, node?: NodeData | null): Promise<void> {
    const target = node ?? this.selectedNode();
    if (!target || this.applying()) return;

    this.applying.set(true);
    this.panelError.set(null);
    try {
      await this.service.applyTemplate(target.id, {
        templateId: selection.templateId,
        name: selection.name,
        ...(selection.number !== undefined ? { number: selection.number } : {}),
      });
      // the tree and the selected group's points both changed server-side
      await this.reload();
      this.pointListReloadTick.update(v => v + 1);
    } catch {
      // already logged by the HTTP façade
      this.panelError.set('Failed to apply template');
    } finally {
      this.applying.set(false);
    }
  }

  /**
   * Open the add-point dialog for the selected group and create the named
   * point in it.
   */
  async openAddPointDialog(): Promise<void> {
    const node = this.selectedNode();
    if (!node || this.addingPoint()) return;

    const dialogRef = this.dialog.open<
      AddPointDialog,
      { groupName?: string },
      AddPointSelection | undefined
    >(AddPointDialog, {
      autoFocus: 'first-tabbable',
      data: { groupName: node.name },
    });

    const selection = await firstValueFrom(dialogRef.afterClosed());
    if (!selection) return;

    await this.addPoint(selection, node);
  }

  /**
   * POST /api/data-points to create the point in `node`'s group, then
   * reload the point list (the group's points changed server-side).
   */
  async addPoint(selection: AddPointSelection, node: NodeData): Promise<void> {
    if (this.addingPoint()) return;

    this.addingPoint.set(true);
    this.panelError.set(null);
    try {
      await this.service.createPoint(node.id, selection.name, selection.valueType);
      this.pointListReloadTick.update(v => v + 1);
    } catch {
      // already logged by the HTTP façade
      this.panelError.set('Failed to create point');
    } finally {
      this.addingPoint.set(false);
    }
  }

  /**
   * Open the save-as-template dialog for `node` and save the group's whole
   * sub-tree as a template under the picked name. The tree does not change
   * (templates live outside it), so nothing is reloaded.
   */
  async openSaveAsTemplateDialog(node: NodeData): Promise<void> {
    if (this.savingTemplate()) return;

    const dialogRef = this.dialog.open<
      SaveAsTemplateDialog,
      { groupName?: string },
      SaveAsTemplateSelection | undefined
    >(SaveAsTemplateDialog, {
      autoFocus: 'first-tabbable',
      data: { groupName: node.name },
    });

    const selection = await firstValueFrom(dialogRef.afterClosed());
    if (!selection) return;

    this.savingTemplate.set(true);
    this.panelError.set(null);
    try {
      await this.service.saveAsTemplate(node.id, { name: selection.name });
      console.log('[state-directory] saved as template:', selection.name);
    } catch {
      // already logged by the HTTP façade
      this.panelError.set('Failed to save group as template');
    } finally {
      this.savingTemplate.set(false);
    }
  }

  onExpandedChanged(data: {id: number, expand: boolean} ) {
    console.log('expansion data: ', data);
    this.service.setExpended(data.id, data.expand);
  }

  async setNewData(): Promise<void> {
    await this.service.loadData();
    this.tree1?.setData(this.service.getTreeData());

    // restore the persisted selection (survives navigation away and a page
    // reload): highlight + expanded ancestor path + scrolled into view, and
    // the right pane's point list
    const id = this.service.getSelectedNodeId();
    if (id !== undefined) {
      const node = this.service.findNodeById(id);
      if (node) {
        this.onNodeClicked(node);  // right pane + persistence (idempotent)
        this.tree1?.selectNode(id);
      } else {
        this.service.clearSelectedNodeId();  // stale id (group deleted)
      }
    }
  }

  /** POST a new root group to the server, then reload the tree. */
  async newRoot(): Promise<void> {
    const dialogRef = this.dialog.open<
      NewRootDialog,
      { groupName?: string },
      NewRootSelection | undefined
    >(NewRootDialog, {
      autoFocus: 'first-tabbable',
    });

    const selection = await firstValueFrom(dialogRef.afterClosed());
    if (!selection) return;

    try {
      // parentId: null — the backend places the group at the root level
      await this.service.addGroup(selection.name, null);
      await this.reload();
    } catch {
      // already logged by the HTTP façade
      this.panelError.set('Failed to create root group');
    }
  }

  /** context-menu action picked on a tree node */
  onMenuAction(event: TreeMenuEvent) {
    switch (event.action) {
      case 'add':
        void this.addGroupUnder(event.node);
        break;
      case 'apply-template':
        void this.openApplyTemplateDialog(event.node);
        break;
      case 'save-as-template':
        void this.openSaveAsTemplateDialog(event.node);
        break;
      case 'delete':
        void this.deleteGroupUnder(event.node);
        break;
      case 'rename':
        void this.renameGroupUnder(event.node);
        break;
    }
  }

  /** prompt (raw js) for a name, then POST a new group under the given node and refresh the tree */
  private async addGroupUnder(parent: NodeData): Promise<void> {
    const name = window.prompt('Enter new group name');
    if (name === null || name.trim() === '') return;

    await this.service.addGroup(name.trim(), parent.id);
    this.tree1?.reloadData(this.service.getTreeData());
  }

  /** Confirm, then DELETE the group with its whole sub-tree, and refresh the tree. */
  private async deleteGroupUnder(node: NodeData): Promise<void> {
    if (!window.confirm(`Delete group "${node.name}" and all its sub-groups?`)) return;

    try {
      await this.service.deleteGroup(node.id, true);
      this.tree1?.reloadData(this.service.getTreeData());

      // the deleted sub-tree may contain the selected node: empty the right pane
      if (this.isInSubtree(this.selectedNode(), node)) {
        this.selectedNode.set(null);
        this.service.clearSelectedNodeId();
      }
    } catch (err) {
      // HTTP errors are already logged by the HTTP façade; anything else
      // (e.g. a tree-refresh failure) surfaces here
      console.error('[state-directory] delete failed:', err);
      this.panelError.set('Failed to delete group');
    }
  }

  /** prompt (raw js) for a new name, then PUT it to the group and refresh the tree */
  private async renameGroupUnder(node: NodeData): Promise<void> {
    const name = window.prompt(`Rename group "${node.name}"`, node.name);
    if (name === null) return;  // dismissed
    const trimmed = name.trim();
    if (trimmed === '' || trimmed === node.name) return;  // nothing to change

    try {
      // description: null — the backend preserves the stored description
      await this.service.updateGroup(node.id, { name: trimmed, description: null });
      this.tree1?.reloadData(this.service.getTreeData());

      // ids survive a rename: when the renamed node is the selected one the
      // right pane must follow (its name in the signal and the server path)
      const selected = this.selectedNode();
      if (selected?.id === node.id) {
        this.selectedNode.set({ ...selected, name: trimmed });
        void this.loadPath(node.id);
      }
    } catch (err) {
      // HTTP errors are already logged by the HTTP façade; anything else
      // (e.g. a tree-refresh failure) surfaces here
      console.error('[state-directory] rename failed:', err);
      this.panelError.set('Failed to rename group');
    }
  }

  /** Whether `candidate` is `root` itself or one of its descendants (by id). */
  private isInSubtree(candidate: NodeData | null, root: NodeData): boolean {
    if (!candidate) return false;
    if (candidate.id === root.id) return true;
    return (root.children ?? []).some((child) => this.isInSubtree(candidate, child));
  }

  // re-fetch the tree from the server and push it into the tree component
  async reload(): Promise<void> {
    await this.service.refreshData();
    this.tree1?.reloadData(this.service.getTreeData());
  }
}
