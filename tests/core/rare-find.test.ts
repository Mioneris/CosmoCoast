// «Редкая находка» с гарантией (spec «Прыжок», Ф18): тосты-события, повтор ★ после улёта, заряд в сейве,
// снятие при поимке и при исчерпании ★.
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/events';
import type { GameCore } from '../../src/core/game-core';
import { config, data, has, makeCore, must, ofType, popBody, popMany, saveJson, speciesUpTo, tickUntil } from './helpers';

const target = config.jump.progressTarget;
const windowMs = config.spawn.rareFindWindowSec * 1000;
const baseSave = (extra: Record<string, unknown> = {}) =>
  saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 1, jumpProgress: target, ...extra });
const spawned = (ev: readonly GameEvent[]) => ofType(ev, 'BodySpawned').map((e) => e.body);
const forcedBodies = (ev: readonly GameEvent[]) => spawned(ev).filter((b) => b.forced === 'rareFind');

/** Оверлей → награда → прыжок в сектор 2, прилёт. */
function armAndArrive(seed = 7): { core: GameCore; granted: GameEvent[] } {
  const core = makeCore(baseSave(), seed);
  core.openJumpOverlay();
  const granted = core.grantRewarded({ kind: 'rareFind' });
  core.startJump();
  tickUntil(core, (e) => has(e, 'JumpCompleted'));
  return { core, granted };
}

describe('«Редкая находка»: события и сейв', () => {
  it('а) награда → RareFindArmed с сектором и запрос сейва; заряд в snapshot', () => {
    const core = makeCore(baseSave(), 7);
    core.openJumpOverlay();
    const ev = core.grantRewarded({ kind: 'rareFind' });
    expect(ev).toEqual([{ type: 'RareFindArmed', sector: 2 }, { type: 'SaveRequested', reason: 'rareFind' }]);
    expect(core.snapshot().rareFind).toBe(2);
    expect(core.hasUnsavedChanges()).toBe(true);
  });

  it('д) кнопка не предлагается, если целевой сектор уже заряжен; повторная награда отклоняется', () => {
    const core = makeCore(baseSave(), 7);
    core.openJumpOverlay();
    core.grantRewarded({ kind: 'rareFind' });
    expect(ofType(core.openJumpOverlay(), 'JumpReady')[0]?.rareFindOffered).toBe(false);
    expect(core.grantRewarded({ kind: 'rareFind' })).toEqual([{ type: 'CommandRejected', command: 'grantRewarded:rareFind', reason: 'armed' }]);
  });

  it('г) заряд переживает «×» и перезагрузку: оверлей без кнопки, после прилёта — ★', () => {
    const first = makeCore(baseSave(), 7);
    first.openJumpOverlay();
    first.grantRewarded({ kind: 'rareFind' });
    first.dismissJumpOverlay();
    const json = first.serialize();
    expect(JSON.parse(json)).toMatchObject({ v: 1, rareFind: 2 });

    const core = makeCore(json, 3);
    expect(core.snapshot().rareFind).toBe(2);
    expect(ofType(core.openJumpOverlay(), 'JumpReady')[0]?.rareFindOffered).toBe(false);
    core.startJump();
    const ev = tickUntil(core, (e) => has(e, 'BodySpawned') && forcedBodies(e).length > 0);
    expect(forcedBodies(ev)).toHaveLength(1);
  });

  it('г) загрузка в секторе заряда — ожидание: ★ приходит в пределах окна', () => {
    const core = makeCore(baseSave({ sector: 2, rareFind: 2 }), 5);
    let elapsed = 0;
    const ev = tickUntil(core, (e) => {
      elapsed += 50;
      return forcedBodies(e).length > 0;
    });
    expect(elapsed).toBeLessThanOrEqual(windowMs);
    expect(ofType(ev, 'RareFindNear')).toHaveLength(1);
  });

  it('г) загрузка в другом секторе — заряд до прилёта: ★ в секторе 1 не появляются', () => {
    const core = makeCore(baseSave({ rareFind: 2 }), 5);
    const ev: GameEvent[] = [];
    for (let t = 0; t < 3 * windowMs; t += 50) ev.push(...core.tick(50));
    expect(forcedBodies(ev)).toHaveLength(0);
    expect(core.snapshot().rareFind).toBe(2);
  });

  it('г) ушёл из сектора, не поймав, — заряд остаётся и срабатывает на следующем прилёте', () => {
    const { core } = armAndArrive();
    const ev = tickUntil(core, (e) => forcedBodies(e).length > 0);
    expect(forcedBodies(ev)).toHaveLength(1);
    // игрок уходит, ★ не тронута: прыжок в сектор 1 (открыт) через атлас-перелёт
    const left = core.travelToSector(1);
    expect(has(left, 'JumpStarted')).toBe(true);
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(core.snapshot().rareFind).toBe(2);
    core.travelToSector(2);
    const back = tickUntil(core, (e) => forcedBodies(e).length > 0);
    expect(forcedBodies(back)).toHaveLength(1);
  });

  it('старый сейв без поля: заряда нет, поле не пишется; мусор в поле отбрасывается', () => {
    const old = makeCore(baseSave());
    expect(old.snapshot().rareFind).toBeUndefined();
    expect('rareFind' in JSON.parse(old.serialize())).toBe(false);
    for (const bad of ['2', 1, 9, -1, 2.5, null]) expect(makeCore(baseSave({ rareFind: bad })).snapshot().rareFind).toBeUndefined();
    expect(makeCore(baseSave({ rareFind: 3 })).snapshot().rareFind).toBe(3); // ещё не купленный сектор: награда на «Купить и лететь»
  });
});

describe('«Редкая находка»: тосты, повтор и снятие', () => {
  it('б) спавн ★ награды даёт ровно один RareFindNear, тело с forced и в пределах окна', () => {
    const { core } = armAndArrive();
    let elapsed = 0;
    const ev = tickUntil(core, (e) => {
      elapsed += 50;
      return forcedBodies(e).length > 0;
    });
    const body = must(forcedBodies(ev)[0]);
    expect(elapsed).toBeLessThanOrEqual(windowMs);
    expect(data.species.find((s) => s.id === body.speciesId)).toMatchObject({ tier: 'rare', sector: 2 });
    expect(ofType(ev, 'RareFindNear')).toEqual([{ type: 'RareFindNear', sector: 2, bodyId: body.id }]);
  });

  it('в) ★ улетела без тапа → следующий спавн снова ★ награды, с новым тостом; второе тело не спавнится, пока первое на экране', () => {
    const { core } = armAndArrive();
    const bodies: GameEvent[] = [];
    let flying = 0;
    let maxFlying = 0;
    let expired = 0;
    let respawned = false;
    for (let t = 0; t < 600_000 && !respawned; t += 50) {
      const ev = core.tick(50);
      bodies.push(...ev);
      flying += forcedBodies(ev).length;
      maxFlying = Math.max(maxFlying, flying);
      const forcedIds = new Set(forcedBodies(bodies).map((b) => b.id));
      for (const e of ofType(ev, 'BodyExpired')) {
        if (forcedIds.has(e.id)) {
          flying -= 1;
          expired += 1;
        }
      }
      // не тапаем ★ награды; остальные тела не лопаем тоже
      respawned = expired >= 2 && flying > 0;
    }
    expect(respawned).toBe(true);
    expect(maxFlying).toBe(1);
    expect(ofType(bodies, 'RareFindNear').length).toBe(forcedBodies(bodies).length);
    expect(core.snapshot().rareFind).toBe(2);
  });

  it('д) ★ награды лопнута → заряд снят, при следующем прилёте тоста нет', () => {
    const { core } = armAndArrive();
    const ev = tickUntil(core, (e) => forcedBodies(e).length > 0);
    const popped = popBody(core, must(forcedBodies(ev)[0]).id);
    expect(has(popped, 'BodyPopped')).toBe(true);
    expect(core.snapshot().rareFind).toBeUndefined();
    expect(core.hasUnsavedChanges()).toBe(true);
    core.travelToSector(1);
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    core.travelToSector(2);
    const again: GameEvent[] = [];
    for (let t = 0; t < 3 * windowMs; t += 50) again.push(...core.tick(50));
    expect(forcedBodies(again)).toHaveLength(0);
    expect(has(again, 'RareFindNear')).toBe(false);
  });

  it('д) в секторе не осталось неоткрытых ★ (загрузка) — заряд снят без тоста', () => {
    const rares = data.species.filter((s) => s.sector === 2 && s.tier === 'rare');
    const species = { ...speciesUpTo(2), ...Object.fromEntries(rares.map((s) => [s.id, 1])) };
    const core = makeCore(baseSave({ species, sector: 2, rareFind: 2 }), 5);
    expect(core.snapshot().rareFind).toBeUndefined();
    const ev: GameEvent[] = [];
    for (let t = 0; t < 2 * windowMs; t += 50) ev.push(...core.tick(50));
    expect(has(ev, 'RareFindNear')).toBe(false);
  });

  it('д) последнюю ★ сектора поймал обычным спавном — заряд снят без тоста', () => {
    const rares = data.species.filter((s) => s.sector === 2 && s.tier === 'rare');
    const last = must(rares[0]);
    const species = Object.fromEntries(Object.keys(speciesUpTo(2)).filter((id) => id !== last.id).map((id) => [id, 1]));
    const core = makeCore(baseSave({ species, rareFind: 2 }), 5);
    expect(core.snapshot().rareFind).toBe(2);
    const ev = popMany(core, 400);
    expect(has(ev, 'RareFindNear')).toBe(false);
    expect(core.snapshot().rareFind).toBeUndefined();
  });
});
