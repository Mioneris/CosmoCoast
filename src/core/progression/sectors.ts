// Сектора (docs/spec.md, «Виды и сектора», «Прыжок»): покупка строго по порядку,
// цель прыжка по полоске — вперёд (покупка следующего или рубеж), круг — когда куплено всё.
import type { SectorConfig } from '../../data/types';

export type BuySectorCheck = 'ok' | 'unknown' | 'owned' | 'notNext' | 'notReleased' | 'noDust';

export function maxSector(owned: readonly number[]): number {
  return owned.reduce((m, s) => Math.max(m, s), 1);
}

/** Следующий сектор к покупке или null, если куплены все выпущенные. */
export function nextSectorToBuy(owned: readonly number[], releasedSectors: number): number | null {
  const next = maxSector(owned) + 1;
  return next <= releasedSectors ? next : null;
}

export function checkBuySector(
  id: number,
  owned: readonly number[],
  dust: number,
  sectors: readonly SectorConfig[],
  releasedSectors: number,
): BuySectorCheck {
  const sector = sectors.find((s) => s.id === id);
  if (!sector) return 'unknown';
  if (owned.includes(id)) return 'owned';
  if (id > releasedSectors) return 'notReleased';
  if (id !== maxSector(owned) + 1) return 'notNext';
  if (dust < sector.price) return 'noDust';
  return 'ok';
}

/** Следующий открытый сектор по кругу (1→2→…→max→1); если открыт один — он же. */
export function jumpTarget(owned: readonly number[], current: number): number {
  const sorted = [...owned].sort((a, b) => a - b);
  const after = sorted.find((s) => s > current);
  return after ?? sorted[0] ?? current;
}

/** План прыжка по полоске (spec «Прыжок», решено 10.11): купить следующий сектор и лететь, лететь на рубеж или круг. */
export type JumpPlan =
  | { readonly mode: 'buy'; readonly target: number; readonly price: number }
  /** need/needSector — только когда следующий сектор есть, но пыли не хватает. */
  | { readonly mode: 'fly'; readonly target: number; readonly need?: number; readonly needSector?: number };

export function jumpPlan(
  owned: readonly number[],
  current: number,
  dust: number,
  sectors: readonly SectorConfig[],
  releasedSectors: number,
): JumpPlan {
  const next = nextSectorToBuy(owned, releasedSectors);
  if (next === null) return { mode: 'fly', target: jumpTarget(owned, current) };
  const price = sectors.find((s) => s.id === next)?.price ?? 0;
  if (dust >= price) return { mode: 'buy', target: next, price };
  return { mode: 'fly', target: maxSector(owned), need: price - dust, needSector: next };
}
