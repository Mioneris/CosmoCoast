// События ядра → HUD: что перерисовать и какие разовые эффекты показать.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { hudCommand, hudReaction, hudView } from '../../src/game/model/hud-model';
import { makeCore, popBody, saveJson } from '../core/helpers';

const view = (core: ReturnType<typeof makeCore>) => hudView(core.status(), config.discovery.chargeThreshold);

describe('hudView', () => {
  it('новый игрок: атлас скрыт, чип 0/8 сектора 1, полоска и заряд пусты', () => {
    const v = view(makeCore());
    expect(v.atlas.visible).toBe(false);
    expect(v.chip).toEqual({ sector: 1, n: 0, k: 8, complete: false });
    expect(v.jumpRatio).toBe(0);
    expect(v.charge).toEqual({ ratio: 0, full: false });
  });

  it('после первой карточки атлас «1/73», чип «1/8»', () => {
    const core = makeCore();
    const body = core.tick(16).find((e) => e.type === 'BodySpawned');
    if (body?.type !== 'BodySpawned') throw new Error('нет тела');
    popBody(core, body.body.id);
    const v = view(core);
    expect(v.atlas).toMatchObject({ visible: true, n: 1, m: 73 });
    expect(v.chip).toMatchObject({ n: 1, k: 8 });
  });

  it('сектор собран → галочка; полная полоска', () => {
    const all = Object.fromEntries(['comet-ice', 'comet-fire', 'star-yellow', 'star-orange', 'planet-rock', 'planet-ice', 'ast-rock', 'meteor'].map((id) => [id, 1]));
    const v = view(makeCore(saveJson({ species: all, sectors: [1, 2], sector: 1, jumpProgress: config.jump.progressTarget, charge: config.discovery.chargeThreshold })));
    expect(v.chip.complete).toBe(true);
    expect(v.jumpRatio).toBe(1);
    expect(v.jumpFull).toBe(true);
    expect(v.charge.full).toBe(true);
  });
});

describe('hudReaction', () => {
  it('RareFindNear → тост rareNear (по одному на событие)', () => {
    const ev = [{ type: 'RareFindNear', sector: 2, bodyId: 5 }] as const;
    expect(hudReaction(ev).effects).toEqual([{ kind: 'toast', toast: { type: 'rareNear' } }]);
  });

  it('первое лопание: тост «Открытие», палец гаснет, пульс «Атласа», HUD перечитывается', () => {
    const core = makeCore();
    const spawn = core.tick(16);
    expect(hudReaction(spawn).effects).toContainEqual({ kind: 'tapHint', show: true });
    const body = spawn.find((e) => e.type === 'BodySpawned');
    if (body?.type !== 'BodySpawned') throw new Error('нет тела');
    const r = hudReaction(popBody(core, body.body.id));
    expect(r.refresh).toBe(true);
    expect(r.effects).toContainEqual({ kind: 'toast', toast: { type: 'newCard', speciesId: 'planet-rock' } });
    expect(r.effects).toContainEqual({ kind: 'tapHint', show: false });
    expect(r.effects).toContainEqual({ kind: 'pulse', targets: ['atlas'] });
  });

  it('AtlasOpened гасит пульс «Атласа»', () => {
    expect(hudReaction([{ type: 'AtlasOpened', showGoalLine: true }]).effects).toEqual([{ kind: 'pulseStop', targets: ['atlas'] }]);
  });

  it('jumpHint → пульс полоски и чипа', () => {
    const r = hudReaction([{ type: 'HintShown', hint: 'jumpHint' }]);
    expect(r.effects).toEqual([{ kind: 'pulse', targets: ['jumpBar', 'sectorChip'] }]);
  });

  it('AtlasComplete → тост; JumpReady → открыть оверлей; BodySpawned HUD не трогает', () => {
    expect(hudReaction([{ type: 'AtlasComplete' }]).effects).toEqual([{ kind: 'toast', toast: { type: 'atlasComplete' } }]);
    expect(hudReaction([{ type: 'JumpReady', target: 2, mode: 'fly', rareFindOffered: true }]).effects).toEqual([
      { kind: 'pulseStop', targets: ['jumpBar'] },
      { kind: 'openJumpOverlay', info: { target: 2, mode: 'fly', rareFindOffered: true } },
    ]);
    expect(hudReaction([{ type: 'BodyExpired', id: 1 }])).toEqual({ refresh: false, effects: [] });
  });
});

describe('hudReaction: прыжок', () => {
  it('«×» оверлея → пульса scale нет (полная полоска мигает сама, вариант F); старт прыжка гасит пульс', () => {
    expect(hudReaction([{ type: 'JumpOverlayClosed' }]).effects).toEqual([]);
    expect(hudReaction([{ type: 'JumpOverlayClosed' }]).refresh).toBe(true);
    const start = hudReaction([{ type: 'JumpStarted', from: 1, to: 2, via: 'bar', clearedIds: [] }]);
    expect(start.effects).toEqual([{ kind: 'pulseStop', targets: ['jumpBar'] }]);
    expect(start.refresh).toBe(true);
  });

  it('DoubleDustChanged перечитывает HUD («×2» ↔ «Реклама ×2»)', () => {
    expect(hudReaction([{ type: 'DoubleDustChanged', active: true, remainingMs: 1000 }]).refresh).toBe(true);
  });
});

describe('hudCommand: кнопки HUD → команды', () => {
  const rewardedView = (core: ReturnType<typeof makeCore>, available: boolean) =>
    hudView(core.status(), config.discovery.chargeThreshold, available);

  it('пауза и звук — настоящие, атлас — только видимый, полоска — только полная', () => {
    const fresh = view(makeCore());
    expect(hudCommand('pause', fresh)).toEqual({ kind: 'pause' });
    expect(hudCommand('sound', fresh)).toEqual({ kind: 'toggleSound' });
    expect(hudCommand('atlas', fresh)).toBeNull();
    expect(hudCommand('jumpBar', fresh)).toBeNull();
    expect(hudCommand('themes', fresh)).toEqual({ kind: 'openThemes' });
    const full = view(makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 1, jumpProgress: config.jump.progressTarget })));
    expect(hudCommand('atlas', full)).toEqual({ kind: 'openAtlas' });
    expect(hudCommand('jumpBar', full)).toEqual({ kind: 'openJumpOverlay' });
  });

  it('все сектора куплены: плашка «скоро», тап по ней — только тост-команда (Ф25)', () => {
    const soon = view(makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2, 3, 4, 5], sector: 5, jumpProgress: config.jump.progressTarget }), 5));
    expect(soon.jumpSoon).toBe(true);
    expect(soon.jumpFull).toBe(false);
    expect(hudCommand('jumpBar', soon)).toEqual({ kind: 'soonToast' });
  });

  it('сверхновая: команда только при полном заряде и доступном rewarded; без рекламы кнопка скрыта', () => {
    const charged = makeCore(saveJson({ species: { 'comet-ice': 1 }, charge: config.discovery.chargeThreshold }));
    expect(hudCommand('discovery', rewardedView(charged, true))).toEqual({ kind: 'rewarded', reward: { kind: 'discovery' } });
    expect(hudCommand('discovery', rewardedView(charged, false))).toBeNull();
    expect(rewardedView(charged, false).rewarded.discoveryVisible).toBe(false);
    expect(hudCommand('discovery', rewardedView(makeCore(), true))).toBeNull();
  });

  it('«×2»: команда, пока эффект не активен и rewarded доступен', () => {
    const core = makeCore();
    expect(hudCommand('double', rewardedView(core, true))).toEqual({ kind: 'rewarded', reward: { kind: 'doubleDust' } });
    expect(hudCommand('double', rewardedView(core, false))).toBeNull();
    core.grantRewarded({ kind: 'doubleDust' });
    expect(hudCommand('double', rewardedView(core, true))).toBeNull();
    expect(rewardedView(core, true).rewarded).toMatchObject({ doubleOffer: false, doubleActive: true });
  });
});
