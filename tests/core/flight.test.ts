import { describe, expect, it } from 'vitest';
import { bodyFrame } from '../../src/core/flight/body-frame';
import { alphaAt, depthFromShare, depthShare, depthShareRate, pathShare, positionAt, scaleAt } from '../../src/core/flight/depth';
import { DEPTH_EXIT_FADE_MS, exitFade } from '../../src/core/flight/patterns/depth';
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

  it('кадр тела: z = s(u)^(1/e), бокс = boxPxAtZ1 × размер × масштаб', () => {
    const frame = bodyFrame({ spec: spec({ size: 'L' }), ageMs: 2500 }, speciesById('planet-rock'), flight, config.hit.minRadiusPx);
    const z = depthFromShare(depthShare(0.5, flight.depthMotion), flight.positionExponent);
    expect(frame.u).toBeCloseTo(0.5);
    expect(frame.z).toBeCloseTo(z);
    expect(frame.boxSidePx).toBeCloseTo(flight.boxPxAtZ1 * flight.sizeScale.L * scaleAt(z, flight.scale));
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

describe('движение «из глубины»: рывок, затем круиз (spec «Траектории», Ф17)', () => {
  const m = flight.depthMotion;
  it('границы: s(0)=0, s(burstTimeShare)=burstPathShare, s(1)=1', () => {
    expect(depthShare(0, m)).toBe(0);
    expect(depthShare(m.burstTimeShare, m)).toBeCloseTo(m.burstPathShare, 12);
    expect(depthShare(1, m)).toBeCloseTo(1, 12);
  });
  it('монотонна', () => {
    let prev = -1;
    for (let u = 0; u <= 1.2; u += 0.01) {
      const s = depthShare(u, m);
      expect(s).toBeGreaterThan(prev);
      prev = s;
    }
  });
  it('скорость: на старте 2·burstPathShare/burstTimeShare, в круизе постоянна и меньше', () => {
    const start = (2 * m.burstPathShare) / m.burstTimeShare;
    expect(depthShareRate(0, m)).toBeCloseTo(start, 12);
    const h = 1e-6;
    expect((depthShare(h, m) - depthShare(0, m)) / h).toBeCloseTo(start, 3);
    const cruise = (1 - m.burstPathShare) / (1 - m.burstTimeShare);
    for (const u of [m.burstTimeShare + 0.001, 0.3, 0.6, 0.95]) {
      expect(depthShareRate(u, m)).toBeCloseTo(cruise, 12);
      expect((depthShare(u + h, m) - depthShare(u, m)) / h).toBeCloseTo(cruise, 4);
    }
    expect(cruise).toBeLessThan(start);
  });
  it('z(s) обратна прежней s = z^positionExponent', () => {
    for (const z of [0, 0.2, 0.5, 0.8, 1]) {
      expect(depthFromShare(pathShare(z, flight.positionExponent), flight.positionExponent)).toBeCloseTo(z, 12);
    }
  });
  it('кадр: при u=1 тело в E, z=1; вектор движения — по (E−S)·ds/du', () => {
    const f = bodyFrame({ spec: spec({}), ageMs: 5000 }, speciesById('planet-rock'), flight, config.hit.minRadiusPx);
    expect(f.x).toBeCloseTo(470);
    expect(f.y).toBeCloseTo(700);
    expect(f.z).toBeCloseTo(1);
    expect(f.vx).toBeCloseTo((470 - 270) * depthShareRate(1, m));
  });
});

describe('угасание «из глубины» внутри жизни (STYLE «Холст и глубина z», с Ф17)', () => {
  const life = 5;
  const frameAt = (ageMs: number) => bodyFrame({ spec: spec({ lifeSec: life }), ageMs }, speciesById('planet-rock'), flight, config.hit.minRadiusPx);

  it('alpha на u=1 равна 0, до последних exitFadeMs — как без угасания', () => {
    expect(frameAt(life * 1000).alpha).toBe(0);
    const mid = frameAt(life * 500);
    expect(mid.alpha).toBeCloseTo(alphaAt(mid.z, flight.alpha), 12);
    expect(exitFade(1 - DEPTH_EXIT_FADE_MS / (life * 1000), life)).toBeCloseTo(1, 12);
  });
  it('спад монотонный на последних 500 мс', () => {
    let prev = Infinity;
    for (let ms = life * 1000 - DEPTH_EXIT_FADE_MS; ms <= life * 1000; ms += 25) {
      const a = frameAt(ms).alpha;
      expect(a).toBeLessThanOrEqual(prev + 1e-12);
      prev = a;
    }
  });
  it('на всём интервале жизни тело в кадрах и pickHit его находит по своей позиции', () => {
    for (let ms = 0; ms < life * 1000; ms += 20) {
      const f = frameAt(ms);
      expect(pickHit([f], f.x, f.y)?.id).toBe(f.id);
    }
  });
});
