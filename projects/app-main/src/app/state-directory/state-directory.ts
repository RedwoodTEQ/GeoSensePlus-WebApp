import { AfterViewInit, Component, ViewChild, inject, signal } from '@angular/core';
import { VerticalSplit, NestedTree1, NodeData, TreeMenuEvent } from "@geosense-plus/lib-ui";
import { StateDirectoryService } from './state-directory.service';
import { PointList } from '../point-list/point-list';

@Component({
  selector: 'app-state-directory',
  imports: [ VerticalSplit, NestedTree1, PointList ],
  templateUrl: './state-directory.html',
  styleUrl: './state-directory.scss'
})
export class StateDirectory implements AfterViewInit {
  private service = inject(StateDirectoryService);

  ngAfterViewInit(): void {
    this.setNewData();
  }

  @ViewChild('tree1') tree1: NestedTree1 | undefined;

  // the node clicked in the tree; the right pane lists its points
  // (the node's JSON itself goes to the browser console)
  selectedNode = signal<NodeData | null>(null);

  onNodeClicked(nodeData: NodeData){
    console.log('[state-directory] node clicked:', nodeData);
    this.selectedNode.set(nodeData);
    this.service.setSelectedNodeId(nodeData.id);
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

  updateName(){
    this.service.updateName();
    this.tree1?.detectChanges();
  }

  /** POST a new group to the server under the first root, then refresh the tree. */
  async addNodes(): Promise<void> {
    const parentId = this.service.getTreeData()[0]?.id ?? 1;
    await this.service.addGroup(`group-${this.service.getRandomInteger(0, 999)}`, parentId);
    this.tree1?.setData(this.service.getTreeData());
  }

  /** context-menu action picked on a tree node */
  onMenuAction(event: TreeMenuEvent) {
    switch (event.action) {
      case 'add':
        void this.addGroupUnder(event.node);
        break;
      case 'delete':
      case 'rename':
        window.alert('not implemented yet');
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

  // re-fetch the tree from the server and push it into the tree component
  async refresh(): Promise<void> {
    await this.service.refreshData();
    this.tree1?.reloadData(this.service.getTreeData());
  }
}
