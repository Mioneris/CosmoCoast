// Общие заготовки тестов ядра: данные игры, сборка сейва, ядро с seeded Rng, поиск событий.
import { createCatalog } from '../../src/core/catalog/catalog';
import type { EventOf, GameEvent, GameEventType } from '../../src/core/events';
import { GameCore } from '../../src/core/game-core';
import { zoneArea } from '../../src/core/flight/visible';
import type { GameData } from '../../src/core/game-data';
import { createSeededRng } from '../../src/core/random';
import { gameData } from '../../src/data';
import type { Config, Species } from '../../src/data/types';

export const data: GameData = gameData;
export const config = data.config;
/** Видимая область по умолчанию — зона 540×960. */
export const ZONE_VIEW = zoneArea(config.canvas);
export const catalog = createCatalog(data.species, config.release.sectors, config.sectors.length);

/** Данные с изменённым config (например, release.sectors = 3). */
export function withConfig(patch: (c: Config) => Config): GameData {
  return { ...data, config: patch(config) };
}

export function speciesById(id: string): Species {
  const s = catalog.byId(id);
  if (!s) throw new Error(`нет вида ${id}`);
  return s;
}

/** Виды, у которых есть ★ / ★★ / обычные — для выбора конкретных id в тестах. */
export const firstOf = (pred: (s: Species) => boolean): Species => {
  const s = data.species.find(pred);
  if (!s) throw new Error('нет подходящего вида');
  return s;
};

/** Сейв-строка из частичного объекта (недостающее разбор достроит сам). */
export const saveJson = (fields: Record<string, unknown>): string => JSON.stringify({ v: 1, ...fields });

/** Все известные виды секторов 1..max как открытые карточки. */
export function speciesUpTo(maxSector: number): Record<string, number> {
  return Object.fromEntries(data.species.filter((s) => s.sector <= maxSector).map((s) => [s.id, 1]));
}

export function makeCore(save: string | null = null, seed = 1, gd: GameData = data): GameCore {
  return new GameCore({ data: gd, rng: createSeededRng(seed), save });
}

export const ofType = <T extends GameEventType>(events: readonly GameEvent[], type: T): EventOf<T>[] =>
  events.filter((e): e is EventOf<T> => e.type === type);

export const has = (events: readonly GameEvent[], type: GameEventType): boolean => events.some((e) => e.type === type);

/** Крутить время, пока не появится тело; вернуть события. */
export function tickUntil(core: GameCore, pred: (events: GameEvent[]) => boolean, stepMs = 50, maxMs = 120_000): GameEvent[] {
  const all: GameEvent[] = [];
  for (let t = 0; t < maxMs; t += stepMs) {
    const ev = core.tick(stepMs);
    all.push(...ev);
    if (pred(ev)) return all;
  }
  throw new Error('tickUntil: условие не наступило');
}

/** Лопнуть тело по его текущей позиции. */
export function popBody(core: GameCore, id: number): GameEvent[] {
  const frame = core.frames().find((f) => f.id === id);
  if (!frame) throw new Error(`нет тела ${id}`);
  return core.tap(frame.x, frame.y);
}

/** Спавнить и лопать тела, пока не наберётся n лопаний; вернуть все события. */
export function popMany(core: GameCore, n: number): GameEvent[] {
  const all: GameEvent[] = [];
  let popped = 0;
  for (let t = 0; popped < n && t < 3_600_000; t += 50) {
    all.push(...core.tick(50));
    for (const f of core.frames()) {
      if (popped >= n) break;
      const ev = core.tap(f.x, f.y);
      popped += ofType(ev, 'BodyPopped').length;
      all.push(...ev);
    }
  }
  if (popped < n) throw new Error('popMany: не набрали лопаний');
  return all;
}

/** Значение обязано быть: иначе тест падает понятной ошибкой (вместо `!`). */
export function must<T>(value: T | undefined | null, what = 'значение'): T {
  if (value === undefined || value === null) throw new Error(`ожидалось ${what}`);
  return value;
}
