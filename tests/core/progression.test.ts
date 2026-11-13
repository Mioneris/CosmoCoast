import { describe, expect, it } from 'vitest';
import { shouldCallInterstitial } from '../../src/core/ads/interstitial-gate';
import { atlasGoal, sectorGoal } from '../../src/core/goals/goals';
import { shouldShowAtlasHint, shouldShowJumpHint, shouldShowTapHint } from '../../src/core/onboarding/hints';
import { addJumpProgress, jumpBarState, type JumpBarInput } from '../../src/core/progression/jump-bar';
import { rareFindCandidates } from '../../src/core/progression/rare-find';
import { checkBuySector, jumpTarget, nextSectorToBuy } from '../../src/core/progression/sectors';
import { catalog, config } from './helpers';

const target = config.jump.progressTarget;

describe('полоска «до прыжка»', () => {
  it('растёт до jump.progressTarget и дальше не растёт', () => {
    expect(addJumpProgress(target - 1, target)).toEqual({ progress: target, becameFull: true });
    expect(addJumpProgress(target, target)).toEqual({ progress: target, becameFull: false });
  });
});

describe('режим полоски (Ф16)', () => {
  const state = (owned: number[], current: number, dust: number, jumpProgress = 0, released = 5) =>
    jumpBarState({ owned, current, dust, jumpProgress, progressTarget: target, sectors: config.sectors, releasedSectors: released } satisfies JumpBarInput);
  const price2 = config.sectors[1]?.price ?? 0;
  const price3 = config.sectors[2]?.price ?? 0;

  it('на рубеже: «пыль», заливка = пыль / цена следующего, счётчик лопаний не влияет', () => {
    expect(state([1], 1, 0, 60)).toMatchObject({ mode: 'dust', fill: 0, full: false, target: 2, action: 'buyGo', price: price2 });
    expect(state([1, 2], 2, 100, 60)).toMatchObject({ mode: 'dust', full: false, target: 3 });
    expect(state([1, 2], 2, 100, 60).fill).toBeCloseTo(100 / price3);
    expect(state([1, 2], 2, 100, 0).fill).toBeCloseTo(100 / price3);
  });

  it('на рубеже хватает пыли: полная, цель — следующий, «Купить и лететь»; пыли с запасом — заливка не больше 1', () => {
    expect(state([1, 2], 2, price3, 0)).toMatchObject({ mode: 'dust', fill: 1, full: true, target: 3, action: 'buyGo' });
    expect(state([1, 2], 2, price3 * 10, 0)).toMatchObject({ fill: 1, full: true });
    expect(state([1, 2], 2, price3 - 1, 60).full).toBe(false);
  });

  it('трата пыли уменьшает заливку (и снимает «полную»)', () => {
    const before = state([1, 2], 2, price3, 0);
    const after = state([1, 2], 2, price3 - 100, 0);
    expect(after.fill).toBeLessThan(before.fill);
    expect(after.full).toBe(false);
  });

  it('ниже рубежа: «лопания», заливка = счётчик / 60, цель — рубеж (пыль есть — покупка следующего)', () => {
    expect(state([1, 2], 1, 10, 30)).toMatchObject({ mode: 'pops', fill: 0.5, full: false, target: 2, action: 'fly', need: price3 - 10, needSector: 3 });
    expect(state([1, 2], 1, 10, 60)).toMatchObject({ mode: 'pops', fill: 1, full: true, target: 2, action: 'fly' });
    expect(state([1, 2, 3], 1, 0, 60)).toMatchObject({ mode: 'pops', full: true, target: 3, action: 'fly' });
    expect(state([1, 2], 1, price3, 60)).toMatchObject({ mode: 'pops', full: true, target: 3, action: 'buyGo', price: price3 });
  });

  it('купил в атласе и не полетел: текущий ниже нового рубежа → «лопания», счётчик сохранился, цель — купленный', () => {
    expect(state([1, 2], 1, 0, 60)).toMatchObject({ mode: 'pops', full: true, target: 2 });
    expect(state([1, 2], 1, 0, 20).full).toBe(false);
  });

  it('все сектора релиза куплены: «лопания» по кругу; один выпущенный сектор — прыжка нет', () => {
    expect(state([1, 2, 3, 4, 5], 5, 0, 60)).toMatchObject({ mode: 'pops', full: true, target: 1, action: 'fly' });
    expect(state([1, 2, 3, 4, 5], 2, 0, 60)).toMatchObject({ target: 3, full: true });
    expect(state([1, 2, 3, 4, 5], 5, 0, 30)).toMatchObject({ fill: 0.5, full: false });
    expect(state([1], 1, 0, 60, 1)).toMatchObject({ mode: 'pops', full: false, target: 1 });
  });

  it('прыжка в тот же сектор нет ни в одном состоянии', () => {
    for (const released of [1, 2, 3, 5]) {
      for (const owned of [[1], [1, 2], [1, 2, 3], [1, 2, 3, 4, 5]].filter((o) => (o[o.length - 1] ?? 1) <= released || released === 1)) {
        for (const current of owned) {
          for (const dust of [0, 100, price3, 99_999]) {
            const st = state(owned, current, dust, 60, released);
            if (st.full) expect(st.target).not.toBe(current);
          }
        }
      }
    }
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
    expect(sectorGoal(catalog, 2, (id) => opened.has(id))).toEqual({ n: 1, total: 10 });
    expect(atlasGoal(catalog, (id) => opened.has(id))).toEqual({ n: 2, total: 73 });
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
