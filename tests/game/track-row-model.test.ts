// Ф15: геометрия строки трека — ширина текста от правых элементов, перенос названия, «…» у метки, «Играет» в слоте кнопки.
import { describe, expect, it } from 'vitest';
import en from '../../locales/en.json';
import ru from '../../locales/ru.json';
import music from '../../music.json';
import { THEMES_LAYOUT } from '../../src/game/layout';
import { eqBarCenter, ellipsize, fitLines, marqueeOffset, trackButtonX, trackRowGeometry, trackTextX, type TrackRowFlags } from '../../src/game/model/track-row-model';

const R = THEMES_LAYOUT.track;
// ширина линейна по размеру; 0,6 em на знак — консервативнее живого Nunito 800
const measure = (content: string, size: number): number => content.length * size * 0.6;

const STATES: readonly { readonly name: string; readonly flags: TrackRowFlags }[] = [
  { name: 'играет', flags: { showPlaying: true, showRewarded: false } },
  { name: 'выбрать', flags: { showPlaying: false, showRewarded: false } },
  { name: 'цена', flags: { showPlaying: false, showRewarded: false } },
  { name: 'цена + rewarded', flags: { showPlaying: false, showRewarded: true } },
];

type Lang = 'ru' | 'en';
const tracks = music.tracks as readonly { id: string; name: Record<Lang, string>; mood: Record<Lang, string> }[];
const playingLabel = { ru: ru['ui.playing'], en: en['ui.playing'] };

describe('геометрия строки трека', () => {
  it('«Выбрать» и цена: текст до левого края кнопки минус 12', () => {
    const g = trackRowGeometry({ showPlaying: false, showRewarded: false }, 0);
    expect(g.rightLimit).toBe(trackButtonX());
    expect(g.textWidth).toBe(trackButtonX() - R.textGap - trackTextX());
    expect(g.playing).toBeNull();
  });

  it('с rewarded текст короче на кнопку и зазор 8', () => {
    const plain = trackRowGeometry({ showPlaying: false, showRewarded: false }, 0);
    const rw = trackRowGeometry({ showPlaying: false, showRewarded: true }, 0);
    expect(rw.rightLimit).toBe(trackButtonX() - 8 - R.rewardedButton.width);
    expect(plain.textWidth - rw.textWidth).toBe(8 + R.rewardedButton.width);
  });

  it('играет: слева эквалайзер; зазор 8 до подписи; группа в слоте кнопки по центру', () => {
    const w = 60;
    const g = trackRowGeometry({ showPlaying: true, showRewarded: false }, w);
    const pl = g.playing;
    expect(pl).not.toBeNull();
    if (!pl) return;
    const eqRight = eqBarCenter(pl.eqLeft, R.eq.bars - 1) + R.eq.barWidth / 2;
    expect(pl.labelLeft - eqRight).toBe(8);
    expect(pl.labelWindow).toBe(w);
    const bx = trackButtonX();
    expect(pl.eqLeft - bx).toBeCloseTo(bx + R.button.width - (pl.labelLeft + w), 5); // центр
    expect(g.rightLimit).toBe(pl.eqLeft);
  });

  it('играет, не влезает: группа не выходит за слот кнопки, подпись бежит в окне', () => {
    const bx = trackButtonX();
    const g = trackRowGeometry({ showPlaying: true, showRewarded: false }, 200);
    const pl = g.playing;
    if (!pl) throw new Error('нет playing');
    expect(pl.eqLeft).toBe(bx);
    expect(pl.labelLeft + pl.labelWindow).toBe(bx + R.button.width);
    expect(pl.labelWindow).toBeLessThan(200);
  });

  for (const lang of ['ru', 'en'] as const) {
    describe(`самые длинные названия и метки, ${lang}`, () => {
      const longestName = [...tracks].sort((a, b) => b.name[lang].length - a.name[lang].length)[0];
      const longestMood = [...tracks].sort((a, b) => b.mood[lang].length - a.mood[lang].length)[0];
      const label = measure(playingLabel[lang], 24);

      for (const { name, flags } of STATES) {
        it(`${name}: название ≤ 2 строк и не заходит на правые элементы, метка в одну строку`, () => {
          const g = trackRowGeometry(flags, label);
          for (const tr of tracks) {
            const lines = fitLines(tr.name[lang], g.textWidth, 2, R.nameSize, measure);
            expect(lines.length).toBeLessThanOrEqual(2);
            for (const l of lines) expect(measure(l, R.nameSize)).toBeLessThanOrEqual(g.textWidth);
            const mood = ellipsize(tr.mood[lang], g.textWidth, R.moodSize, measure);
            expect(measure(mood, R.moodSize)).toBeLessThanOrEqual(g.textWidth);
            expect(mood).not.toContain('\n');
            expect(g.textX + g.textWidth + R.textGap).toBeLessThanOrEqual(g.rightLimit);
          }
        });
      }

      it('данные: самое длинное название и метка найдены', () => {
        expect(longestName?.name[lang].length).toBeGreaterThan(10);
        expect(longestMood?.mood[lang].length).toBeGreaterThan(10);
      });
    });
  }
});

describe('перенос и «…»', () => {
  it('влезает — без изменений', () => {
    expect(fitLines('Quiet Drift', 500, 2, 24, measure)).toEqual(['Quiet Drift']);
    expect(ellipsize('soft synthwave', 500, 22, measure)).toBe('soft synthwave');
  });

  it('переносит по словам в 2 строки', () => {
    // 6 знаков × 14,4 = 86 px; в 100 px одно слово
    expect(fitLines('Parallel Universe', 150, 2, 24, measure)).toEqual(['Parallel', 'Universe']);
  });

  it('больше строк, чем можно: последняя с «…»', () => {
    const lines = fitLines('one two three four five six seven', 80, 2, 24, measure);
    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith('…')).toBe(true);
    for (const l of lines) expect(measure(l, 24)).toBeLessThanOrEqual(80);
  });

  it('метка обрезается с «…» и влезает', () => {
    const out = ellipsize('drone, deep space', 100, 22, measure);
    expect(out.endsWith('…')).toBe(true);
    expect(measure(out, 22)).toBeLessThanOrEqual(100);
  });
});

describe('бегущая строка', () => {
  it('нечего прокручивать — 0', () => {
    expect(marqueeOffset(0, 12345)).toBe(0);
  });

  it('пауза, ход до края, пауза, возврат; период замкнут', () => {
    const { pauseMs, speedPxPerSec } = R.marquee;
    const overflow = 40;
    const travel = (overflow / speedPxPerSec) * 1000;
    expect(marqueeOffset(overflow, 0)).toBe(0);
    expect(marqueeOffset(overflow, pauseMs - 1)).toBe(0);
    expect(marqueeOffset(overflow, pauseMs + travel / 2)).toBeCloseTo(overflow / 2, 5);
    expect(marqueeOffset(overflow, pauseMs + travel + 1)).toBe(overflow);
    expect(marqueeOffset(overflow, 2 * pauseMs + travel + travel / 2)).toBeCloseTo(overflow / 2, 5);
    const period = 2 * (pauseMs + travel);
    expect(marqueeOffset(overflow, period + 123)).toBeCloseTo(marqueeOffset(overflow, 123), 5);
  });
});
