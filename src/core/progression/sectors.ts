// Сектора (docs/spec.md, «Виды и сектора»): покупка строго по порядку. Цель и режим полоски «до прыжка» — jump-bar.ts.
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
