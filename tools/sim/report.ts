// Сводка прогонов sim: медиана и худший сид, критерий 10 минут, таблица «spec ↔ sim».
import type { Config } from '../../src/data/types';
import type { SimResult } from './simulate';

/** Оценки из docs/spec.md, «Прогрессия и темп» (минуты накопленной игры, для эталонного темпа). */
export const SPEC_MINUTES: readonly { readonly key: string; readonly label: string; readonly min: number; readonly max: number }[] = [
  { key: 'sector2', label: 'Сектор 2', min: 1.5, max: 1.5 },
  { key: 'sector3', label: 'Сектор 3', min: 6, max: 7 },
  { key: 'sector4', label: 'Сектор 4', min: 20, max: 25 },
  { key: 'sector5', label: 'Сектор 5', min: 50, max: 55 },
  { key: 'allCards', label: 'Все карточки', min: 60, max: 70 },
  { key: 'allThemes', label: 'Все платные темы', min: 100, max: 100 },
];

function metric(r: SimResult, key: string): number | null {
  if (key === 'allCards') return r.allCardsMinute;
  if (key === 'allThemes') return r.allPaidThemesMinute;
  const sector = Number(key.replace('sector', ''));
  return r.sectorMinute[sector] ?? null;
}

const asNumber = (v: number | null): number => v ?? Number.POSITIVE_INFINITY;

export interface Stat {
  readonly median: number;
  readonly worst: number;
  readonly worstSeed: number;
}

/** Медиана и худший сид; higherIsWorse — для минут (позже хуже), иначе меньше хуже. */
export function stat(results: readonly SimResult[], value: (r: SimResult) => number, higherIsWorse: boolean): Stat {
  const sorted = [...results].sort((a, b) => value(a) - value(b));
  const n = sorted.length;
  const mid = (n - 1) / 2;
  const lo = sorted[Math.floor(mid)];
  const hi = sorted[Math.ceil(mid)];
  if (!lo || !hi) throw new Error('stat: нет прогонов');
  const median = (value(lo) + value(hi)) / 2;
  const worstResult = higherIsWorse ? sorted[n - 1] : sorted[0];
  if (!worstResult) throw new Error('stat: нет прогонов');
  return { median, worst: value(worstResult), worstSeed: worstResult.seed };
}

const fmtMin = (v: number, limit: number): string => (Number.isFinite(v) ? v.toFixed(1) : `не достигнуто (>${limit})`);
const fmtPct = (v: number): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}%`;

export interface CriterionResult {
  readonly medianCards: number;
  readonly medianSector: number;
  readonly passedMedian: boolean;
  readonly failedSeeds: readonly number[];
}

export function tenMinuteCriterion(results: readonly SimResult[], config: Config): CriterionResult {
  const target = config.balanceTargets.firstTenMinutes;
  const cards = stat(results, (r) => r.checkpoint.cards, false);
  const sector = stat(results, (r) => r.checkpoint.maxSector, false);
  const passes = (r: SimResult): boolean => r.checkpoint.cards >= target.minCards && r.checkpoint.maxSector >= target.minSector;
  return {
    medianCards: cards.median,
    medianSector: sector.median,
    passedMedian: cards.median >= target.minCards && sector.median >= target.minSector,
    failedSeeds: results.filter((r) => !passes(r)).map((r) => r.seed),
  };
}

export function formatRun(title: string, results: readonly SimResult[], config: Config, minutes: number): string {
  const lines: string[] = [];
  const target = config.balanceTargets.firstTenMinutes;
  lines.push(`## ${title}`);
  lines.push(`Сидов: ${results.length} (${results.map((r) => r.seed).join(', ')}), модельное время ${minutes} мин.`);
  lines.push('');
  lines.push('| Этап | spec, мин | sim медиана | откл. медианы от spec | sim худший (сид) |');
  lines.push('|---|---|---|---|---|');
  for (const row of SPEC_MINUTES) {
    const s = stat(results, (r) => asNumber(metric(r, row.key)), true);
    const mid = (row.min + row.max) / 2;
    const spec = row.min === row.max ? `${row.min}` : `${row.min}–${row.max}`;
    const dev = Number.isFinite(s.median) ? fmtPct(((s.median - mid) / mid) * 100) : '—';
    lines.push(`| ${row.label} | ${spec} | ${fmtMin(s.median, minutes)} | ${dev} | ${fmtMin(s.worst, minutes)} (#${s.worstSeed}) |`);
  }
  lines.push('');
  const cards = stat(results, (r) => r.checkpoint.cards, false);
  const sector = stat(results, (r) => r.checkpoint.maxSector, false);
  lines.push(`На ${target.minutes}-й минуте: карточек — медиана ${cards.median}, худший ${cards.worst} (#${cards.worstSeed}); ` +
    `максимальный сектор — медиана ${sector.median}, худший ${sector.worst} (#${sector.worstSeed}).`);
  const c = tenMinuteCriterion(results, config);
  const failed = c.failedSeeds.length === 0 ? 'все сиды проходят' : `не проходят сиды ${c.failedSeeds.map((s) => `#${s}`).join(', ')} (${c.failedSeeds.length} из ${results.length})`;
  lines.push(`Критерий ${target.minutes} минут (сектор ≥ ${target.minSector}, карточек ≥ ${target.minCards}): ${c.passedMedian ? 'выполнен' : 'нет'} на медиане; ${failed}.`);
  const spawned = stat(results, (r) => r.final.spawned / minutes, false);
  const popped = stat(results, (r) => r.final.popped / minutes, false);
  lines.push(`Темп за прогон: заспавнено ${spawned.median.toFixed(1)} тел/мин, лопнуто ${popped.median.toFixed(1)} тел/мин (медианы).`);
  return lines.join('\n');
}

export function formatTempoContribution(withTempo: readonly SimResult[], flat: readonly SimResult[]): string {
  const lines = ['## Вклад sectorTempo (медиана с темпом против медианы с единицами)', '', '| Этап | с темпом | без темпа | разница |', '|---|---|---|---|'];
  for (const row of SPEC_MINUTES) {
    const a = stat(withTempo, (r) => asNumber(metric(r, row.key)), true).median;
    const b = stat(flat, (r) => asNumber(metric(r, row.key)), true).median;
    const diff = Number.isFinite(a) && Number.isFinite(b) ? fmtPct(((a - b) / b) * 100) : '—';
    lines.push(`| ${row.label} | ${Number.isFinite(a) ? a.toFixed(1) : '—'} | ${Number.isFinite(b) ? b.toFixed(1) : '—'} | ${diff} |`);
  }
  return lines.join('\n');
}
