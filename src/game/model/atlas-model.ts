// Атлас как функция данных ядра (docs/STYLE.md, «Атлас»; spec «Экраны и флоу»): фильтры-чипы со счётчиками,
// порядок карточек (по сектору, затем по каталогу), состояние каждой карточки. Без Phaser.
import type { Kind, Species, Tier } from '../../data/types';

export type FilterId = 'all' | Kind;

/** Порядок чипов: ряд 1 — «Все», комета, звезда, планета; ряд 2 — остальные пять типов. */
export const FILTER_ROWS: readonly (readonly FilterId[])[] = [
  ['all', 'comet', 'star', 'planet'],
  ['asteroid', 'meteor', 'junk', 'anomaly', 'ship'],
];
export const FILTERS: readonly FilterId[] = FILTER_ROWS.flat();

export interface ChipView {
  readonly id: FilterId;
  readonly opened: number;
  readonly total: number;
  /** Красная точка: в типе есть карточка с бейджем NEW. */
  readonly hasNew: boolean;
}

export interface CardView {
  readonly id: string;
  readonly kind: Kind;
  readonly tier: Tier;
  readonly sector: number;
  readonly opened: boolean;
  /** Бейдж NEW: открыта, но ещё не просмотрена. */
  readonly isNew: boolean;
  /** Счётчик «×N» (сколько раз лопнут вид). */
  readonly count: number;
}

export interface AtlasData {
  /** Виды выпущенных секторов в порядке каталога (catalog.released). */
  readonly released: readonly Species[];
  readonly counts: Readonly<Record<string, number>>;
  readonly unseen: ReadonlySet<string>;
}

const matches = (s: Species, filter: FilterId): boolean => filter === 'all' || s.kind === filter;

/** Порядок: по сектору, внутри — как в каталоге (сортировка устойчивая). */
export function orderedSpecies(released: readonly Species[]): Species[] {
  return released.map((s, i) => ({ s, i })).sort((a, b) => a.s.sector - b.s.sector || a.i - b.i).map((x) => x.s);
}

export function chipViews(data: AtlasData): ChipView[] {
  return FILTERS.map((id) => {
    const list = data.released.filter((s) => matches(s, id));
    return {
      id,
      total: list.length,
      opened: list.filter((s) => (data.counts[s.id] ?? 0) > 0).length,
      hasNew: list.some((s) => data.unseen.has(s.id)),
    };
  });
}

export function cardViews(data: AtlasData, filter: FilterId): CardView[] {
  return orderedSpecies(data.released)
    .filter((s) => matches(s, filter))
    .map((s) => {
      const count = data.counts[s.id] ?? 0;
      return { id: s.id, kind: s.kind, tier: s.tier, sector: s.sector, opened: count > 0, isNew: data.unseen.has(s.id), count };
    });
}

/** Общий счётчик «N/M» шапки: открыто / всего выпущенных. */
export function atlasTotals(data: AtlasData): { readonly n: number; readonly m: number } {
  return { n: data.released.filter((s) => (data.counts[s.id] ?? 0) > 0).length, m: data.released.length };
}
