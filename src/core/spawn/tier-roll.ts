// Тир на спавне (docs/spec.md, «Выбор вида на спавне», п. 3 и 5):
// сначала ★★ (если есть в пуле), затем ★ (если есть), иначе обычный; pity поверх бросков.
// Pity: в каждых N подряд спавнах, пока тир есть в пуле, хотя бы один такой тир —
// N-й спавн без ★ подряд принудительно ★ (N = spawn.pity.rareAfterSpawns), так же для ★★.
// Счётчики живут в сессии и не пишутся в сейв. Тир, которого нет в пуле, не копит pity.
import type { Config, Tier } from '../../data/types';
import type { Rng } from '../ports';
import { chance } from '../random';

export interface PityCounters {
  /** Спавнов подряд без ★, пока ★ есть в пуле. */
  sinceRare: number;
  /** Спавнов подряд без ★★, пока ★★ есть в пуле. */
  sinceLegend: number;
}

export interface TierAvailability {
  readonly hasRare: boolean;
  readonly hasLegend: boolean;
}

export interface TierRoll {
  readonly tier: Tier;
  readonly byPity: boolean;
}

export function newPityCounters(): PityCounters {
  return { sinceRare: 0, sinceLegend: 0 };
}

export function rollTier(
  rng: Rng,
  available: TierAvailability,
  pity: Readonly<PityCounters>,
  spawn: Config['spawn'],
): TierRoll {
  if (available.hasLegend && pity.sinceLegend + 1 >= spawn.pity.legendAfterSpawns) return { tier: 'legend', byPity: true };
  if (available.hasRare && pity.sinceRare + 1 >= spawn.pity.rareAfterSpawns) return { tier: 'rare', byPity: true };
  if (available.hasLegend && chance(rng, spawn.legendChance)) return { tier: 'legend', byPity: false };
  if (available.hasRare && chance(rng, spawn.rareChance)) return { tier: 'rare', byPity: false };
  return { tier: 'common', byPity: false };
}

/** Какие тиры есть среди неоткрытых видов пула («Новый вид»). */
export interface DiscoveryTiers {
  readonly common: boolean;
  readonly rare: boolean;
  readonly legend: boolean;
}

/**
 * Тир тела «Нового вида» (spec «Новый вид»): обычные броски (★★, затем ★, иначе обычный) только среди
 * тиров, где остались неоткрытые виды; тир без неоткрытых пропускается. Pity не участвует.
 * null — неоткрытых нет ни в одном тире.
 */
export function rollDiscoveryTier(rng: Rng, has: DiscoveryTiers, spawn: Config['spawn']): Tier | null {
  if (has.legend && chance(rng, spawn.legendChance)) return 'legend';
  if (has.rare && chance(rng, spawn.rareChance)) return 'rare';
  if (has.common) return 'common';
  if (has.rare) return 'rare';
  return has.legend ? 'legend' : null;
}

/** Счётчики после спавна тира `tier` (п. 5: ★ сбрасывает счётчик ★, ★★ — счётчик ★★). */
export function advancePity(pity: PityCounters, tier: Tier, available: TierAvailability): void {
  if (tier === 'rare') pity.sinceRare = 0;
  else if (available.hasRare) pity.sinceRare += 1;
  if (tier === 'legend') pity.sinceLegend = 0;
  else if (available.hasLegend) pity.sinceLegend += 1;
}
