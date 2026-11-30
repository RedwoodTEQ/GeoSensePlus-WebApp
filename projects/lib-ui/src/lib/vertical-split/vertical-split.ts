import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  input,
  signal,
  viewChild
} from '@angular/core';

/** localStorage key prefix; the full key is `vertical-split.<storageKey>`. Exported for the specs. */
export const VERTICAL_SPLIT_STORAGE_PREFIX = 'vertical-split.';

const DEFAULT_FRACTION = 0.5;
const MIN_FRACTION = 0.15;   // left pane >= 15% of the container
const MAX_FRACTION = 0.85;   // left pane <= 85%
const MIN_PANE_PX = 160;     // absolute floor for either pane on narrow windows
const KEY_STEP = 0.02;       // arrow-key step; Shift = coarse
const KEY_STEP_COARSE = 0.05;

/**
 * Clamp a left-pane fraction into [MIN_FRACTION, MAX_FRACTION] and, when the container width
 * is known (> 0), into the MIN_PANE_PX floors of both panes. When the container is too narrow
 * to fit both floors, fall back to the default split. Exported for the specs.
 */
export function clampFraction(fraction: number, containerWidth = 0): number {
  const lo = Math.max(MIN_FRACTION, containerWidth > 0 ? MIN_PANE_PX / containerWidth : 0);
  const hi = Math.min(MAX_FRACTION, containerWidth > 0 ? 1 - MIN_PANE_PX / containerWidth : 1);
  return lo <= hi ? Math.min(Math.max(fraction, lo), hi) : DEFAULT_FRACTION;
}

/** Read the persisted fraction; undefined when absent/corrupt/storage blocked. */
function readStoredFraction(storageKey: string): number | undefined {
  try {
    const raw = localStorage.getItem(VERTICAL_SPLIT_STORAGE_PREFIX + storageKey);
    const value = raw === null ? undefined : Number(raw);
    return value !== undefined && Number.isFinite(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

@Component({
  selector: 'lib-vertical-split',
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vertical-split.html',
  styleUrl: './vertical-split.scss'
})
export class VerticalSplit implements OnInit {
  /**
   * Identifier for persisting the split position (localStorage key
   * `vertical-split.<storageKey>`). Omit for resizable-but-session-only.
   * Must be unique among concurrently displayed VerticalSplit usages.
   */
  readonly storageKey = input<string>();

  /** Left pane's share of the container, 0..1. */
  protected readonly fraction = signal(DEFAULT_FRACTION);
  protected readonly dragging = signal(false);

  /** Inline flex for the left pane; the right pane keeps `flex: 1 1 0` from the stylesheet. */
  protected readonly leftFlex = computed(() => `0 0 ${Math.round(this.fraction() * 100000) / 1000}%`);
  protected readonly ariaValueNow = computed(() => Math.round(this.fraction() * 100));

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');

  /** Fraction + pointer x + container width captured at drag start. */
  private dragOrigin: { fraction: number; x: number; width: number } | null = null;

  ngOnInit(): void {
    const key = this.storageKey();
    if (key !== undefined) {
      const stored = readStoredFraction(key);
      if (stored !== undefined) {
        // Container width is unknown before first layout -> percentage clamps only.
        this.fraction.set(clampFraction(stored));
      }
    }
  }

  // --- drag (pointer capture keeps moves flowing even outside the window) ---

  protected onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) { return; }
    const width = this.container().nativeElement.clientWidth;
    if (width <= 0) { return; }   // hidden / not laid out
    this.dragOrigin = { fraction: this.fraction(), x: event.clientX, width };
    this.dragging.set(true);
    // setPointerCapture throws for synthetic (untrusted) events, e.g. in specs.
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* specs */ }
    (event.currentTarget as HTMLElement).focus();   // keyboard resize stays available after a drag
    event.preventDefault();
  }

  protected onPointerMove(event: PointerEvent): void {
    const origin = this.dragOrigin;
    if (!origin) { return; }
    const dx = event.clientX - origin.x;
    this.fraction.set(clampFraction(origin.fraction + dx / origin.width, origin.width));
  }

  protected onPointerEnd(): void {   // bound to pointerup + pointercancel
    if (!this.dragOrigin) { return; }
    this.dragOrigin = null;
    this.dragging.set(false);
    this.persist();
  }

  // --- keyboard resize ---

  protected onKeyDown(event: KeyboardEvent): void {
    const step = event.shiftKey ? KEY_STEP_COARSE : KEY_STEP;
    if (event.key === 'ArrowLeft') {
      this.resizeBy(-step);
    } else if (event.key === 'ArrowRight') {
      this.resizeBy(step);
    } else {
      return;
    }
    event.preventDefault();
  }

  /** Double-click: back to the default 50/50 split. */
  protected resetSplit(): void {
    this.fraction.set(DEFAULT_FRACTION);
    this.persist();
  }

  private resizeBy(delta: number): void {
    const width = this.container().nativeElement.clientWidth;
    this.fraction.set(clampFraction(this.fraction() + delta, width));
    this.persist();
  }

  // --- persistence (writes on commit only: drag end / key press / reset) ---

  private persist(): void {
    const key = this.storageKey();
    if (key === undefined) { return; }
    try {
      localStorage.setItem(VERTICAL_SPLIT_STORAGE_PREFIX + key, String(this.fraction()));
    } catch { /* storage blocked: split stays session-only */ }
  }
}
