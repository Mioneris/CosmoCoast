// Каталог видов: индексы по сектору, тиру и типу, пул по максимальному открытому сектору
// (docs/spec.md, «Выбор вида на спавне») и виды выпущенных секторов (config.release.sectors).
import type { Kind, Species, Tier } from '../../data/types';

export interface Catalog {
  readonly all: readonly Species[];
  /** Число выпущенных секторов: min(release.sectors, число секторов в config). */
  readonly releasedSectors: number;
  /** Виды выпущенных секторов — знаменатель M в «N/M». */
  readonly released: readonly Species[];
  byId(id: string): Species | undefined;
  /** Собственный список сектора (его K видов). */
  ofSector(sector: number): readonly Species[];
  ofTier(tier: Tier): readonly Species[];
  ofKind(kind: Kind): readonly Species[];
  /** Пул спавна: все виды секторов 1..maxSector (не дальше выпущенных). */
  pool(maxSector: number): readonly Species[];
  /** Пул спавна одного тира. */
  poolOfTier(maxSector: number, tier: Tier): readonly Species[];
}

function groupBy<K, T>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

export function createCatalog(species: readonly Species[], releaseSectors: number, sectorCount: number): Catalog {
  const releasedSectors = Math.max(1, Math.min(releaseSectors, sectorCount));
  const byId = new Map(species.map((s) => [s.id, s]));
  const bySector = groupBy(species, (s) => s.sector as number);
  const byTier = groupBy(species, (s) => s.tier);
  const byKind = groupBy(species, (s) => s.kind);
  const released = species.filter((s) => s.sector <= releasedSectors);

  const pools: Species[][] = [];
  for (let max = 1; max <= releasedSectors; max++) pools.push(species.filter((s) => s.sector <= max));
  const poolIndex = (maxSector: number): number => Math.max(1, Math.min(maxSector, releasedSectors)) - 1;
  const poolsByTier = pools.map((pool) => groupBy(pool, (s) => s.tier));

  return {
    all: species,
    releasedSectors,
    released,
    byId: (id) => byId.get(id),
    ofSector: (sector) => bySector.get(sector) ?? [],
    ofTier: (tier) => byTier.get(tier) ?? [],
    ofKind: (kind) => byKind.get(kind) ?? [],
    pool: (maxSector) => pools[poolIndex(maxSector)] ?? [],
    poolOfTier: (maxSector, tier) => poolsByTier[poolIndex(maxSector)]?.get(tier) ?? [],
  };
}
