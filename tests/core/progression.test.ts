import { describe, expect, it } from 'vitest';
import { shouldCallInterstitial } from '../../src/core/ads/interstitial-gate';
import { atlasGoal, sectorGoal } from '../../src/core/goals/goals';
import { shouldShowAtlasHint, shouldShowJumpHint, shouldShowTapHint } from '../../src/core/onboarding/hints';
import { addJumpProgress } from '../../src/core/progression/jump-bar';
import { rareFindCandidates } from '../../src/core/progression/rare-find';
import { checkBuySector, jumpPlan, jumpTarget, nextSectorToBuy } from '../../src/core/progression/sectors';
import { catalog, config } from './helpers';

const target = config.jump.progressTarget;

describe('полоска «до прыжка»', () => {
  it('растёт до jump.progressTarget и дальше не растёт', () => {
    expect(addJumpProgress(target - 1, target)).toEqual({ progress: target, becameFull: true });
    expect(addJumpProgress(target, target)).toEqual({ progress: target, becameFull: false });
  });
});

describe('сектора', () => {
  it('покупка строго по порядку: не по порядку — notNext', () => {
    expect(checkBuySector(3, [1], 99_999, config.sectors, 5)).toBe('notNext');
    expect(checkBuySector(2, [1], 99_999, config.sectors, 5)).toBe('ok');
    expect(checkBuySector(2, [1, 2], 99_999, config.sectors, 5)).toBe('owned');
    expect(checkBuySector(2, [1], 0, config.sectors, 5)).toBe('noDust');
    expect(checkBuySector(4, [1, 2, 3], 99_999, config.sectors, 3)).toBe('notReleased');
    expect(nextSectorToBuy([1, 2, 3], 3)).toBeNull();
  });

  it('цель прыжка — следующий открытый по кругу; один сектор — он же', () => {
    expect(jumpTarget([1], 1)).toBe(1);
    expect(jumpTarget([1, 2, 3], 1)).toBe(2);
    expect(jumpTarget([1, 2, 3], 3)).toBe(1);
  });

  it('план прыжка: (а) хватает пыли → buy; (б) мало → рубеж и нехватка; (в) куплено всё → круг', () => {
    const plan = (owned: number[], cur: number, dust: number, released = 5) => jumpPlan(owned, cur, dust, config.sectors, released);
    expect(plan([1, 2], 2, 500)).toEqual({ mode: 'buy', target: 3, price: 500 });
    expect(plan([1, 2], 1, 9999)).toEqual({ mode: 'buy', target: 3, price: 500 });
    expect(plan([1, 2], 2, 10)).toEqual({ mode: 'fly', target: 2, need: 490, needSector: 3 });
    expect(plan([1, 2], 1, 499)).toEqual({ mode: 'fly', target: 2, need: 1, needSector: 3 });
    expect(plan([1], 1, 0)).toEqual({ mode: 'fly', target: 1, need: 120, needSector: 2 });
    expect(plan([1, 2, 3], 3, 0, 3)).toEqual({ mode: 'fly', target: 1 });
    expect(plan([1, 2, 3, 4, 5], 5, 0)).toEqual({ mode: 'fly', target: 1 });
    expect(plan([1, 2, 3, 4, 5], 2, 0)).toEqual({ mode: 'fly', target: 3 });
  });
});

describe('«Редкая находка»', () => {
  it('★ из собственного списка сектора, ещё не открытые; для сектора 1 и ★★ недоступна', () => {
    expect(rareFindCandidates(catalog, 1, () => false)).toEqual([]);
    const s5 = rareFindCandidates(catalog, 5, () => false);
    expect(s5.length).toBeGreaterThan(0);
    expect(s5.every((s) => s.tier === 'rare' && s.sector === 5)).toBe(true);
    expect(rareFindCandidates(catalog, 2, (id) => id === 'planet-ring')).toEqual([]);
  });
});

describe('цели', () => {
  it('«N/K» по собственному списку, «N/M» по выпущенным секторам', () => {
    const opened = new Set(['comet-ice', 'planet-ring']);
    expect(sectorGoal(catalog, 1, (id) => opened.has(id))).toEqual({ n: 1, total: 8 });
    expect(sectorGoal(catalog, 2, (id) => opened.has(id))).toEqual({ n: 1, total: 9 });
    expect(atlasGoal(catalog, (id) => opened.has(id))).toEqual({ n: 2, total: 50 });
  });
});

describe('подсказки', () => {
  const none = { tapHint: false, atlasHint: false, jumpHint: false };
  const hints = config.onboarding.hints;

  it('tapHint только при 0 карточек и один раз', () => {
    expect(shouldShowTapHint(0, none)).toBe(true);
    expect(shouldShowTapHint(1, none)).toBe(false);
    expect(shouldShowTapHint(0, { ...none, tapHint: true })).toBe(false);
  });

  it('atlasHint после первой карточки', () => {
    expect(shouldShowAtlasHint(1, none)).toBe(true);
    expect(shouldShowAtlasHint(1, { ...none, atlasHint: true })).toBe(false);
  });

  it('jumpHint на jumpBarAtBodies-м теле, пока не было оверлея прыжка', () => {
    expect(shouldShowJumpHint(hints.jumpBarAtBodies, none, false, hints)).toBe(true);
    expect(shouldShowJumpHint(hints.jumpBarAtBodies - 1, none, false, hints)).toBe(false);
    expect(shouldShowJumpHint(hints.jumpBarAtBodies, none, true, hints)).toBe(false);
  });
});

describe('shouldCallInterstitial', () => {
  const ads = config.ads;
  const before = { firstJump: false, sectorJustBought: false };
  const after = { firstJump: true, sectorJustBought: false };

  it('atlasClose и themesClose — ложь до firstJump, истина после', () => {
    expect(shouldCallInterstitial('atlasClose', before, ads)).toBe(false);
    expect(shouldCallInterstitial('themesClose', before, ads)).toBe(false);
    expect(shouldCallInterstitial('atlasClose', after, ads)).toBe(true);
    expect(shouldCallInterstitial('themesClose', after, ads)).toBe(true);
  });

  it('atlasClose сразу после покупки сектора — ложь', () => {
    expect(shouldCallInterstitial('atlasClose', { firstJump: true, sectorJustBought: true }, ads)).toBe(false);
  });

  it('jump — всегда; место вне interstitialPlacements — никогда', () => {
    expect(shouldCallInterstitial('jump', before, ads)).toBe(true);
    expect(shouldCallInterstitial('jump', after, { ...ads, interstitialPlacements: ['atlasClose'] })).toBe(false);
  });
});
