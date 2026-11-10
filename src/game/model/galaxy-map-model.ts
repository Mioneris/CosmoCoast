// Карта галактики как функция состояния ядра (docs/STYLE.md, «Атлас → Карта галактики»; spec «Экраны → Атлас»).
// Без Phaser: состояния областей, подписи, край тумана, свечения, hit-тест, выбор области и плашки, кадры покупки.
// Карта ничего не решает про правила: кнопки плашки — те же варианты, что у строки сектора (shop-model.ts).
import type { SectorRow } from '../../core/game-core';
import { GALAXY_MAP } from '../layout';
import { clamp01 } from './anim';
import { sectorRowView, type SectorRowView } from './shop-model';

const M = GALAXY_MAP;

/** current — здесь; open — открыта; next — следующая к покупке; closed — дальше next; notReleased — вне релиза. */
export type RegionState = 'current' | 'open' | 'next' | 'closed' | 'notReleased';

export type RegionLabel =
  | { readonly kind: 'open'; readonly sector: number; readonly progress: { readonly n: number; readonly k: number; readonly complete: boolean }; readonly current: boolean }
  | { readonly kind: 'price'; readonly price: number; readonly affordable: boolean };

export interface RegionView {
  readonly id: number;
  readonly state: RegionState;
  readonly x: number;
  readonly y: number;
  readonly labelSide: 'right' | 'left';
  readonly main: string;
  readonly second: string;
  readonly label: RegionLabel | null;
  /** Сцена region-N показана (открытая или текущая). */
  readonly sceneVisible: boolean;
  /** Подсветка текущей (3 круга с дыханием). */
  readonly highlighted: boolean;
  /** Свечение закрытого: множитель α (1 или nextBoost); null — без свечения. */
  readonly glow: number | null;
}

export interface GalaxyMapView {
  readonly regions: readonly RegionView[];
  /** Край тумана; null — тумана нет (куплено всё). */
  readonly edge: number | null;
}

/** Состояния всех областей по строкам секторов ядра. Невыпущенные (id > released) — под туманом, без свечения и подписи. */
export function galaxyMapView(rows: readonly SectorRow[], released: number): GalaxyMapView {
  const regions = M.regions.map((geo): RegionView => {
    const row = rows.find((r) => r.id === geo.id);
    const state = regionState(row, geo.id, released);
    const base = { id: geo.id, state, x: geo.x, y: geo.y, labelSide: geo.labelSide, main: geo.main, second: geo.second };
    const open = state === 'current' || state === 'open';
    const view = row ? sectorRowView(row) : null;
    const label: RegionLabel | null =
      open && view
        ? { kind: 'open', sector: geo.id, progress: view.progress, current: state === 'current' }
        : state === 'next' && row
          ? { kind: 'price', price: row.price, affordable: row.canAfford }
          : null;
    return { ...base, label, sceneVisible: open, highlighted: state === 'current', glow: state === 'next' ? M.glow.nextBoost : state === 'closed' ? 1 : null };
  });
  return { regions, edge: fogEdge(regions, released) };
}

function regionState(row: SectorRow | undefined, id: number, released: number): RegionState {
  if (!row || id > released) return 'notReleased';
  if (row.state === 'here') return 'current';
  if (row.state === 'open') return 'open';
  if (row.state === 'buy') return 'next';
  return 'closed';
}

/** Край тумана: y центра максимального открытого − edgeOffset; null, когда куплены все сектора релиза. */
export function fogEdge(regions: readonly Pick<RegionView, 'id' | 'state' | 'y'>[], released: number): number | null {
  const open = regions.filter((r) => r.state === 'current' || r.state === 'open');
  const maxOpen = open.reduce<Pick<RegionView, 'id' | 'y'> | null>((m, r) => (m === null || r.id > m.id ? r : m), null);
  if (!maxOpen || open.length >= released) return null;
  return maxOpen.y - M.fog.edgeOffset;
}

/** Край для максимального открытого N; для «купили всё» — за верхом области (фронт ушёл). */
export function fogEdgeAfter(maxOpen: number, released: number): number {
  if (maxOpen >= released) return M.top - M.edgeGone;
  const geo = M.regions.find((r) => r.id === maxOpen);
  return (geo?.y ?? 0) - M.fog.edgeOffset;
}

/** Область под точкой (круг r hitRadius вокруг центра) или null; ближайший центр, зоны не пересекаются. */
export function hitRegion(x: number, y: number, radius: number = M.hitRadius): number | null {
  let best: { id: number; d: number } | null = null;
  for (const r of M.regions) {
    const d = Math.hypot(x - r.x, y - r.y);
    if (d <= radius && (best === null || d < best.d)) best = { id: r.id, d };
  }
  return best?.id ?? null;
}

/**
 * Новое состояние выбора по тапу: по пустому месту и повторно по той же области — закрыть; по невыпущенной —
 * плашки нет (закрыть); по другой — переключить.
 */
export function selectOnTap(selected: number | null, tapped: number | null, regions: readonly RegionView[]): number | null {
  if (tapped === null || tapped === selected) return null;
  const region = regions.find((r) => r.id === tapped);
  if (!region || region.state === 'notReleased') return null;
  return tapped;
}

/** Выбор после смены вкладки или закрытия атласа — всегда «ничего». */
export const selectionOnLeave = (): null => null;

/** Плашка: то же, что строка сектора (кнопка «Купить» / «Поехали!» / «Лететь» / «Здесь» / замок). */
export function plateView(row: SectorRow): SectorRowView {
  return sectorRowView(row);
}

// ---------- кадры анимаций ----------

const sineInOut = (t: number): number => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;

export interface PurchaseFrame {
  /** Текущий край тумана. */
  readonly edge: number;
  /** α свечения купленного: 1 → 0 за первые glowFadeMs. */
  readonly glowAlpha: number;
  /** α сцены: 0 → 1 за последние sceneFadeMs. */
  readonly sceneAlpha: number;
  readonly done: boolean;
}

/** Покупка N: край от edge(N−1) до edge(N), свечение гаснет, сцена проявляется (STYLE, «Отступление тумана»). */
export function purchaseFrame(fromEdge: number, toEdge: number, elapsedMs: number): PurchaseFrame {
  const p = M.purchase;
  return {
    edge: fromEdge + (toEdge - fromEdge) * sineInOut(elapsedMs / p.fogMs),
    glowAlpha: 1 - clamp01(elapsedMs / p.glowFadeMs),
    sceneAlpha: clamp01((elapsedMs - (p.fogMs - p.sceneFadeMs)) / p.sceneFadeMs),
    done: elapsedMs >= p.fogMs,
  };
}

/** «Дыхание» подсветки текущей: множитель α breathMin↔breathMax, период 4 с. */
export function breathAlpha(timeMs: number): number {
  const c = M.current;
  const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * timeMs) / c.periodMs);
  return c.breathMin + (c.breathMax - c.breathMin) * k;
}

/** Мерцание свечения закрытого: множитель flickerMin↔1, период 6 с, фаза у каждой области своя. */
export function flickerAlpha(timeMs: number, regionId: number): number {
  const g = M.glow;
  const phase = (regionId * 1.7) % (2 * Math.PI);
  const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * timeMs) / g.periodMs + phase);
  return g.flickerMin + (1 - g.flickerMin) * k;
}

/** Дрейф по x: ±px, период periodMs, своя фаза. */
export function driftX(timeMs: number, amplitudePx: number, periodMs: number, phase = 0): number {
  return amplitudePx * Math.sin((2 * Math.PI * timeMs) / periodMs + phase);
}

/** Появление плашки: выезд снизу 200 мс ease-out, скрытие 150 мс. Возвращает сдвиг вниз в px от 0 (на месте) до height (скрыта). */
export function plateOffset(state: 'showing' | 'hiding', elapsedMs: number, height: number): number {
  const p = GALAXY_MAP.plate;
  if (state === 'showing') return height * (1 - clamp01(elapsedMs / p.slideMs)) ** 3;
  return height * clamp01(elapsedMs / p.hideMs);
}
