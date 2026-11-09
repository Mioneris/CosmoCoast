// Стартовый сейв для dev-параметров ?sector=N и ?bench=1 (только import.meta.env.DEV).
// Строка идёт в MemoryStorage так же, как настоящий сейв, поэтому ядро ничего не знает о dev-режиме.
import type { Config } from '../data/types';

/** Открыты сектора 1..N, текущий N; одна карточка (первое тело), чтобы обучение не держало спавн. Полоска и заряд — ?bar, ?charge. */
export function devSaveForSector(sector: number, config: Config, dust = 0, jumpProgress = 0, charge = 0): string {
  const sectors = Array.from({ length: sector }, (_, i) => i + 1);
  return JSON.stringify({
    v: config.save.schemaVersion,
    sectors,
    sector,
    dust,
    jumpProgress,
    charge,
    species: { [config.onboarding.firstBodySpeciesId]: 1 },
    flags: { tapHint: true, atlasHint: true, jumpHint: true },
  });
}

/** Конфиг для замера fps: спавн каждый кадр, чтобы на экране всегда было flight.maxBodies тел. */
export function benchConfig(config: Config): Config {
  return { ...config, flight: { ...config.flight, spawnIntervalSec: { min: 0.05, max: 0.05 } } };
}
