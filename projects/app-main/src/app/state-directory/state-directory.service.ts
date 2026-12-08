import { Injectable, signal, inject } from '@angular/core';
import { NodeData } from '@geosense-plus/lib-ui';
import { firstValueFrom } from 'rxjs';
import { DataPointHttpService, StateDirectoryHttpService } from '../api';
import type { ApplyTemplateRequest, DataPointResponse, DataPointValueType, PointGroup, PointGroupSubscription, PointGroupTemplate, SaveAsTemplateRequest, UpdateGroupRequest } from '../api/openapi/generated';

/**
 * Id of the group to root the tree at. `null` omits the id and the server
 * returns every root group tree (the forest).
 */
export const ROOT_GROUP_ID: number | null = null;

/**
 * localStorage key mirroring the selected node id, so the tree selection
 * survives a full page reload (exported for the specs). All storage access
 * is try/catch-guarded — when storage is blocked the in-memory copy still
 * covers in-app navigation restore, only F5 restores nothing.
 */
export const SELECTED_NODE_STORAGE_KEY = 'state-directory.selected-node-id';

/** Read the persisted selection once per service construction (per page load). */
function readStoredSelectedNodeId(): number | undefined {
  try {
    const raw = localStorage.getItem(SELECTED_NODE_STORAGE_KEY);
    const id = raw === null ? undefined : Number(raw);
    return id !== undefined && Number.isFinite(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Map the API model (PointGroup) to the tree's NodeData; sub-groups become
 * child nodes. The tree payload carries groups only — the server
 * [JsonIgnore]s data points on group-tree requests — and expansion is
 * client-side state (the server does not track it), so `expandedIds`
 * survives re-fetches.
 *
 * `Number()`/`?? ''` coerce the generated model's loose types (id is an
 * int-or-string anyOf artifact, name is nullable) to NodeData's.
 */
function toNodeData(group: PointGroup, expandedIds: ReadonlySet<number>): NodeData {
  const id = Number(group.id);
  const children: NodeData[] = (group.children ?? []).map((g) => toNodeData(g, expandedIds));

  return {
    id,
    name: group.name ?? '',
    isExpanded: expandedIds.has(id),
    children: children.length ? children : undefined,
  };
}

@Injectable({
  providedIn: 'root'
})
export class StateDirectoryService {
  private httpService = inject(StateDirectoryHttpService);
  private dataPointHttpService = inject(DataPointHttpService);

  private treeData : NodeData[] = [];
  private isLoaded = signal(false);

  /** Client-side expansion state, keyed by node id. */
  private readonly expandedIds = new Set<number>();

  /**
   * Client-side selection state — the tree node clicked last. Mirrored to
   * localStorage so it survives both route changes (this root service) and
   * a full page reload (the storage copy).
   */
  private selectedNodeId: number | undefined = readStoredSelectedNodeId();

  getTreeData(): NodeData[] {
    return this.treeData;
  }

  getRandomInteger(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  /**
   * Load the tree from the API — GET /api/point-groups/{ROOT_GROUP_ID},
   * or GET /api/point-groups when it is null (every root group tree) —
   * mapping each root PointGroup (with its nested subtree) to
   * NodeData. Guarded by isLoaded so it only fetches once until
   * refresh/clear resets it.
   */
  async loadData(): Promise<void> {
    if (this.isLoaded()) return;

    try {
      const trees = await firstValueFrom(this.httpService.getGroupTree(ROOT_GROUP_ID));
      this.treeData = trees.map((g) => toNodeData(g, this.expandedIds));
    } catch (err) {
      console.error('StateDirectoryService.loadData failed', err);
      this.treeData = [];
    } finally {
      this.isLoaded.set(true);
    }
  }

  setSelectedNodeId(id: number): void {
    this.selectedNodeId = id;
    try {
      localStorage.setItem(SELECTED_NODE_STORAGE_KEY, String(id));
    } catch {
      // storage blocked — session-only persistence
    }
  }

  getSelectedNodeId(): number | undefined {
    return this.selectedNodeId;
  }

  /** Drop the persisted selection, e.g. when its group no longer exists. */
  clearSelectedNodeId(): void {
    this.selectedNodeId = undefined;
    try {
      localStorage.removeItem(SELECTED_NODE_STORAGE_KEY);
    } catch {
      // storage blocked — nothing to clean up
    }
  }

  /** Depth-first search of the cached tree for the node with `id`. */
  findNodeById(id: number): NodeData | undefined {
    const find = (nodes: NodeData[]): NodeData | undefined => {
      for (const node of nodes) {
        if (node.id === id) return node;
        const found = node.children ? find(node.children) : undefined;
        if (found) return found;
      }
      return undefined;
    };
    return find(this.treeData);
  }

  // Find the NodeData from this.treeData by `id` and update its `isExpanded`
  setExpended(id: number, expanded: boolean) {
    if (expanded) {
      this.expandedIds.add(id);
    } else {
      this.expandedIds.delete(id);
    }

    const updateNode = (nodes: NodeData[]): boolean => {
      for (const node of nodes) {
        if (node.id === id) {
          node.isExpanded = expanded;
          return true;
        }
        if (node.children && updateNode(node.children)) {
          return true;
        }
      }
      return false;
    };

    updateNode(this.treeData);
  }

  updateName(): void {
    const currentData = this.treeData;
    if (currentData.length > 0) {
      currentData[0].name = `update1-${this.getRandomInteger(0,999)}`;
      if(currentData[0].children){
        currentData[0].children[0].name = `update2-${this.getRandomInteger(0,999)}`;
      }
    }
  }

  /**
   * Create a new group on the server (POST /api/point-groups) under
   * `parentId`, then re-fetch the tree so it reflects the server-assigned id.
   */
  async addGroup(name: string, parentId: number): Promise<void> {
    await firstValueFrom(this.httpService.addGroup({ name, parentId }));
    await this.refreshData();
  }

  /** Drop the cache and re-fetch from the API. */
  async refreshData(): Promise<void> {
    this.clearData();
    await this.loadData();
  }

  /**
   * Delete the group on the server (DELETE /api/point-groups/{id}); with
   * `deleteWithChildren` its whole sub-tree is removed too — then re-fetch
   * the tree.
   */
  async deleteGroup(id: number, deleteWithChildren: boolean): Promise<void> {
    await firstValueFrom(this.httpService.deleteGroup(id, deleteWithChildren));
    await this.refreshData();
  }

  /**
   * Rename the group on the server (PUT /api/point-groups/{id}; the
   * backend preserves the stored description when `description` arrives
   * as null) — then re-fetch the tree.
   */
  async updateGroup(id: number, request: UpdateGroupRequest): Promise<void> {
    await firstValueFrom(this.httpService.updateGroup(id, request));
    await this.refreshData();
  }

  /**
   * The selected group's full path from its root.
   * GET /api/point-groups/{id}/path
   */
  async getGroupPath(id: number): Promise<string> {
    return firstValueFrom(this.httpService.getGroupPath(id));
  }

  /**
   * Subscribe to the group's value updates; resolves with the subscription
   * (MQTT topic + outbound client ids).
   * POST /api/point-groups/{id}/subscribe
   */
  async subscribeToGroup(id: number): Promise<PointGroupSubscription> {
    return firstValueFrom(this.httpService.subscribeToGroup(id));
  }

  /**
   * Apply a point group template to the group; resolves with the resulting
   * point groups.
   * POST /api/point-groups/{id}/apply-template
   */
  async applyTemplate(id: number, request: ApplyTemplateRequest): Promise<PointGroup[]> {
    return firstValueFrom(this.httpService.applyTemplate(id, request));
  }

  /**
   * Create a data point (name + value type, no initial value) in group
   * `groupId`; resolves with the created point (server-assigned id).
   * POST /api/data-points
   */
  createPoint(groupId: number, name: string, valueType: DataPointValueType): Promise<DataPointResponse> {
    return firstValueFrom(this.dataPointHttpService.createPoint(groupId, name, valueType));
  }

  /**
   * Save the group as a point-group template named `request.name`;
   * resolves with the created template.
   * POST /api/point-groups/{id}/save-as-template
   */
  async saveAsTemplate(id: number, request: SaveAsTemplateRequest): Promise<PointGroupTemplate> {
    return firstValueFrom(this.httpService.saveAsTemplate(id, request));
  }

  clearData(): void {
    this.treeData = [];
    this.isLoaded.set(false);
  }
}
