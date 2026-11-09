import { describe, expect, it } from 'vitest';
import { bodyFrame } from '../../src/core/flight/body-frame';
import { alphaAt, pathShare, positionAt, scaleAt } from '../../src/core/flight/depth';
import { isInEndZone, pickEndPoint } from '../../src/core/flight/end-point';
import { pickHit } from '../../src/core/flight/hit-test';
import { createSeededRng } from '../../src/core/random';
import type { BodySpec } from '../../src/core/spawn/body-spec';
import { config, speciesById } from './helpers';

const { flight } = config;

const spec = (over: Partial<BodySpec>): BodySpec => ({
  id: 1,
  speciesId: 'planet-rock',
  kind: 'planet',
  tier: 'common',
  paletteIndex: 0,
  size: 'M',
  path: { pattern: 'depth', start: { x: 270, y: 400 }, end: { x: 470, y: 700 } },
  end: { x: 470, y: 700 },
  lifeSec: 5,
  rotationDegPerSec: 3,
  satellites: [],
  pinned: false,
  forced: null,
  ...over,
});

describe('формулы глубины (STYLE «Холст и глубина z», числа — config.flight)', () => {
  it('масштаб и доля пути совпадают с таблицей STYLE', () => {
    const table = [
      { z: 0.2, scale: 0.19, path: 0.09 },
      { z: 0.5, scale: 0.41, path: 0.35 },
      { z: 0.8, scale: 0.74, path: 0.72 },
      { z: 1, scale: 1, path: 1 },
    ];
    for (const row of table) {
      expect(scaleAt(row.z, flight.scale)).toBeCloseTo(row.scale, 2);
      expect(pathShare(row.z, flight.positionExponent)).toBeCloseTo(row.path, 2);
    }
  });

  it('дымка: base на z=0, 1 после smoothstepTo, монотонна', () => {
    expect(alphaAt(0, flight.alpha)).toBeCloseTo(flight.alpha.base);
    expect(alphaAt(flight.alpha.smoothstepTo, flight.alpha)).toBeCloseTo(1);
    expect(alphaAt(1, flight.alpha)).toBeCloseTo(1);
    let prev = 0;
    for (let z = 0; z <= 1; z += 0.05) {
      const a = alphaAt(z, flight.alpha);
      expect(a).toBeGreaterThanOrEqual(prev);
      prev = a;
    }
  });

  it('позиция: z=0 — точка схода V, z=1 — конечная точка E', () => {
    const end = { x: 100, y: 650 };
    expect(positionAt(0, flight.vanishPoint, end, flight.positionExponent)).toEqual(flight.vanishPoint);
    const p = positionAt(1, flight.vanishPoint, end, flight.positionExponent);
    expect(p.x).toBeCloseTo(end.x);
    expect(p.y).toBeCloseTo(end.y);
  });

  it('кадр тела: z = возраст / жизнь, бокс = boxPxAtZ1 × размер × масштаб', () => {
    const frame = bodyFrame({ spec: spec({ size: 'L' }), ageMs: 2500 }, speciesById('planet-rock'), flight, config.hit.minRadiusPx);
    expect(frame.z).toBeCloseTo(0.5);
    expect(frame.u).toBeCloseTo(0.5);
    expect(frame.boxSidePx).toBeCloseTo(flight.boxPxAtZ1 * flight.sizeScale.L * scaleAt(0.5, flight.scale));
    expect(frame.hitRadiusPx).toBeGreaterThanOrEqual(config.hit.minRadiusPx);
  });

  it('закреплённое тело стоит в своей точке с z = 1', () => {
    const at = { x: 270, y: 480 };
    const frame = bodyFrame({ spec: spec({ pinned: true, end: at }), ageMs: 99_000 }, speciesById('planet-rock'), flight, 36);
    expect([frame.x, frame.y, frame.z]).toEqual([270, 480, 1]);
  });
});

describe('конечная точка E', () => {
  it('всегда в зоне и вне прямоугольника под «×2»', () => {
    const rng = createSeededRng(11);
    for (let i = 0; i < 5000; i++) {
      const p = pickEndPoint(rng, flight.endZone);
      expect(isInEndZone(p, flight.endZone)).toBe(true);
    }
  });
});

describe('хит-тест', () => {
  const frame = (id: number, z: number, x: number, y: number, r = 40) => ({ id, u: z, vx: 0, vy: 0, z, x, y, scale: 1, alpha: 1, boxSidePx: 100, hitRadiusPx: r });

  it('из перекрытых зон лопается тело с бо́льшим z', () => {
    const hit = pickHit([frame(1, 0.4, 100, 100), frame(2, 0.8, 110, 100), frame(3, 0.6, 105, 100)], 105, 100);
    expect(hit?.id).toBe(2);
  });

  it('тап мимо — null; граница зоны включительно', () => {
    expect(pickHit([frame(1, 0.5, 100, 100)], 200, 200)).toBeNull();
    expect(pickHit([frame(1, 0.5, 100, 100, 40)], 140, 100)?.id).toBe(1);
  });

  it('центр зоны у кометы — голова: позиция P, а не центр бокса', () => {
    const comet = speciesById('comet-ice');
    const f = bodyFrame({ spec: spec({ speciesId: comet.id, kind: 'comet' }), ageMs: 4000 }, comet, flight, config.hit.minRadiusPx);
    expect(pickHit([f], f.x, f.y)?.id).toBe(1);
  });
});
