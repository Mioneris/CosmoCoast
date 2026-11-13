// Дозатор новых видов (docs/spec.md, «Выбор вида на спавне», п. 4а): чистые функции, спавнер и ядро.
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/events';
import type { GameCore } from '../../src/core/game-core';
import { createSeededRng } from '../../src/core/random';
import { commonCandidates, gapSecFor, isDispenserClosed } from '../../src/core/spawn/dispenser';
import { Spawner, type SpawnContext } from '../../src/core/spawn/spawner';
import type { Species } from '../../src/data/types';
import { catalog, config, has, makeCore, must, ofType, saveJson, speciesUpTo, withConfig, ZONE_VIEW } from './helpers';

const ctx = (maxSector: number, discovered: ReadonlySet<string>, over: Partial<SpawnContext> = {}): SpawnContext => ({
  maxSector,
  vanish: config.flight.vanishPoint,
  view: ZONE_VIEW,
  isDiscovered: (id) => discovered.has(id),
  rareFind: [],
  discovery: false,
  dispenserClosed: true,
  ...over,
});

const commonsOf = (maxSector: number): Species[] => [...catalog.poolOfTier(maxSector, 'common')];
const ids = (list: readonly Species[]): Set<string> => new Set(list.map((s) => s.id));

describe('dispenser.ts: чистые функции', () => {
  it('gapSecFor: по максимальному сектору; короткий массив — последнее значение; сектор 1 — 0', () => {
    expect(gapSecFor([0, 20, 40, 60, 90], 1)).toBe(0);
    expect(gapSecFor([0, 20, 40, 60, 90], 3)).toBe(40);
    expect(gapSecFor([0, 20, 40, 60, 90], 5)).toBe(90);
    expect(gapSecFor([0, 20], 5)).toBe(20);
    expect(gapSecFor([], 3)).toBe(0);
    expect(gapSecFor(config.spawn.newCardGapSec, 1)).toBe(0);
  });

  it('isDispenserClosed: null — истёк; 0 — выключен; иначе до gapSec с последней карточки', () => {
    expect(isDispenserClosed(null, 1000, 40)).toBe(false);
    expect(isDispenserClosed(1000, 1001, 0)).toBe(false);
    expect(isDispenserClosed(1000, 1000, 40)).toBe(true);
    expect(isDispenserClosed(1000, 40_999, 40)).toBe(true);
    expect(isDispenserClosed(1000, 41_000, 40)).toBe(false);
  });

  it('commonCandidates: закрыт — только открытые; открытых нет или дозатор открыт — список прежний', () => {
    const list = commonsOf(2);
    const open = new Set([list[0]?.id ?? '', list[1]?.id ?? '']);
    expect(ids(commonCandidates(list, (id) => open.has(id), true))).toEqual(open);
    expect(commonCandidates(list, (id) => open.has(id), false)).toBe(list);
    expect(commonCandidates(list, () => false, true)).toBe(list);
  });
});

describe('спавнер при закрытом дозаторе', () => {
  const quiet = withConfig((c) => ({ ...c, spawn: { ...c.spawn, rareChance: 0, legendChance: 0, pity: { rareAfterSpawns: 1e9, legendAfterSpawns: 1e9 } } }));
  const spawnerOf = (gd = quiet, seed = 1): Spawner => new Spawner(gd.config, catalog, createSeededRng(seed));

  it('обычный тир выбирает только открытые виды пула', () => {
    const open = ids(commonsOf(3).filter((_, i) => i % 3 === 0));
    const spawner = spawnerOf();
    for (let i = 0; i < 1500; i++) {
      const body = spawner.spawn(ctx(3, open));
      expect(open.has(body.speciesId)).toBe(true);
    }
  });

  it('открытых обычных в пуле нет — кандидаты прежние (неоткрытые выпадают)', () => {
    const spawner = spawnerOf();
    const seen = new Set<string>();
    for (let i = 0; i < 1500; i++) seen.add(spawner.spawn(ctx(3, new Set())).speciesId);
    expect(seen.size).toBeGreaterThan(10);
  });

  it('открыт дозатор — неоткрытые обычные выпадают с весом ×3', () => {
    const list = commonsOf(3);
    const open = ids(list.slice(1));
    const spawner = spawnerOf();
    let hits = 0;
    const n = 6000;
    for (let i = 0; i < n; i++) if (!open.has(spawner.spawn(ctx(3, open, { dispenserClosed: false })).speciesId)) hits += 1;
    expect(hits).toBeGreaterThan(0);
    expect(hits / n).toBeGreaterThan(2.2 / (list.length + 2));
  });

  it('★ и ★★ дозатор не ограничивает: неоткрытые ★/★★ выпадают по броскам', () => {
    const spawner = spawnerOf(withConfig((c) => c), 7);
    const tiers = new Set<string>();
    for (let i = 0; i < 6000; i++) {
      const body = spawner.spawn(ctx(5, new Set()));
      tiers.add(body.tier);
    }
    expect(tiers).toEqual(new Set(['common', 'rare', 'legend']));
  });

  it('pity ★ срабатывает как раньше, на неоткрытом виде', () => {
    const spawner = spawnerOf(withConfig((c) => ({ ...c, spawn: { ...c.spawn, rareChance: 0, legendChance: 0 } })));
    const open = ids(commonsOf(2));
    const bodies = Array.from({ length: 40 }, () => spawner.spawn(ctx(2, open)));
    expect(bodies.slice(0, 39).every((b) => b.tier === 'common')).toBe(true);
    expect(bodies[39]?.tier).toBe('rare');
    expect(bodies[39]?.forced).toBe('pityRare');
  });

  it('«Новый вид» и «Редкая находка» дозатор обходят', () => {
    const spawner = spawnerOf();
    const open = ids(commonsOf(3));
    const discovered = spawner.spawn(ctx(3, open, { discovery: true }));
    expect(discovered.forced).toBe('discovery');
    expect(open.has(discovered.speciesId)).toBe(false);
    const rare = catalog.poolOfTier(3, 'rare');
    const found = spawner.spawn(ctx(3, open, { rareFind: rare }));
    expect(found.forced).toBe('rareFind');
    expect(found.tier).toBe('rare');
  });

  it('детерминизм: тот же сид — та же последовательность', () => {
    const open = ids(commonsOf(3).filter((_, i) => i % 2 === 0));
    const run = (): string[] => {
      const spawner = spawnerOf(quiet, 5);
      return Array.from({ length: 300 }, () => spawner.spawn(ctx(3, open)).speciesId);
    };
    expect(run()).toEqual(run());
  });
});

// ---------- ядро: игровое время, сброс таймера, сектор 1 ----------

/** Сектора 1–3 открыты; из обычных видов сектора 1–3 неоткрыты `hidden` штук; ★ и pity выключены. */
const HIDDEN = 6;
const scenario = (over: { gaps?: readonly number[]; hyperjumpSec?: number; extraSave?: Record<string, unknown> } = {}) => {
  const hidden = commonsOf(3).slice(0, HIDDEN);
  const hiddenIds = ids(hidden);
  const species = Object.fromEntries(Object.keys(speciesUpTo(3)).filter((id) => !hiddenIds.has(id)).map((id) => [id, 1]));
  const gd = withConfig((c) => ({
    ...c,
    spawn: { ...c.spawn, rareChance: 0, legendChance: 0, pity: { rareAfterSpawns: 1e9, legendAfterSpawns: 1e9 }, newCardGapSec: over.gaps ?? [0, 20, 40, 60, 90] },
    jump: { ...c.jump, hyperjumpSec: over.hyperjumpSec ?? c.jump.hyperjumpSec },
  }));
  const save = saveJson({ species, sectors: [1, 2, 3], sector: 3, ...over.extraSave });
  return { hiddenIds, core: makeCore(save, 3, gd) };
};

/** Крутит время (без тапов) до `seconds` и возвращает события; `until` останавливает раньше. */
const run = (core: GameCore, seconds: number, until?: (ev: GameEvent[]) => boolean): { events: GameEvent[]; elapsedMs: number } => {
  const events: GameEvent[] = [];
  let elapsedMs = 0;
  while (elapsedMs < seconds * 1000) {
    const ev = core.tick(50);
    elapsedMs += 50;
    events.push(...ev);
    if (until?.(ev)) break;
  }
  return { events, elapsedMs };
};

/** Ждёт тело скрытого вида и лопает его: открывает новую карточку. */
const openNewCard = (core: GameCore, hiddenIds: Set<string>): string => {
  let opened: string | null = null;
  for (let t = 0; t < 120_000 && opened === null; t += 50) {
    core.tick(50);
    for (const spec of core.bodySpecs()) {
      if (opened !== null || !hiddenIds.has(spec.speciesId)) continue;
      const frame = core.frames().find((f) => f.id === spec.id);
      if (!frame) continue;
      const card = ofType(core.tap(frame.x, frame.y), 'CardUnlocked')[0];
      if (card) opened = card.speciesId;
    }
  }
  // открытый вид больше не «скрытый»: его спавн законен
  const id = must(opened, 'новая карточка');
  hiddenIds.delete(id);
  return id;
};

const spawnedHidden = (events: readonly GameEvent[], hiddenIds: ReadonlySet<string>): string[] =>
  ofType(events, 'BodySpawned').map((e) => e.body.speciesId).filter((id) => hiddenIds.has(id));

describe('ядро: окно дозатора по игровому времени', () => {
  it('после новой карточки неоткрытые обычные не спавнятся gap секунд, потом возвращаются', () => {
    const { core, hiddenIds } = scenario();
    const gap = must(config.spawn.newCardGapSec[2]);
    const first = openNewCard(core, hiddenIds);
    const closed = run(core, gap - 0.5);
    expect(spawnedHidden(closed.events, hiddenIds)).toEqual([]);
    expect(ofType(closed.events, 'BodySpawned').length).toBeGreaterThan(gap / 3);
    const after = run(core, 60, (ev) => spawnedHidden(ev, hiddenIds).length > 0);
    const late = spawnedHidden(after.events, hiddenIds);
    expect(late.length).toBeGreaterThan(0);
    expect(late).not.toContain(first);
  });

  it('первая новая карточка сектора не ждёт: на старте сессии неоткрытый вид приходит быстро', () => {
    const { core, hiddenIds } = scenario();
    const start = run(core, 30, (ev) => spawnedHidden(ev, hiddenIds).length > 0);
    expect(spawnedHidden(start.events, hiddenIds).length).toBeGreaterThan(0);
  });

  it('гиперпрыжок и отсутствие tick время не двигают: окно остаётся закрытым после долгого прыжка', () => {
    const { core, hiddenIds } = scenario({
      gaps: [0, 20, 40, 40, 90],
      hyperjumpSec: 100,
      extraSave: { sectors: [1, 2, 3, 4], jumpProgress: config.jump.progressTarget },
    });
    openNewCard(core, hiddenIds);
    run(core, 5);
    expect(has(core.openJumpOverlay(), 'JumpReady')).toBe(true);
    core.startJump();
    const jump = run(core, 101, (ev) => has(ev, 'JumpCompleted'));
    expect(has(jump.events, 'JumpCompleted')).toBe(true);
    expect(core.tick(0)).toEqual([]);
    const after = run(core, 30);
    expect(spawnedHidden(after.events, hiddenIds)).toEqual([]);
  });

  it('SectorBought сбрасывает таймер: новая карточка приходит сразу, без покупки — нет', () => {
    const control = scenario({ extraSave: { dust: 5000 } });
    openNewCard(control.core, control.hiddenIds);
    expect(run(control.core, 20).events.some((e) => e.type === 'CardUnlocked')).toBe(false);

    const bought = scenario({ extraSave: { dust: 5000 } });
    openNewCard(bought.core, bought.hiddenIds);
    run(bought.core, 1);
    expect(has(bought.core.buySector(4), 'SectorBought')).toBe(true);
    // тела сектора 4 и скрытые виды снова доступны; тапаем всё, что летит
    let unlocked = false;
    for (let t = 0; t < 20_000 && !unlocked; t += 50) {
      bought.core.tick(50);
      for (const f of bought.core.frames()) unlocked ||= has(bought.core.tap(f.x, f.y), 'CardUnlocked');
    }
    expect(unlocked).toBe(true);
  });

  it('загрузка сейва: таймер истёк, неоткрытые виды возвращаются сразу', () => {
    const { core, hiddenIds } = scenario();
    openNewCard(core, hiddenIds);
    core.load(core.serialize());
    const start = run(core, 30, (ev) => spawnedHidden(ev, hiddenIds).length > 0);
    expect(spawnedHidden(start.events, hiddenIds).length).toBeGreaterThan(0);
  });

  it('gap 0 в секторе 1: дозатор выключен, новые карточки идут подряд', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1], sector: 1 }), 2);
    let cards = 0;
    for (let t = 0; t < 40_000; t += 50) {
      core.tick(50);
      for (const f of core.frames()) cards += ofType(core.tap(f.x, f.y), 'CardUnlocked').length;
    }
    expect(cards).toBeGreaterThanOrEqual(5);
  });

  it('детерминизм: тот же сид — те же спавны', () => {
    const trace = (): string[] => {
      const { core, hiddenIds } = scenario();
      openNewCard(core, hiddenIds);
      return ofType(run(core, 90).events, 'BodySpawned').map((e) => e.body.speciesId);
    };
    expect(trace()).toEqual(trace());
  });
});
