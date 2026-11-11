// Ф17: вид превью трека — отсчёт и дуга, ширина «Превью · N с» на строке.
import { describe, expect, it } from 'vitest';
import en from '../../locales/en.json';
import ru from '../../locales/ru.json';
import { config } from '../../src/data';
import { THEMES_LAYOUT } from '../../src/game/layout';
import { PREVIEW_IDLE, previewView } from '../../src/game/model/preview-view';
import { ellipsize, trackRowGeometry } from '../../src/game/model/track-row-model';

const MS = config.audio.musicPreviewMs;
const R = THEMES_LAYOUT.track;

describe('previewView', () => {
  it('до старта звука (буферизация) не активно', () => {
    expect(previewView(null, 5000, MS)).toEqual(PREVIEW_IDLE);
  });
  it('сразу после старта: полная дуга и previewMs/1000 с', () => {
    expect(previewView(1000, 1000, MS)).toEqual({ active: true, secondsLeft: MS / 1000, arc: 1 });
  });
  it('секунды округляются вверх, дуга убывает линейно', () => {
    const v = previewView(0, 3200, MS);
    expect(v.secondsLeft).toBe(Math.ceil((MS - 3200) / 1000));
    expect(v.arc).toBeCloseTo((MS - 3200) / MS, 12);
    const mid = previewView(0, MS / 2, MS);
    expect(mid.arc).toBeCloseTo(0.5, 12);
    expect(previewView(0, MS - 1, MS).secondsLeft).toBe(1);
  });
  it('конец и дальше: не активно', () => {
    expect(previewView(0, MS, MS)).toEqual(PREVIEW_IDLE);
    expect(previewView(0, MS + 500, MS)).toEqual(PREVIEW_IDLE);
  });
  it('часы раньше старта не дают больше полной дуги', () => {
    expect(previewView(1000, 500, MS).arc).toBe(1);
  });
});

describe('«Превью · N с» помещается на метку в любом состоянии строки', () => {
  const measure = (content: string, size: number): number => content.length * size * 0.6;
  const states = [
    { name: 'цена', flags: { showPlaying: false, showRewarded: false } },
    { name: 'цена + rewarded', flags: { showPlaying: false, showRewarded: true } },
  ];
  const text = { ru: ru['ui.preview'], en: en['ui.preview'] };
  for (const lang of ['ru', 'en'] as const) {
    for (const { name, flags } of states) {
      it(`${lang}, ${name}: полная надпись без «…»`, () => {
        const g = trackRowGeometry(flags, 0);
        for (const s of [MS / 1000, 10, 1]) {
          const label = text[lang].replace('{s}', String(s));
          expect(ellipsize(label, g.textWidth, R.moodSize, measure)).toBe(label);
        }
      });
    }
  }
});
