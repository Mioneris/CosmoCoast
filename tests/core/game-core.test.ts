import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/events';
import { config, has, makeCore, must, ofType, popBody, popMany, saveJson, speciesById, speciesUpTo, tickUntil, withConfig } from './helpers';

const target = config.jump.progressTarget;
const spawnedBody = (ev: readonly GameEvent[]) => must(ofType(ev, 'BodySpawned')[0], 'BodySpawned').body;

describe('первое тело сессии', () => {
  it('при 0 карточек — onboarding.firstBodySpeciesId в точке и размере onboarding.firstBody с tapHint', () => {
    const core = makeCore();
    const ev = core.tick(16);
    const body = spawnedBody(ev);
    const { firstBody } = config.onboarding;
    expect(body.speciesId).toBe(config.onboarding.firstBodySpeciesId);
    expect(body.speciesId).toBe('planet-rock');
    expect(body.pinned).toBe(true);
    expect(body.end).toEqual({ x: firstBody.x, y: firstBody.y });
    expect(body.size).toBe(firstBody.size);
    expect(ofType(ev, 'HintShown').map((e) => e.hint)).toEqual(['tapHint']);
  });

  it('первое тело берёт точку и размер из config.onboarding.firstBody, а не из констант', () => {
    const moved = withConfig((c) => ({ ...c, onboarding: { ...c.onboarding, firstBody: { x: 200, y: 600, size: 'S' } } }));
    const body = spawnedBody(makeCore(null, 1, moved).tick(16));
    expect(body.end).toEqual({ x: 200, y: 600 });
    expect(body.size).toBe('S');
  });

  it('tapHint: флаг ставится при первом лопании, а не при показе', () => {
    const core = makeCore();
    const body = spawnedBody(core.tick(16));
    expect(core.status().flags.tapHint).toBe(false);
    expect(core.hasUnsavedChanges()).toBe(false);
    popBody(core, body.id);
    expect(core.status().flags.tapHint).toBe(true);
  });

  it('tapHint: перезагрузка до первого тапа снова показывает палец', () => {
    const core = makeCore();
    core.tick(16);
    const reloaded = makeCore(core.serialize());
    const ev = reloaded.tick(16);
    expect(spawnedBody(ev).pinned).toBe(true);
    expect(ofType(ev, 'HintShown').map((e) => e.hint)).toEqual(['tapHint']);
  });

  it('пока первое тело не лопнуто, обычный спавн ждёт; оно не улетает', () => {
    const core = makeCore();
    core.tick(16);
    const later: GameEvent[] = [];
    for (let i = 0; i < 400; i++) later.push(...core.tick(50));
    expect(has(later, 'BodySpawned')).toBe(false);
    expect(has(later, 'BodyExpired')).toBe(false);
  });

  it('при ≥ 1 карточке первого тела нет: спавн обычный', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 } }));
    const ev = tickUntil(core, (e) => has(e, 'BodySpawned'));
    expect(spawnedBody(ev).pinned).toBe(false);
    expect(has(ev, 'HintShown')).toBe(false);
  });

  it('лопание первого тела: пыль база + бонус карточки, tapHint гаснет, atlasHint показан', () => {
    const core = makeCore();
    const body = spawnedBody(core.tick(16));
    const ev = popBody(core, body.id);
    const popped = must(ofType(ev, 'BodyPopped')[0]);
    expect(popped.isNewCard).toBe(true);
    expect(popped.dust).toBe(config.dust.baseByKind.planet);
    expect(core.status().dust).toBe(config.dust.baseByKind.planet + config.dust.newCardBonus);
    expect(ofType(ev, 'HintDismissed').map((e) => e.hint)).toEqual(['tapHint']);
    expect(ofType(ev, 'HintShown').map((e) => e.hint)).toEqual(['atlasHint']);
    expect(ofType(ev, 'CardUnlocked')[0]?.atlas).toEqual({ n: 1, total: 73 });
    expect(has(ev, 'SaveRequested')).toBe(true);
    const opened = core.openAtlas();
    expect(opened).toContainEqual({ type: 'AtlasOpened', showGoalLine: true });
    expect(core.openAtlas()).toEqual([{ type: 'AtlasOpened', showGoalLine: false }]);
  });
});

describe('пул и текущий сектор', () => {
  it('текущий сектор на пул не влияет: сектор 1 при максимуме 3 даёт виды секторов 1–3', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2, 3], sector: 1 }), 5);
    const sectors = new Set<number>();
    for (let i = 0; i < 6000; i++) {
      for (const e of ofType(core.tick(50), 'BodySpawned')) sectors.add(speciesById(e.body.speciesId).sector);
      for (const f of core.frames()) core.tap(f.x, f.y);
    }
    expect([...sectors].sort()).toEqual([1, 2, 3]);
  });
});

describe('экономика в ядре', () => {
  it('заряд не умножается на тир и ×2, пыль — умножается', () => {
    const core = makeCore(saveJson({ species: speciesUpTo(5), sectors: [1, 2, 3, 4, 5], sector: 5 }), 3);
    core.grantRewarded({ kind: 'doubleDust' });
    let checkedRare = false;
    for (let i = 0; i < 20_000 && !checkedRare; i++) {
      core.tick(50);
      for (const f of core.frames()) {
        const charge = core.status().charge;
        const popped = ofType(core.tap(f.x, f.y), 'BodyPopped')[0];
        if (!popped) continue;
        const s = speciesById(popped.speciesId);
        expect(popped.charge).toBe(config.dust.baseByKind[s.kind]);
        expect(popped.dust).toBe(config.dust.baseByKind[s.kind] * config.dust.tierMultiplier[s.tier] * config.doubleDust.multiplier);
        if (charge + popped.charge < config.discovery.chargeThreshold) expect(core.status().charge).toBe(charge + popped.charge);
        if (s.tier !== 'common') checkedRare = true;
      }
      if (!core.status().doubleDust.active) core.grantRewarded({ kind: 'doubleDust' });
    }
    expect(checkedRare).toBe(true);
  });

  it('×2 не идёт, когда игровое время стоит; кончается через doubleDust.durationSec тиков', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 } }));
    core.grantRewarded({ kind: 'doubleDust' });
    const full = config.doubleDust.durationSec * 1000;
    // Атлас, темы, пауза: команды без tick время не двигают.
    core.openAtlas();
    core.closeAtlas();
    core.closeThemes();
    core.tick(0);
    expect(core.status().doubleDust.remainingMs).toBe(full);
    core.tick(1000);
    expect(core.status().doubleDust.remainingMs).toBe(full - 1000);
    const ended: GameEvent[] = [];
    for (let t = 1000; t < full; t += 1000) ended.push(...core.tick(1000));
    expect(ended).toContainEqual({ type: 'DoubleDustChanged', active: false, remainingMs: 0 });
    expect(core.grantRewarded({ kind: 'doubleDust' })).toContainEqual({ type: 'DoubleDustChanged', active: true, remainingMs: full });
  });

  it('бонус новой карточки не умножается на ×2', () => {
    const core = makeCore();
    const body = spawnedBody(core.tick(16));
    core.grantRewarded({ kind: 'doubleDust' });
    popBody(core, body.id);
    expect(core.status().dust).toBe(config.dust.baseByKind.planet * config.doubleDust.multiplier + config.dust.newCardBonus);
  });

});

describe('прыжок по полоске', () => {
  const nearlyFull = (extra: Record<string, unknown> = {}) =>
    saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 1, jumpProgress: target - 1, ...extra });

  it('полная полоска → JumpReady; «Лететь» → interstitial, гиперпрыжок, полоска 0, firstJump', () => {
    const core = makeCore(nearlyFull());
    const ev = popMany(core, 1);
    expect(ofType(ev, 'JumpReady')).toEqual([{ type: 'JumpReady', target: 2, mode: 'fly', need: expect.any(Number), needSector: 3, rareFindOffered: true }]);
    const go = core.startJump();
    expect(go[0]).toEqual({ type: 'InterstitialGate', placement: 'jump', call: true });
    expect(ofType(go, 'JumpStarted')[0]).toMatchObject({ from: 1, to: 2, via: 'bar' });
    expect(core.status().flags.firstJump).toBe(true);
    expect(core.tap(270, 480)).toEqual([]);
    const done = tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(ofType(done, 'JumpCompleted')).toEqual([{ type: 'JumpCompleted', sector: 2, via: 'bar' }]);
    expect(core.status().sector).toBe(2);
    expect(core.status().jumpProgress).toBe(0);
  });

  it('Ф25: все сектора куплены → режим soon: 60 лопаний оверлея не дают, подсказки и firstJump нет, прыжок отказывает', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2, 3, 4, 5], sector: 5, jumpProgress: target - 1 }), 5);
    const ev = popMany(core, 1);
    expect(has(ev, 'JumpReady')).toBe(false);
    expect(core.status()).toMatchObject({ jumpBarMode: 'soon', jumpBarFull: false, jumpBarFill: 0 });
    expect(core.status().flags.firstJump).toBe(false);
    expect(core.openJumpOverlay()).toEqual([{ type: 'CommandRejected', command: 'openJumpOverlay', reason: 'barNotFull' }]);
    expect(core.startJump()).toEqual([{ type: 'CommandRejected', command: 'startJump', reason: 'barNotFull' }]);
  });

  it('Ф25: jumpHint в режиме soon не выдаётся', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2, 3, 4, 5], sector: 5, jumpProgress: config.onboarding.hints.jumpBarAtBodies - 1 }), 5);
    const ev = popMany(core, 1);
    expect(ev.some((e) => e.type === 'HintShown' && e.hint === 'jumpHint')).toBe(false);
  });

  it('один открытый сектор (игрок на рубеже, пыли нет): 60 лопаний полоску не наполняют, оверлея и прыжка нет', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, jumpProgress: target - 1 }));
    const ev = popMany(core, 1);
    expect(has(ev, 'JumpReady')).toBe(false);
    expect(core.status()).toMatchObject({ jumpProgress: target, jumpBarFull: false, jumpBarMode: 'dust', jumpTarget: 2 });
    expect(core.openJumpOverlay()).toEqual([{ type: 'CommandRejected', command: 'openJumpOverlay', reason: 'barNotFull' }]);
  });

  it('«×» на оверлее: полоска остаётся полной, новые тела её не растят, тап по полоске снова открывает оверлей', () => {
    const core = makeCore(nearlyFull());
    popMany(core, 1);
    expect(core.dismissJumpOverlay()).toEqual([{ type: 'JumpOverlayClosed' }]);
    const more = popMany(core, 5);
    expect(has(more, 'JumpProgressChanged')).toBe(false);
    expect(has(more, 'JumpReady')).toBe(false);
    expect(core.status().jumpProgress).toBe(target);
    expect(has(core.openJumpOverlay(), 'JumpReady')).toBe(true);
  });

  it('гиперпрыжок длится jump.hyperjumpSec игрового времени', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], jumpProgress: target }));
    core.openJumpOverlay();
    core.startJump();
    expect(has(core.tick(config.jump.hyperjumpSec * 1000 - 1), 'JumpCompleted')).toBe(false);
    expect(has(core.tick(1), 'JumpCompleted')).toBe(true);
  });
});

describe('полоска ведёт вперёд (Ф12)', () => {
  const full = (extra: Record<string, unknown> = {}) => saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 2, jumpProgress: target, ...extra });
  const price3 = config.sectors[2]?.price ?? 0;

  it('хватает пыли → buy: «Купить и лететь» = покупка + interstitial jump + прыжок via bar, полоска 0, firstJump', () => {
    const core = makeCore(full({ dust: price3 + 7 }));
    const ready = must(ofType(core.openJumpOverlay(), 'JumpReady')[0]);
    expect(ready).toMatchObject({ target: 3, mode: 'buy', price: price3 });
    expect(ready.need).toBeUndefined();
    const go = core.startJump();
    expect(go.map((e) => e.type)).toEqual(['DustChanged', 'SectorBought', 'SaveRequested', 'InterstitialGate', 'JumpStarted']);
    expect(ofType(go, 'DustChanged')[0]).toMatchObject({ dust: 7, delta: -price3 });
    expect(ofType(go, 'SectorBought')).toEqual([{ type: 'SectorBought', sector: 3, price: price3 }]);
    expect(ofType(go, 'InterstitialGate')[0]).toEqual({ type: 'InterstitialGate', placement: 'jump', call: true });
    expect(ofType(go, 'JumpStarted')[0]).toMatchObject({ from: 2, to: 3, via: 'bar' });
    expect(core.status().flags.firstJump).toBe(true);
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(core.status()).toMatchObject({ sector: 3, jumpProgress: 0 });
    // купленный в оверлее сектор не мигает «Поехали!» и не гасит рекламу при закрытии атласа
    expect(core.sectorRows()[2]).toMatchObject({ state: 'here' });
    expect(ofType(core.closeAtlas(), 'InterstitialGate')[0]?.call).toBe(true);
  });

  it('на рубеже пыли мало → полоска не полная: оверлей и прыжок отказывают (barNotFull), пыль цела, счётчик цел', () => {
    const core = makeCore(full({ dust: 10 }));
    expect(core.status()).toMatchObject({ jumpBarFull: false, jumpBarMode: 'dust', jumpTarget: 3 });
    expect(core.openJumpOverlay()).toEqual([{ type: 'CommandRejected', command: 'openJumpOverlay', reason: 'barNotFull' }]);
    expect(core.startJump()).toEqual([{ type: 'CommandRejected', command: 'startJump', reason: 'barNotFull' }]);
    expect(core.status()).toMatchObject({ dust: 10, sector: 2, jumpProgress: target, hyperjumping: false });
  });

  it('ниже рубежа пыли мало → fly на рубеж и нехватка, полная по счётчику лопаний', () => {
    const core = makeCore(full({ dust: 10, sector: 1 }));
    expect(core.status()).toMatchObject({ jumpBarMode: 'pops', jumpBarFull: true, jumpTarget: 2 });
    const ready = must(ofType(core.openJumpOverlay(), 'JumpReady')[0]);
    expect(ready).toMatchObject({ target: 2, mode: 'fly', need: price3 - 10, needSector: 3 });
    const go = core.startJump();
    expect(has(go, 'SectorBought')).toBe(false);
    expect(ofType(go, 'JumpStarted')[0]).toMatchObject({ from: 1, to: 2, via: 'bar' });
    expect(core.status().dust).toBe(10);
  });

  it('из сектора 1 при двух открытых и нехватке пыли цель — рубеж 2, не откат', () => {
    const ready = must(ofType(makeCore(full({ sector: 1 })).openJumpOverlay(), 'JumpReady')[0]);
    expect(ready).toMatchObject({ target: 2, mode: 'fly' });
  });

  it('все сектора релиза куплены → режим soon, оверлей не открывается (Ф25)', () => {
    const core = makeCore(full({ sectors: [1, 2, 3, 4, 5], sector: 5, dust: 99_999 }));
    expect(core.status()).toMatchObject({ jumpBarMode: 'soon', jumpBarFull: false });
    expect(core.openJumpOverlay()).toEqual([{ type: 'CommandRejected', command: 'openJumpOverlay', reason: 'barNotFull' }]);
  });

  it('на рубеже пыль выросла от лопаний — полоска стала полной без самооткрытия оверлея, тап открывает его как buy', () => {
    const rich = makeCore(full({ dust: price3 }));
    expect(must(ofType(rich.openJumpOverlay(), 'JumpReady')[0]).mode).toBe('buy');
    const grow = makeCore(full({ dust: price3 - 1 }));
    expect(grow.status().jumpBarFull).toBe(false);
    const ev = popMany(grow, 1);
    expect(has(ev, 'JumpReady')).toBe(false);
    expect(grow.status().dust).toBeGreaterThanOrEqual(price3);
    expect(grow.status()).toMatchObject({ jumpBarFull: true, jumpBarFill: 1 });
    expect(must(ofType(grow.openJumpOverlay(), 'JumpReady')[0]).mode).toBe('buy');
  });

  it('между открытием и тапом пыли стало мало (сейв с меньшей пылью) → startJump отказывает: покупки и прыжка нет', () => {
    const poor = makeCore(full({ dust: price3 - 1 }));
    const go = poor.startJump();
    expect(go).toEqual([{ type: 'CommandRejected', command: 'startJump', reason: 'barNotFull' }]);
    expect(poor.status()).toMatchObject({ sector: 2, dust: price3 - 1, hyperjumping: false });
  });

  it('«Редкая находка» в режиме buy — по ★ купленного сектора и срабатывает после прыжка', () => {
    const core = makeCore(full({ dust: price3 }), 7);
    expect(must(ofType(core.openJumpOverlay(), 'JumpReady')[0]).rareFindOffered).toBe(true);
    expect(core.grantRewarded({ kind: 'rareFind' })).toEqual([{ type: 'RareFindArmed', sector: 3 }, { type: 'SaveRequested', reason: 'rareFind' }]);
    core.startJump();
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    const ev = tickUntil(core, (e) => has(e, 'BodySpawned'));
    const body = must(ofType(ev, 'BodySpawned')[0]).body;
    expect(speciesById(body.speciesId).tier).toBe('rare');
  });

  it('покупка в атласе не изменилась: «Купить» → «Поехали!» без рекламы и без сброса полоски', () => {
    const core = makeCore(full({ dust: price3, jumpProgress: 10 }));
    core.buySector(3);
    const go = core.flyToBoughtSector();
    expect(has(go, 'InterstitialGate')).toBe(false);
    expect(ofType(go, 'JumpStarted')[0]).toMatchObject({ to: 3, via: 'purchase' });
    expect(core.status().flags.firstJump).toBe(false);
  });
});

describe('режим полоски «пыль» (Ф16)', () => {
  const price3 = config.sectors[2]?.price ?? 0;
  const onEdge = (extra: Record<string, unknown> = {}) => saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 2, jumpProgress: 0, ...extra });

  it('status(): режим, заливка и цель считаются из пыли', () => {
    const st = makeCore(onEdge({ dust: 100 })).status();
    expect(st.jumpBarMode).toBe('dust');
    expect(st.jumpBarFill).toBeCloseTo(100 / price3);
    expect(st).toMatchObject({ jumpBarFull: false, jumpTarget: 3 });
  });

  it('лопание растит заливку вместе с пылью (заливка = пыль / цена), в том числе при ×2', () => {
    for (const double of [false, true]) {
      const core = makeCore(onEdge({ dust: 100 }), 5);
      if (double) core.grantRewarded({ kind: 'doubleDust' });
      const before = core.status().jumpBarFill;
      popMany(core, 1);
      const st = core.status();
      expect(st.dust).toBeGreaterThan(100);
      expect(st.jumpBarFill).toBeCloseTo(st.dust / price3);
      expect(st.jumpBarFill).toBeGreaterThan(before);
    }
  });

  it('трата пыли на тему уменьшает заливку и снимает «полную»', () => {
    const theme = must(
      makeCore(onEdge()).themeItems().filter((t) => !t.owned && t.price > 0).sort((a, b) => a.price - b.price)[0],
      'платная тема',
    );
    const core = makeCore(onEdge({ dust: price3 }));
    expect(core.status()).toMatchObject({ jumpBarFull: true, jumpBarFill: 1 });
    core.buyTheme(theme.id);
    const st = core.status();
    expect(st.dust).toBe(price3 - theme.price);
    expect(st.jumpBarFull).toBe(false);
    expect(st.jumpBarFill).toBeCloseTo((price3 - theme.price) / price3);
  });

  it('старый сейв (на рубеже, jumpProgress 60, пыли мало): режим «пыль», заливка по пыли, не полная; JumpProgressChanged не нужен', () => {
    const core = makeCore(onEdge({ jumpProgress: target, dust: 50 }));
    expect(core.status()).toMatchObject({ jumpProgress: target, jumpBarMode: 'dust', jumpBarFull: false });
    expect(core.status().jumpBarFill).toBeCloseTo(50 / price3);
    expect(core.openJumpOverlay()).toEqual([{ type: 'CommandRejected', command: 'openJumpOverlay', reason: 'barNotFull' }]);
  });

  it('купил в атласе и не полетел: полоска сразу «лопания», счётчик цел; полёт по полоске — к купленному без повторной покупки', () => {
    const core = makeCore(onEdge({ sector: 2, dust: price3, jumpProgress: target }));
    core.openAtlas();
    core.buySector(3);
    core.closeAtlas();
    expect(core.status()).toMatchObject({ sector: 2, jumpBarMode: 'pops', jumpBarFull: true, jumpProgress: target, jumpTarget: 3 });
    const go = core.startJump();
    expect(has(go, 'SectorBought')).toBe(false);
    expect(ofType(go, 'JumpStarted')[0]).toMatchObject({ from: 2, to: 3, via: 'bar' });
  });

  it('счётчик лопаний копится до 60 в режиме «пыль» и обнуляется прыжком по полоске', () => {
    const core = makeCore(onEdge({ dust: price3, jumpProgress: 10 }));
    popMany(core, 3);
    expect(core.status().jumpProgress).toBe(13);
    core.startJump();
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(core.status()).toMatchObject({ sector: 3, jumpProgress: 0 });
  });

  it('полная по пыли + 60 лопаний: оверлей сам не открывается (только тап)', () => {
    const core = makeCore(onEdge({ dust: price3, jumpProgress: target - 1 }));
    const ev = popMany(core, 1);
    expect(has(ev, 'JumpReady')).toBe(false);
    expect(core.status().jumpOverlayOpen).toBe(false);
  });
});

describe('«Редкая находка»', () => {
  it('награда в оверлее → первое тело в целевом секторе — неоткрытая ★ из его списка в пределах окна', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 1, jumpProgress: target }), 7);
    expect(ofType(core.openJumpOverlay(), 'JumpReady')[0]?.rareFindOffered).toBe(true);
    expect(core.grantRewarded({ kind: 'rareFind' })).toEqual([{ type: 'RareFindArmed', sector: 2 }, { type: 'SaveRequested', reason: 'rareFind' }]);
    expect(ofType(core.openJumpOverlay(), 'JumpReady')[0]?.rareFindOffered).toBe(false);
    core.startJump();
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    let elapsed = 0;
    const ev = tickUntil(core, (e) => {
      elapsed += 50;
      return has(e, 'BodySpawned');
    });
    const body = spawnedBody(ev);
    expect(body.speciesId).toBe('planet-ring');
    expect(body.forced).toBe('rareFind');
    expect(elapsed).toBeLessThanOrEqual(config.spawn.rareFindWindowSec * 1000);
  });

  it('без открытого оверлея и для сектора без кандидатов — отказ', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1], sector: 1, jumpProgress: target }));
    expect(has(core.grantRewarded({ kind: 'rareFind' }), 'CommandRejected')).toBe(true);
    core.openJumpOverlay();
    expect(has(core.grantRewarded({ kind: 'rareFind' }), 'CommandRejected')).toBe(true);
  });
});

describe('покупка сектора', () => {
  it('не по порядку — отклоняется, пыль не тратится', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: 99_999 }));
    const ev = core.buySector(3);
    expect(ev).toEqual([{ type: 'CommandRejected', command: 'buySector', reason: 'notNext' }]);
    expect(core.status().dust).toBe(99_999);
    expect(core.snapshot().sectors).toEqual([1]);
  });

  it('закрытие атласа после покупки не прыгает и не зовёт interstitial; сектор остаётся «свежим»', () => {
    const price = config.sectors[1]?.price ?? 0;
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price, jumpProgress: 30, flags: { firstJump: true } }));
    core.openAtlas();
    expect(core.buySector(2)).toContainEqual({ type: 'SectorBought', sector: 2, price });
    expect(core.status().dust).toBe(0);
    expect(core.sectorRows().find((r) => r.id === 2)).toMatchObject({ state: 'open', fresh: true });
    const closed = core.closeAtlas();
    expect(closed[0]).toEqual({ type: 'InterstitialGate', placement: 'atlasClose', call: false });
    expect(has(closed, 'JumpStarted')).toBe(false);
    expect(core.status().hyperjumping).toBe(false);
    expect(core.status().sector).toBe(1);
    expect(core.sectorRows().find((r) => r.id === 2)?.fresh).toBe(true);
    // следующее закрытие атласа без покупки — снова с рекламой
    expect(ofType(core.closeAtlas(), 'InterstitialGate')[0]?.call).toBe(true);
  });

  it('flyToBoughtSector: JumpStarted purchase без interstitial, полоска и firstJump не трогаются', () => {
    const price = config.sectors[1]?.price ?? 0;
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price, jumpProgress: 30 }));
    core.buySector(2);
    core.closeAtlas();
    const go = core.flyToBoughtSector();
    expect(ofType(go, 'JumpStarted')[0]).toMatchObject({ from: 1, to: 2, via: 'purchase' });
    expect(has(go, 'InterstitialGate')).toBe(false);
    expect(has(go, 'JumpReady')).toBe(false);
    const done = tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(has(done, 'JumpProgressChanged')).toBe(false);
    expect(core.status().jumpProgress).toBe(30);
    expect(core.status().sector).toBe(2);
    expect(core.status().flags.firstJump).toBe(false);
    expect(core.sectorRows().find((r) => r.id === 2)).toMatchObject({ state: 'here', fresh: false });
  });

  it('flyToBoughtSector отклоняется без свежего сектора и во время гиперпрыжка', () => {
    const price = config.sectors[1]?.price ?? 0;
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price }));
    expect(core.flyToBoughtSector()).toEqual([{ type: 'CommandRejected', command: 'flyToBoughtSector', reason: 'noFreshSector' }]);
    core.buySector(2);
    core.flyToBoughtSector();
    expect(core.flyToBoughtSector()).toEqual([{ type: 'CommandRejected', command: 'flyToBoughtSector', reason: 'hyperjump' }]);
  });

  describe('travelToSector: «Лететь» в открытый сектор', () => {
    const twoSectors = (extra: Record<string, unknown> = {}) => makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 2, jumpProgress: 30, flags: { firstJump: true }, ...extra }));

    it('после первого прыжка: interstitial travel, JumpStarted travel, полоска и пул не меняются, firstJump не ставится', () => {
      const core = twoSectors();
      const poolBefore = core.status().maxSector;
      const ev = core.travelToSector(1);
      expect(ev[0]).toEqual({ type: 'InterstitialGate', placement: 'travel', call: true });
      expect(ofType(ev, 'JumpStarted')[0]).toMatchObject({ from: 2, to: 1, via: 'travel' });
      expect(has(ev, 'JumpReady')).toBe(false);
      const done = tickUntil(core, (e) => has(e, 'JumpCompleted'));
      expect(ofType(done, 'JumpCompleted')[0]).toMatchObject({ sector: 1, via: 'travel' });
      expect(has(done, 'JumpProgressChanged')).toBe(false);
      expect(core.status()).toMatchObject({ sector: 1, jumpProgress: 30, maxSector: poolBefore });
      expect(core.sectorRows().map((r) => r.state).slice(0, 2)).toEqual(['here', 'open']);
    });

    it('до первого прыжка по полоске реклама не зовётся (requireFirstJump), а прыжок идёт; firstJump не ставится', () => {
      const core = twoSectors({ flags: {} });
      const ev = core.travelToSector(1);
      expect(ev[0]).toEqual({ type: 'InterstitialGate', placement: 'travel', call: false });
      expect(has(ev, 'JumpStarted')).toBe(true);
      expect(core.status().flags.firstJump).toBe(false);
    });

    it('закрытое, текущее и во время гиперпрыжка — отклоняется; «куплено на этом открытии» после перелёта не действует', () => {
      const core = twoSectors();
      expect(core.travelToSector(3)).toEqual([{ type: 'CommandRejected', command: 'travelToSector', reason: 'notOpen' }]);
      expect(core.travelToSector(2)).toEqual([{ type: 'CommandRejected', command: 'travelToSector', reason: 'sameSector' }]);
      core.travelToSector(1);
      expect(core.travelToSector(2)).toEqual([{ type: 'CommandRejected', command: 'travelToSector', reason: 'hyperjump' }]);
      tickUntil(core, (e) => has(e, 'JumpCompleted'));
      expect(ofType(core.closeAtlas(), 'InterstitialGate')[0]?.call).toBe(true);
    });

    it('строка открытого, не текущего сектора — «Лететь» (fly), у купленного и не посещённого — «Поехали!»', () => {
      const price = config.sectors[2]?.price ?? 0;
      const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 1, dust: price }));
      core.buySector(3);
      const rows = core.sectorRows();
      expect(rows.find((r) => r.id === 2)).toMatchObject({ state: 'open', fresh: false });
      expect(rows.find((r) => r.id === 3)).toMatchObject({ state: 'open', fresh: true });
    });
  });

  it('«свежий» сектор гаснет при прилёте любым способом (прыжок по полоске)', () => {
    const price = config.sectors[1]?.price ?? 0;
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price, jumpProgress: target - 1 }));
    core.buySector(2);
    popMany(core, 1);
    core.startJump();
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(core.status().sector).toBe(2);
    expect(core.sectorRows().find((r) => r.id === 2)?.fresh).toBe(false);
    expect(core.flyToBoughtSector()[0]).toMatchObject({ type: 'CommandRejected' });
  });

  it('признак «свежий» не пишется в сейв и пропадает после load', () => {
    const price = config.sectors[1]?.price ?? 0;
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price }));
    core.buySector(2);
    expect(core.serialize()).not.toContain('fresh');
    const after = makeCore(core.serialize(), 2);
    expect(after.sectorRows().find((r) => r.id === 2)).toMatchObject({ state: 'open', fresh: false });
  });

  it('firstJump: покупочный прыжок флаг не ставит и рекламу при закрытии атласа не открывает', () => {
    const price = config.sectors[1]?.price ?? 0;
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price }));
    core.buySector(2);
    core.closeAtlas();
    expect(ofType(core.flyToBoughtSector(), 'JumpStarted')[0]?.via).toBe('purchase');
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(core.status().flags.firstJump).toBe(false);
    expect(ofType(core.closeAtlas(), 'InterstitialGate')[0]?.call).toBe(false);
    expect(ofType(core.closeThemes(), 'InterstitialGate')[0]?.call).toBe(false);
  });

  it('firstJump: ставится на JumpStarted { via: bar }', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 1, jumpProgress: target - 1 }));
    popMany(core, 1);
    expect(core.status().flags.firstJump).toBe(false);
    const go = core.startJump();
    expect(ofType(go, 'JumpStarted')[0]?.via).toBe('bar');
    expect(core.status().flags.firstJump).toBe(true);
  });

  it('release.sectors = 3: сектор 4 купить нельзя, строки секторов — только 3', () => {
    const short = withConfig((c) => ({ ...c, release: { ...c.release, sectors: 3 } }));
    const core = makeCore(saveJson({ species: speciesUpTo(3), sectors: [1, 2, 3], dust: 99_999 }), 1, short);
    expect(core.buySector(4)).toEqual([{ type: 'CommandRejected', command: 'buySector', reason: 'notReleased' }]);
    expect(core.sectorRows().map((r) => r.id)).toEqual([1, 2, 3]);
    expect(core.status().atlas).toEqual({ n: 32, total: 32 });
  });
});

describe('interstitial через ядро', () => {
  const gate = (ev: readonly GameEvent[]) => ofType(ev, 'InterstitialGate')[0]?.call;

  it('закрытие атласа и «Тем» молчит до первого гиперпрыжка и зовёт после', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 } }));
    expect(gate(core.closeAtlas())).toBe(false);
    expect(gate(core.closeThemes())).toBe(false);
    const after = makeCore(saveJson({ species: { 'comet-ice': 1 }, flags: { firstJump: true } }));
    expect(gate(after.closeAtlas())).toBe(true);
    expect(gate(after.closeThemes())).toBe(true);
  });

  it('закрытие атласа сразу после покупки — без рекламы даже после firstJump', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: 99_999, flags: { firstJump: true } }));
    core.buySector(2);
    expect(gate(core.closeAtlas())).toBe(false);
  });
});

describe('цели и обучение', () => {
  it('jumpHint на jumpBarAtBodies-м лопнутом теле, один раз', () => {
    const core = makeCore();
    const ev = popMany(core, config.onboarding.hints.jumpBarAtBodies + 3);
    const shown = ofType(ev, 'HintShown').filter((e) => e.hint === 'jumpHint');
    expect(shown.length).toBe(1);
    expect(core.status().flags.jumpHint).toBe(true);
    const progressAtHint = ev.findIndex((e) => e.type === 'HintShown' && e.hint === 'jumpHint');
    const lastProgress = ofType(ev.slice(0, progressAtHint), 'JumpProgressChanged').at(-1);
    expect(lastProgress?.progress).toBe(config.onboarding.hints.jumpBarAtBodies);
  });

  it('jumpHint не показывается после первого прыжка', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, flags: { firstJump: true } }));
    expect(ofType(popMany(core, 10), 'HintShown').filter((e) => e.hint === 'jumpHint')).toEqual([]);
  });

  it('AtlasComplete один раз, флаг atlasDone; потом не повторяется', () => {
    const all = speciesUpTo(5);
    delete all['comet-ice'];
    const core = makeCore(saveJson({ species: all, sectors: [1, 2, 3, 4, 5], sector: 5 }), 2);
    const ev: GameEvent[] = [];
    for (let i = 0; i < 40_000 && !has(ev, 'AtlasComplete'); i++) {
      ev.push(...core.tick(50));
      for (const f of core.frames()) ev.push(...core.tap(f.x, f.y));
    }
    expect(ofType(ev, 'AtlasComplete').length).toBe(1);
    expect(core.status().flags.atlasDone).toBe(true);
    expect(has(ev, 'SectorCompleted')).toBe(true);
    const again = makeCore(core.serialize(), 3);
    expect(has(popMany(again, 30), 'AtlasComplete')).toBe(false);
  });

  it('«N/K» сектора и «N/M» атласа в статусе; точка на «Атласе» при новой карточке до просмотра', () => {
    const core = makeCore();
    const body = spawnedBody(core.tick(16));
    popBody(core, body.id);
    const s = core.status();
    expect(s.sectorGoal).toEqual({ n: 1, total: 8 });
    expect(s.atlas).toEqual({ n: 1, total: 73 });
    expect(s.atlasDot).toBe(true);
    expect(core.markCardSeen('planet-rock')).toEqual([{ type: 'CardSeen', speciesId: 'planet-rock' }]);
    expect(core.status().atlasDot).toBe(false);
  });

  it('unseenIds отдаёт карточки с бейджем NEW и убирает просмотренные', () => {
    const core = makeCore();
    popBody(core, spawnedBody(core.tick(16)).id);
    expect(core.unseenIds()).toEqual(['planet-rock']);
    core.markCardSeen('planet-rock');
    expect(core.unseenIds()).toEqual([]);
  });
});

describe('темы и музыка', () => {
  it('покупка темы тратит пыль и применяет; закрытую применить нельзя; rewarded открывает', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: 1000 }));
    expect(has(core.applyTheme('aurora'), 'CommandRejected')).toBe(true);
    const ev = core.buyTheme('aurora');
    expect(ev).toContainEqual({ type: 'ThemeUnlocked', id: 'aurora', via: 'dust' });
    expect(core.status().dust).toBe(1000 - 300);
    expect(core.status().theme).toBe('aurora');
    expect(has(core.buyTheme('red-alert'), 'CommandRejected')).toBe(true);
    expect(core.grantRewarded({ kind: 'theme', id: 'red-alert' })).toContainEqual({ type: 'ThemeChanged', id: 'red-alert' });
    expect(core.applyTheme('quiet-night')).toContainEqual({ type: 'ThemeChanged', id: 'quiet-night' });
  });

  it('треки: первый бесплатен и открыт, цена — music.priceLadder, rewarded только до adUnlockMaxPrice', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: 600 }));
    const items = core.trackItems();
    expect(items[0]).toMatchObject({ price: 0, owned: true, current: true });
    expect(items.map((t) => t.price)).toEqual(items.map((_, i) => (i === 0 ? 0 : config.music.priceLadder[i])));
    const second = must(items[1]);
    expect(core.buyTrack(second.id)).toContainEqual({ type: 'TrackChanged', id: second.id });
    expect(core.status().dust).toBe(600 - second.price);
    const expensive = must(items.find((t) => t.price > config.music.adUnlockMaxPrice));
    expect(core.grantRewarded({ kind: 'track', id: expensive.id })).toEqual([
      { type: 'CommandRejected', command: 'grantRewarded:track', reason: 'adNotAllowed' },
    ]);
    const cheap = must(items.find((t) => !t.owned && t.adUnlock && t.id !== second.id));
    expect(core.grantRewarded({ kind: 'track', id: cheap.id })).toContainEqual({ type: 'TrackUnlocked', id: cheap.id, via: 'rewarded' });
    expect(core.selectTrack(items[0]?.id ?? '')).toContainEqual({ type: 'TrackChanged', id: items[0]?.id });
  });
});

describe('детерминизм', () => {
  it('один сид и одни команды — одни события', () => {
    const run = (): GameEvent[] => {
      const core = makeCore(null, 42);
      return popMany(core, 80);
    };
    expect(run()).toEqual(run());
  });
});
