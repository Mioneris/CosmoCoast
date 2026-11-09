import { describe, expect, it } from 'vitest';
import { hitRadiusPx } from '../../src/core/flight/hit-radius';
import { config, species } from '../../src/data';

const minRadiusPx = config.hit.minRadiusPx;
const boxM = config.flight.boxPxAtZ1 * config.flight.sizeScale.M;

describe('hitRadiusPx', () => {
  it('считает hit_r / 100 × сторона бокса, если это больше минимума', () => {
    // hit_r 40 при боксе M (160 px) → 64 px > 36
    expect(hitRadiusPx({ hitR: 40, boxSidePx: boxM, minRadiusPx })).toBeCloseTo((40 / 100) * boxM);
  });

  it('не опускается ниже минимума из config.json → hit', () => {
    // маленькое тело в глубине: бокс 20 px → 4 px < 36
    expect(hitRadiusPx({ hitR: 20, boxSidePx: 20, minRadiusPx })).toBe(minRadiusPx);
  });

  it('растёт вместе с отображаемым боксом', () => {
    const small = hitRadiusPx({ hitR: 45, boxSidePx: boxM * config.flight.sizeScale.S, minRadiusPx });
    const large = hitRadiusPx({ hitR: 45, boxSidePx: boxM * config.flight.sizeScale.L, minRadiusPx });
    expect(large).toBeGreaterThan(small);
  });

  it('для каждого вида при z=1 и размере L радиус не меньше минимума и не больше половины бокса', () => {
    const boxL = config.flight.boxPxAtZ1 * config.flight.sizeScale.L;
    for (const s of species) {
      const r = hitRadiusPx({ hitR: s.hit_r, boxSidePx: boxL, minRadiusPx });
      expect(r, s.id).toBeGreaterThanOrEqual(minRadiusPx);
      expect(r, s.id).toBeLessThanOrEqual(boxL / 2);
    }
  });
});
