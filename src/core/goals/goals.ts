// Цель и прогресс (docs/spec.md, «Цель и прогресс»): «N/K» по собственному списку сектора,
// «N/M» по видам выпущенных секторов (config.release.sectors).
import type { Catalog } from '../catalog/catalog';

export interface Counter {
  readonly n: number;
  readonly total: number;
}

const countOpened = (ids: readonly { id: string }[], isDiscovered: (id: string) => boolean): number =>
  ids.filter((s) => isDiscovered(s.id)).length;

export function sectorGoal(catalog: Catalog, sector: number, isDiscovered: (id: string) => boolean): Counter {
  const own = catalog.ofSector(sector);
  return { n: countOpened(own, isDiscovered), total: own.length };
}

export function atlasGoal(catalog: Catalog, isDiscovered: (id: string) => boolean): Counter {
  return { n: countOpened(catalog.released, isDiscovered), total: catalog.released.length };
}

export const isComplete = (c: Counter): boolean => c.total > 0 && c.n >= c.total;
