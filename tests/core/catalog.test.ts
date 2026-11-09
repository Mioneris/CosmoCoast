import { describe, expect, it } from 'vitest';
import { createCatalog } from '../../src/core/catalog/catalog';
import { catalog, config, data } from './helpers';

describe('catalog', () => {
  it('индексы по сектору, тиру и типу покрывают все 50 видов', () => {
    const bySector = [1, 2, 3, 4, 5].map((s) => catalog.ofSector(s).length);
    expect(bySector).toEqual([8, 9, 10, 11, 12]);
    expect(catalog.ofTier('common').length + catalog.ofTier('rare').length + catalog.ofTier('legend').length).toBe(50);
    expect(catalog.ofKind('ship').every((s) => s.kind === 'ship')).toBe(true);
  });

  it('пул растёт только с максимальным сектором: 8, 17, 27, 38, 50', () => {
    expect([1, 2, 3, 4, 5].map((m) => catalog.pool(m).length)).toEqual([8, 17, 27, 38, 50]);
  });

  it('★★ в пуле только при максимальном секторе 5', () => {
    expect([1, 2, 3, 4].map((m) => catalog.poolOfTier(m, 'legend').length)).toEqual([0, 0, 0, 0]);
    expect(catalog.poolOfTier(5, 'legend').length).toBe(3);
  });

  it('при release.sectors = 3 знаменатель атласа — виды секторов 1–3, пул не выходит за 3-й', () => {
    const short = createCatalog(data.species, 3, config.sectors.length);
    expect(short.releasedSectors).toBe(3);
    expect(short.released.length).toBe(27);
    expect(short.pool(5).length).toBe(27);
    expect(short.poolOfTier(5, 'legend')).toEqual([]);
  });
});
