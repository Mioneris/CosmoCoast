import { describe, expect, it } from 'vitest';
import { tempoFor } from '../../src/core/tempo/tempo';
import { config, must } from './helpers';

const sectors = config.sectors.map((s) => s.id);

describe('tempoFor', () => {
  it('сектор 1 — эталон: все множители 1', () => {
    expect(tempoFor(1, config.sectorTempo)).toEqual({ spawnIntervalFactor: 1, lifeFactor: 1, sizeWeights: { S: 1, M: 1, L: 1 } });
  });

  it('монотонен: интервал и жизнь не растут, доля S не падает, доля L не растёт', () => {
    const t = sectors.map((s) => tempoFor(s, config.sectorTempo));
    for (let i = 1; i < t.length; i++) {
      const prev = must(t[i - 1]);
      const cur = must(t[i]);
      expect(cur.spawnIntervalFactor).toBeLessThanOrEqual(prev.spawnIntervalFactor);
      expect(cur.lifeFactor).toBeLessThanOrEqual(prev.lifeFactor);
      expect(cur.sizeWeights.S).toBeGreaterThanOrEqual(prev.sizeWeights.S);
      expect(cur.sizeWeights.L).toBeLessThanOrEqual(prev.sizeWeights.L);
    }
    expect(must(t.at(-1)).spawnIntervalFactor).toBeLessThan(must(t[0]).spawnIntervalFactor);
  });

  it('берёт значения из config.sectorTempo по индексу сектора', () => {
    expect(tempoFor(5, config.sectorTempo).spawnIntervalFactor).toBe(config.sectorTempo.spawnIntervalFactor[4]);
    expect(tempoFor(3, config.sectorTempo).sizeWeights.S).toBe(config.sectorTempo.sizeWeight.S[2]);
  });
});
