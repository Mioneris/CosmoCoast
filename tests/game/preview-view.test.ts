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
    expect(previewView(null, MS)).toEqual(PREVIEW_IDLE);
  });
  it('сразу после старта: полная дуга и previewMs/1000 с', () => {
    expect(previewView(0, MS)).toEqual({ active: true, secondsLeft: MS / 1000, arc: 1 });
  });
  it('секунды округляются вверх, дуга убывает линейно', () => {
    const v = previewView(3200, MS);
    expect(v.secondsLeft).toBe(Math.ceil((MS - 3200) / 1000));
    expect(v.arc).toBeCloseTo((MS - 3200) / MS, 12);
    expect(previewView(MS / 2, MS).arc).toBeCloseTo(0.5, 12);
    expect(previewView(MS - 1, MS).secondsLeft).toBe(1);
  });
  it('конец и дальше: не активно', () => {
    expect(previewView(MS, MS)).toEqual(PREVIEW_IDLE);
    expect(previewView(MS + 500, MS)).toEqual(PREVIEW_IDLE);
  });
  it('отрицательное сыгранное время не даёт больше полной дуги', () => {
    expect(previewView(-500, MS).arc).toBe(1);
  });
  it('медленные кадры: dt обрезан до 50 мс, а звук идёт по реальному времени — отсчёт следует звуку', () => {
    // реальный кадр 120 мс, игровой dt = min(120, 50); аудиоэлемент накапливает 120 мс за кадр
    const frames = 25;
    let gameMs = 0;
    let audioMs = 0;
    for (let i = 0; i < frames; i++) {
      gameMs += Math.min(120, 50);
      audioMs += 120;
    }
    expect(audioMs).toBe(3000);
    expect(previewView(audioMs, MS).secondsLeft).toBe(Math.ceil((MS - 3000) / 1000));
    expect(previewView(audioMs, MS).arc).toBeCloseTo(1 - 3000 / MS, 12);
    // игровые часы отстали бы: 1250 мс вместо 3000
    expect(previewView(gameMs, MS).arc).toBeGreaterThan(previewView(audioMs, MS).arc + 0.1);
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
