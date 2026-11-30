import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/* ------------------------------------------------------------------------- *
 * Demo data — the APIs behind these figures are not built yet.              *
 * When they land, replace the constants below with a dashboard HTTP         *
 * service and keep the view models as the template contract.                *
 * ------------------------------------------------------------------------- */

interface KpiStat {
  readonly icon: string;
  readonly label: string;
  readonly value: number;
  readonly detail: string;
  readonly tone: 'up' | 'steady' | 'alarm';
  readonly spark: readonly number[];
}

const KPI_STATS: readonly KpiStat[] = [
  {
    icon: 'account_tree',
    label: 'Groups',
    value: 12,
    detail: '+2 in the last 7 days',
    tone: 'up',
    spark: [7, 7, 8, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  },
  {
    icon: 'sensors',
    label: 'Points',
    value: 348,
    detail: '+18 in the last 7 days',
    tone: 'up',
    spark: [295, 300, 306, 310, 315, 322, 326, 330, 335, 340, 343, 348],
  },
  {
    icon: 'hub',
    label: 'MQTT connections',
    value: 6,
    detail: '6 of 6 online',
    tone: 'steady',
    spark: [6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
  },
  {
    icon: 'warning',
    label: 'Active alarms',
    value: 12,
    detail: '1 critical, 3 warning',
    tone: 'alarm',
    spark: [4, 5, 5, 7, 6, 8, 9, 8, 10, 11, 10, 12],
  },
];

/** Messages per minute, one sample per minute for the last hour (deterministic mock). */
const THROUGHPUT: readonly number[] = Array.from({ length: 60 }, (_, i) =>
  Math.round(235 + 80 * Math.sin(i / 6.5) + 35 * Math.sin(i / 2.1 + 1.3) + ((i * 37) % 41)),
);

interface SeveritySlice {
  readonly label: string;
  readonly value: number;
  readonly color: string;
}

/** Status palette, validated for CVD separation on a light surface. */
const SEVERITY: readonly SeveritySlice[] = [
  { label: 'Critical', value: 1, color: '#991b1b' },
  { label: 'Warning', value: 3, color: '#c98a04' },
  { label: 'Info', value: 8, color: '#2e6da4' },
];

interface GroupCount {
  readonly name: string;
  readonly points: number;
}

const TOP_GROUPS: readonly GroupCount[] = [
  { name: 'Assembly line 3', points: 86 },
  { name: 'HVAC building A', points: 64 },
  { name: 'Water treatment', points: 52 },
  { name: 'Energy substation', points: 41 },
  { name: 'Loading yard', points: 28 },
];

interface HealthItem {
  readonly name: string;
  readonly status: string;
  readonly detail: string;
  readonly state: 'ok' | 'degraded';
}

const HEALTH: readonly HealthItem[] = [
  { name: 'MQTT broker', status: 'Online', detail: '6 clients connected', state: 'ok' },
  { name: 'API gateway', status: 'Healthy', detail: '23 ms response', state: 'ok' },
  { name: 'InfluxDB', status: 'Healthy', detail: 'Up 14 days', state: 'ok' },
  { name: 'Position engine', status: 'Degraded', detail: 'Queue depth 1.2k', state: 'degraded' },
];

/* --- SVG geometry helpers (pure and deterministic) --- */

const CHART_W = 640;
const CHART_H = 180;
const CHART_PAD_X = 6;
const CHART_PAD_TOP = 10;
const CHART_PAD_BOTTOM = 6;

interface ChartPoint {
  readonly x: number;
  readonly y: number;
  readonly value: number;
  /** Minutes ago, 0 = now. */
  readonly minute: number;
}

function chartPoints(values: readonly number[]): readonly ChartPoint[] {
  const n = values.length;
  const max = Math.max(...values);
  const innerW = CHART_W - 2 * CHART_PAD_X;
  const innerH = CHART_H - CHART_PAD_TOP - CHART_PAD_BOTTOM;
  return values.map((value, i) => ({
    x: CHART_PAD_X + (i / (n - 1)) * innerW,
    y: CHART_PAD_TOP + innerH * (1 - value / max),
    value,
    minute: n - 1 - i,
  }));
}

function linePath(points: readonly ChartPoint[]): string {
  return points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
}

function sparkPath(values: readonly number[]): string {
  const w = 96;
  const h = 28;
  const pad = 3;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  return values
    .map(
      (v, i) =>
        `${i === 0 ? 'M' : 'L'}${(pad + (i / (values.length - 1)) * (w - 2 * pad)).toFixed(1)},${(
          pad +
          (1 - (v - min) / span) * (h - 2 * pad)
        ).toFixed(1)}`,
    )
    .join(' ');
}

const DONUT_R = 56;
/** Surface-colored gap between ring segments. */
const DONUT_GAP = 3;

interface DonutArc extends SeveritySlice {
  readonly dash: string;
  readonly offset: number;
}

function donutArcs(slices: readonly SeveritySlice[], total: number): readonly DonutArc[] {
  const circumference = 2 * Math.PI * DONUT_R;
  let accumulated = 0;
  return slices.map((slice) => {
    const length = (circumference * slice.value) / total;
    const visible = Math.max(length - DONUT_GAP, 0.5);
    const arc: DonutArc = {
      ...slice,
      dash: `${visible.toFixed(2)} ${(circumference - visible).toFixed(2)}`,
      offset: -(accumulated + DONUT_GAP / 2),
    };
    accumulated += length;
    return arc;
  });
}

interface KpiCard extends KpiStat {
  readonly path: string;
}

const KPI_CARDS: readonly KpiCard[] = KPI_STATS.map((k) => ({ ...k, path: sparkPath(k.spark) }));

@Component({
  selector: 'app-dashboard',
  imports: [MatIconModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly points = chartPoints(THROUGHPUT);

  protected readonly kpis = KPI_CARDS;

  protected readonly chartLine = linePath(this.points);
  protected readonly chartArea = `${this.chartLine} L${(CHART_W - CHART_PAD_X).toFixed(1)},${CHART_H - CHART_PAD_BOTTOM} L${CHART_PAD_X},${CHART_H - CHART_PAD_BOTTOM} Z`;
  protected readonly gridYs = [0.25, 0.5, 0.75].map(
    (f) => CHART_PAD_TOP + (CHART_H - CHART_PAD_TOP - CHART_PAD_BOTTOM) * f,
  );
  protected readonly nowRate = THROUGHPUT[THROUGHPUT.length - 1];
  protected readonly avgRate = Math.round(THROUGHPUT.reduce((s, v) => s + v, 0) / THROUGHPUT.length);
  protected readonly peakRate = Math.max(...THROUGHPUT);
  /** Rate at the upper and middle gridline, for the sparse y-axis labels. */
  protected readonly rate75 = Math.round(this.peakRate * 0.75);
  protected readonly midRate = Math.round(this.peakRate * 0.5);
  protected readonly chartAria = `Messages per minute over the last hour. Currently ${this.nowRate} per minute, peak ${this.peakRate} per minute.`;

  protected readonly severity = SEVERITY;
  protected readonly severityTotal = SEVERITY.reduce((s, x) => s + x.value, 0);
  protected readonly arcs = donutArcs(SEVERITY, this.severityTotal);
  protected readonly donutAria = `${this.severityTotal} active alarms: ${SEVERITY.map(
    (s) => `${s.value} ${s.label.toLowerCase()}`,
  ).join(', ')}.`;

  protected readonly topGroups = TOP_GROUPS;
  protected readonly maxGroupPoints = Math.max(...TOP_GROUPS.map((g) => g.points));

  protected readonly health = HEALTH;
  protected readonly healthyCount = HEALTH.filter((h) => h.state === 'ok').length;
  protected readonly lastRefresh = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  /** Nearest chart sample under the pointer, for the crosshair tooltip. */
  protected readonly hover = signal<ChartPoint | null>(null);

  /** Eased 0→1 progress for the KPI count-up on load. */
  private readonly progress = signal(1);

  constructor() {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      return;
    }
    this.progress.set(0);
    const start = performance.now();
    const duration = 800;
    const step = (now: number): void => {
      const t = Math.min(1, (now - start) / duration);
      this.progress.set(1 - Math.pow(1 - t, 3));
      if (t < 1) {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  }

  protected shown(kpi: KpiCard): number {
    return Math.round(kpi.value * this.progress());
  }

  protected pct(value: number): number {
    return Math.round((value / this.severityTotal) * 100);
  }

  protected onHoverMove(event: MouseEvent): void {
    const target = event.currentTarget as Element | null;
    if (!target) {
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width === 0) {
      return;
    }
    const x = ((event.clientX - rect.left) / rect.width) * CHART_W;
    if (x < 0 || x > CHART_W) {
      this.hover.set(null);
      return;
    }
    let best = this.points[0];
    for (const p of this.points) {
      if (Math.abs(p.x - x) < Math.abs(best.x - x)) {
        best = p;
      }
    }
    this.hover.set(best);
  }

  protected onHoverLeave(): void {
    this.hover.set(null);
  }

  /** Tooltip anchor in % of the chart box, clamped so the box stays inside the panel. */
  protected tipLeft(h: ChartPoint): number {
    return Math.min(Math.max((h.x / CHART_W) * 100, 14), 86);
  }

  protected tipTop(h: ChartPoint): number {
    return Math.min(Math.max((h.y / CHART_H) * 100, 16), 66);
  }
}
