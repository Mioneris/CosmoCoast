// Живой хвост (Ф19, STYLE «Живой хвост»): форма хвоста по игровому времени и фазы от id тела.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { tailPhases, tailShape } from '../../src/game/model/tail-wave';

const cfg = config.flight.tailAnim;

describe('колыхание', () => {
  it('точек ropePoints; у головы смещение 0', () => {
    for (const t of [0, 123, 5000]) {
      const shape = tailShape(7, 'comet', t, cfg);
      expect(shape.offsets).toHaveLength(cfg.ropePoints);
      expect(shape.offsets[0]).toBe(0);
    }
  });

  it('смещение точки i не больше waveAmp × i/(N−1) длины; у кончика ≤ waveAmp', () => {
    const n = cfg.ropePoints;
    for (let id = 1; id < 30; id++) {
      for (let t = 0; t < 3000; t += 97) {
        const { offsets } = tailShape(id, 'comet', t, cfg);
        offsets.forEach((o, i) => expect(Math.abs(o)).toBeLessThanOrEqual((cfg.waveAmp * i) / (n - 1) + 1e-12));
        expect(Math.abs(offsets[n - 1] ?? 0)).toBeLessThanOrEqual(cfg.waveAmp + 1e-12);
      }
    }
  });

  it('амплитуда доходит до waveAmp у кончика (волна не «нулевая»)', () => {
    let max = 0;
    for (let t = 0; t < cfg.wavePeriodMs * 2; t += 10) max = Math.max(max, Math.abs(tailShape(3, 'comet', t, cfg).offsets.at(-1) ?? 0));
    expect(max).toBeGreaterThan(cfg.waveAmp * 0.95);
  });

  it('у метеора амплитуда × meteorAmpFactor', () => {
    let comet = 0;
    let meteor = 0;
    for (let t = 0; t < cfg.wavePeriodMs * 2; t += 10) {
      comet = Math.max(comet, Math.abs(tailShape(3, 'comet', t, cfg).offsets.at(-1) ?? 0));
      meteor = Math.max(meteor, Math.abs(tailShape(3, 'meteor', t, cfg).offsets.at(-1) ?? 0));
    }
    expect(meteor).toBeCloseTo(comet * cfg.meteorAmpFactor, 3);
    expect(meteor).toBeLessThanOrEqual(cfg.waveAmp * cfg.meteorAmpFactor + 1e-12);
  });

  it('волна меняется со временем и повторяется через wavePeriodMs', () => {
    const a = tailShape(5, 'comet', 0, cfg).offsets;
    const b = tailShape(5, 'comet', 300, cfg).offsets;
    expect(a.some((v, i) => Math.abs(v - (b[i] ?? 0)) > 1e-4)).toBe(true);
    const c = tailShape(5, 'comet', cfg.wavePeriodMs, cfg).offsets;
    a.forEach((v, i) => expect(c[i]).toBeCloseTo(v, 9));
  });

  it('то же время — та же форма (пауза: время стоит, хвост стоит)', () => {
    expect(tailShape(5, 'comet', 777, cfg)).toEqual(tailShape(5, 'comet', 777, cfg));
  });
});

describe('фазы от id', () => {
  it('разные id — разные фазы, один id — одна', () => {
    expect(tailPhases(1)).toEqual(tailPhases(1));
    const set = new Set(Array.from({ length: 20 }, (_, id) => tailPhases(id).wave.toFixed(6)));
    expect(set.size).toBe(20);
  });

  it('две кометы в один момент колышутся не синхронно', () => {
    const a = tailShape(1, 'comet', 500, cfg);
    const b = tailShape(2, 'comet', 500, cfg);
    expect(a.offsets.at(-1)).not.toBeCloseTo(b.offsets.at(-1) ?? 0, 3);
    expect(a.alpha).not.toBeCloseTo(b.alpha, 3);
  });
});

describe('дыхание и мерцание', () => {
  it('длина в пределах 1 ± stretch и доходит до краёв, период stretchPeriodMs', () => {
    let lo = 2;
    let hi = 0;
    for (let t = 0; t < cfg.stretchPeriodMs; t += 5) {
      const { length } = tailShape(4, 'comet', t, cfg);
      lo = Math.min(lo, length);
      hi = Math.max(hi, length);
    }
    expect(lo).toBeGreaterThanOrEqual(1 - cfg.stretch - 1e-9);
    expect(hi).toBeLessThanOrEqual(1 + cfg.stretch + 1e-9);
    expect(hi - lo).toBeGreaterThan(cfg.stretch * 1.9);
    expect(tailShape(4, 'comet', cfg.stretchPeriodMs, cfg).length).toBeCloseTo(tailShape(4, 'comet', 0, cfg).length, 9);
  });

  it('alpha хвоста между flicker.min и flicker.max, период periodMs', () => {
    let lo = 2;
    let hi = 0;
    for (let t = 0; t < cfg.flicker.periodMs; t += 5) {
      const { alpha } = tailShape(4, 'comet', t, cfg);
      lo = Math.min(lo, alpha);
      hi = Math.max(hi, alpha);
    }
    expect(lo).toBeGreaterThanOrEqual(cfg.flicker.min - 1e-9);
    expect(hi).toBeLessThanOrEqual(cfg.flicker.max + 1e-9);
    expect(hi - lo).toBeGreaterThan((cfg.flicker.max - cfg.flicker.min) * 0.95);
    expect(tailShape(4, 'comet', cfg.flicker.periodMs, cfg).alpha).toBeCloseTo(tailShape(4, 'comet', 0, cfg).alpha, 9);
  });
});
