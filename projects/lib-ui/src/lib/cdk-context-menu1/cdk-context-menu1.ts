import { Component, input } from '@angular/core';
import { CdkMenuModule } from '@angular/cdk/menu';

/**
 * One entry of the context menu; `action` is opaque — the host gives it
 * its meaning.
 */
export interface ContextMenuItem<T = string> {
  action: T;
  label: string;
}

/**
 * Generic CDK-based context menu: renders items, emits the picked action.
 *
 * Rendered through a CdkContextMenuTrigger on the host's rows, e.g.
 * ```
 * <ng-template #tpl>
 *   <lib-cdk-context-menu1 [items]="items" [itemPick]="onItemPicked" />
 * </ng-template>
 * <div [cdkContextMenuTriggerFor]="tpl" (cdkContextMenuOpened)="capture(row)">…</div>
 * ```
 * The host captures its row/target via `(cdkContextMenuOpened)` — the CDK
 * trigger builds its TemplatePortal once and reuses it, so
 * `cdkContextMenuTriggerData` would hand stale data to later opens.
 */
@Component({
  selector: 'lib-cdk-context-menu1',
  imports: [CdkMenuModule],
  templateUrl: './cdk-context-menu1.html',
  styleUrl: './cdk-context-menu1.scss',
})
export class CdkContextMenu1<T = string> {
  /** items to show, in order */
  items = input<ContextMenuItem<T>[]>([]);

  /**
   * Called with the picked item's action. A callback input, deliberately not
   * an `output`: the click that picks an item also closes the menu
   * (CdkMenuItem), which destroys this overlay-rendered view — an output
   * emitted here would find its consumer binding (bound inside the overlay)
   * already torn down (NG0953). A plain function reference survives on the
   * destroyed instance, so the host's handler — which lives outside the
   * overlay — still runs.
   */
  itemPick = input<(action: T) => void>();

  /** click handler for the item buttons */
  pick(action: T): void {
    this.itemPick()?.(action);
  }
}
