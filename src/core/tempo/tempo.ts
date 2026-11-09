// Темп секторов (docs/spec.md, «Темп секторов»): множители из config.sectorTempo,
// индекс — максимальный открытый сектор (темп растёт только вперёд, как пул видов).
import type { Config, SizeClass } from '../../data/types';

export interface Tempo {
  readonly spawnIntervalFactor: number;
  readonly lifeFactor: number;
  /** Веса размеров; действуют среди размеров, разрешённых виду. */
  readonly sizeWeights: Readonly<Record<SizeClass, number>>;
}

function at(values: readonly number[], index: number): number {
  const value = values[Math.max(0, Math.min(index, values.length - 1))];
  if (value === undefined) throw new Error('sectorTempo: пустой массив');
  return value;
}

export function tempoFor(maxSector: number, sectorTempo: Config['sectorTempo']): Tempo {
  const i = Math.max(1, maxSector) - 1;
  return {
    spawnIntervalFactor: at(sectorTempo.spawnIntervalFactor, i),
    lifeFactor: at(sectorTempo.lifeFactor, i),
    sizeWeights: {
      S: at(sectorTempo.sizeWeight.S, i),
      M: at(sectorTempo.sizeWeight.M, i),
      L: at(sectorTempo.sizeWeight.L, i),
    },
  };
}
