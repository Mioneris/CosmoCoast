// Спокойные фразы (spec «Язык → Спокойные фразы», config.calm): пауза в тапах, шёпот, промежуток, колода.
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../src/core/random';
import { config } from '../../src/data';
import { CALM_FAST, readDevParams } from '../../src/dev/params';
import { CalmDeck, CalmModel, calmFrame } from '../../src/game/model/calm-model';

const C = config.calm;
const SEC = 1000;
const free = { hasCard: true, blocked: false };

function model(seed = 1, timing = C): CalmModel {
  const rng = createSeededRng(seed);
  return new CalmModel(timing, new CalmDeck(timing.count, () => rng.next()));
}

/** Двигает время шагами по 100 мс; tapEveryMs — игрок тапает с этим шагом. Возвращает моменты показа, с. */
function run(m: CalmModel, seconds: number, opts: { tapEveryMs?: number; ctx?: (tMs: number) => { hasCard: boolean; blocked: boolean; toastId?: number | null } } = {}): number[] {
  const shown: number[] = [];
  for (let tMs = 100; tMs <= seconds * SEC; tMs += 100) {
    if (opts.tapEveryMs && tMs % opts.tapEveryMs === 0) m.noteTap();
    if (m.tick(100, opts.ctx?.(tMs) ?? free) !== null) shown.push(tMs / SEC);
  }
  return shown;
}

describe('CalmModel', () => {
  it('фраза появляется после calm.idleSec без тапов', () => {
    expect(run(model(), C.idleSec + 1)).toEqual([C.idleSec]);
  });

  it('пока игрок тапает чаще idleSec, фразы по паузе нет; шёпот приходит через whisperEverySec', () => {
    const shown = run(model(), C.whisperEverySec + 10, { tapEveryMs: 1000 });
    expect(shown).toEqual([C.whisperEverySec]);
  });

  it('между фразами не меньше calm.minGapSec', () => {
    const shown = run(model(), 200);
    expect(shown.length).toBeGreaterThan(2);
    for (let i = 1; i < shown.length; i++) expect((shown[i] as number) - (shown[i - 1] as number)).toBeGreaterThanOrEqual(C.minGapSec);
    expect((shown[1] as number) - (shown[0] as number)).toBe(C.minGapSec);
  });

  it('не до первой карточки (notBeforeFirstCard)', () => {
    expect(C.notBeforeFirstCard).toBe(true);
    const shown = run(model(), 60, { ctx: (tMs) => ({ hasCard: tMs >= 30 * SEC, blocked: false }) });
    expect(shown[0]).toBe(30);
  });

  it('не во время прыжка и подсказки: фраза ждёт, пока блокировка снимется', () => {
    const shown = run(model(), 20, { ctx: (tMs) => ({ hasCard: true, blocked: tMs < 12 * SEC }) });
    expect(shown).toEqual([12]);
  });

  it('тост держит фразу только на время своего показа: очередь тостов её не отодвигает (Ф10а)', () => {
    const TOAST_MS = 2000;
    // 6 тостов подряд по 2 с с нулевой секунды: фразе пора на idleSec, она ждёт только тост, который на экране
    const toasts = (tMs: number) => ({ ...free, toastId: tMs < 6 * TOAST_MS ? Math.floor((tMs - 1) / TOAST_MS) + 1 : null });
    const shown = run(model(), 20, { ctx: toasts });
    const idleMs = C.idleSec * SEC;
    const endOfToastAtIdle = (Math.floor((idleMs - 1) / TOAST_MS) + 1) * TOAST_MS;
    expect(shown[0]).toBeCloseTo((endOfToastAtIdle + 100) / SEC, 5);
    expect((shown[0] as number) - C.idleSec).toBeLessThanOrEqual(TOAST_MS / SEC + 0.1);
  });

  it('тоста нет к моменту idleSec — фраза сразу; тап во время ожидания тоста сбрасывает отсчёт', () => {
    const early = (tMs: number) => ({ ...free, toastId: tMs <= 2000 ? 1 : null });
    expect(run(model(), C.idleSec + 1, { ctx: early })).toEqual([C.idleSec]);
    const m = model();
    const long = { ...free, toastId: 7 };
    for (let t = 0; t < C.idleSec * SEC + 500; t += 100) expect(m.tick(100, long)).toBeNull();
    m.noteTap();
    // тост ушёл, но игрок только что тапнул: фразы нет до нового idleSec
    expect(m.tick(100, free)).toBeNull();
    expect(run(m, C.idleSec)).toEqual([C.idleSec - 0.1]);
  });

  it('момент остановки (пауза, прибытие) показывает фразу всегда и сбрасывает отсчёт промежутка', () => {
    const m = model();
    expect(m.moment()).toBeGreaterThanOrEqual(1);
    const shown = run(m, C.minGapSec + 1);
    expect(shown).toEqual([C.minGapSec]);
  });

  it('фраза загрузочного экрана отсчёт не трогает: первая фраза в полёте — через idleSec', () => {
    const m = model();
    expect(m.moment(false)).toBeGreaterThanOrEqual(1);
    expect(run(m, C.idleSec + 1)).toEqual([C.idleSec]);
  });

  it('?calm=fast: пауза 1 с, промежуток 5 с', () => {
    expect(readDevParams('?calm=fast').calmFast).toBe(true);
    expect(readDevParams('?calm=1').calmFast).toBe(false);
    const shown = run(model(1, { ...C, ...CALM_FAST }), 12);
    expect(shown).toEqual([1, 6, 11]);
  });
});

describe('CalmDeck', () => {
  it('без повторов, пока не показаны все фразы; номера 1..count', () => {
    const rng = createSeededRng(7);
    const deck = new CalmDeck(C.count, () => rng.next());
    const first = Array.from({ length: C.count }, () => deck.next());
    expect(new Set(first).size).toBe(C.count);
    expect(Math.min(...first)).toBe(1);
    expect(Math.max(...first)).toBe(C.count);
  });

  it('на стыке колод фраза не повторяется подряд', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rng = createSeededRng(seed);
      const deck = new CalmDeck(3, () => rng.next());
      let prev = deck.next();
      for (let i = 0; i < 30; i++) {
        const n = deck.next();
        expect(n, `seed ${seed}`).not.toBe(prev);
        prev = n;
      }
    }
  });
});

describe('calmFrame', () => {
  const show = C.showSec * SEC;
  it('появление и уход calm.fadeMs с подъёмом, показ calm.showSec', () => {
    expect(calmFrame(0, show, C.fadeMs, 8)).toEqual({ alpha: 0, offsetY: 8 });
    expect(calmFrame(C.fadeMs, show, C.fadeMs, 8)).toEqual({ alpha: 1, offsetY: 0 });
    expect(calmFrame(show - C.fadeMs / 2, show, C.fadeMs, 8)?.alpha).toBeCloseTo(0.5);
    expect(calmFrame(show, show, C.fadeMs, 8)).toBeNull();
  });

  it('бесконечный показ (пауза, загрузка) только появляется', () => {
    expect(calmFrame(60_000, Number.POSITIVE_INFINITY, C.fadeMs, 8)).toEqual({ alpha: 1, offsetY: 0 });
  });
});
