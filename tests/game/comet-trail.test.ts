// Эмиттер шлейфа комет и метеоров (Ф19, STYLE «Шлейф комет и метеоров»): темп, конус, жизнь, текстуры, цвета,
// тела «из глубины», пул. Детерминированно: seeded rng.
import { describe, expect, it } from 'vitest';
import { config, species } from '../../src/data';
import { TrailEmitter, type TrailInput, type TrailParticle } from '../../src/game/model/comet-trail';
import { createSeededRng } from '../../src/core/random';

const seeded = (seed: number): (() => number) => createSeededRng(seed).next;

const trail = config.particles.cometTrail;
const params = { trail, sizeScale: config.flight.sizeScale, exitFadeMs: config.flight.depthMotion.exitFadeMs };
const palette = { base: '#111111', light: '#AAAAAA', dark: '#333333', glow: '#BBBBBB' };
const DEG = Math.PI / 180;

const input = (over: Partial<TrailInput> = {}): TrailInput => ({
  dtMs: 100,
  x: 200,
  y: 300,
  vx: 80,
  vy: 0,
  size: 'M',
  kind: 'comet',
  palette,
  headRadiusPx: 20,
  depth: null,
  freeInPool: 300,
  ...over,
});

/** Прогон секунды по кадрам dt. */
function runSeconds(emitter: TrailEmitter, rng: () => number, seconds: number, dtMs: number, over: Partial<TrailInput> = {}): TrailParticle[] {
  const out: TrailParticle[] = [];
  for (let t = 0; t < seconds * 1000; t += dtMs) out.push(...emitter.step(input({ dtMs, ...over }), rng));
  return out;
}

describe('темп', () => {
  it.each([
    ['S', 0.7],
    ['M', 1],
    ['L', 1.4],
  ] as const)('размер %s: perSec × sizeScale частиц в секунду', (size, k) => {
    const got = runSeconds(new TrailEmitter(params), seeded(1), 10, 50, { size });
    expect(got.length / 10).toBeCloseTo(trail.perSec * k, 0);
  });

  it('не зависит от частоты кадров: 16 мс и 100 мс дают одно число', () => {
    const a = runSeconds(new TrailEmitter(params), seeded(1), 20, 16, {}).length;
    const b = runSeconds(new TrailEmitter(params), seeded(1), 20, 100, {}).length;
    expect(Math.abs(a - b)).toBeLessThanOrEqual(2);
  });

  it('dt = 0 ничего не рождает, дробная часть копится между кадрами', () => {
    const e = new TrailEmitter(params);
    const rng = seeded(1);
    expect(e.step(input({ dtMs: 0 }), rng)).toHaveLength(0);
    expect(e.step(input({ dtMs: 40 }), rng)).toHaveLength(0); // 0,4 частицы
    expect(e.step(input({ dtMs: 70 }), rng)).toHaveLength(1); // 1,1
  });

  it('тело стоит — не рождает', () => {
    expect(new TrailEmitter(params).step(input({ vx: 0, vy: 0, dtMs: 1000 }), seeded(1))).toHaveLength(0);
  });
});

describe('частица', () => {
  const got = runSeconds(new TrailEmitter(params), seeded(7), 60, 50);

  it('летит против скорости тела в пределах ± spreadDeg', () => {
    for (const p of got) {
      const dev = Math.abs(Math.atan2(p.vy, p.vx) - Math.PI);
      expect(Math.min(dev, 2 * Math.PI - dev) / DEG).toBeLessThanOrEqual(trail.spreadDeg + 1e-6);
    }
  });

  it('скорость, жизнь и размер — в диапазонах config; alpha — config.alpha', () => {
    for (const p of got) {
      expect(Math.hypot(p.vx, p.vy)).toBeGreaterThanOrEqual(trail.speedPxPerSec.min - 1e-9);
      expect(Math.hypot(p.vx, p.vy)).toBeLessThanOrEqual(trail.speedPxPerSec.max + 1e-9);
      expect(p.lifeMs).toBeGreaterThanOrEqual(trail.lifeMs.min);
      expect(p.lifeMs).toBeLessThanOrEqual(trail.lifeMs.max);
      expect(p.sizePx).toBeGreaterThanOrEqual(trail.sizePx.min);
      expect(p.sizePx).toBeLessThanOrEqual(trail.sizePx.max);
      expect(p.alpha).toBe(trail.alpha);
    }
  });

  it('рождается в круге у головы (радиус не больше радиуса головы)', () => {
    for (const p of got) expect(Math.hypot(p.x - 200, p.y - 300)).toBeLessThanOrEqual(20);
  });

  it('текстуры: dot ≈ 2/3, sparkle4 ≈ 1/3', () => {
    const dots = got.filter((p) => p.texture === 'dot').length / got.length;
    expect(dots).toBeGreaterThan(0.6);
    expect(dots).toBeLessThan(0.73);
    expect(got.some((p) => p.texture === 'sparkle4')).toBe(true);
  });

  it('цвет кометы — light и glow палитры вперемешку', () => {
    expect(new Set(got.map((p) => p.color))).toEqual(new Set([palette.light, palette.glow]));
  });

  it('цвет метеора — light и янтарь #FFD36B, glow не используется', () => {
    const m = runSeconds(new TrailEmitter(params), seeded(7), 30, 50, { kind: 'meteor' });
    expect(new Set(m.map((p) => p.color))).toEqual(new Set([palette.light, '#FFD36B']));
  });

  it('направление следует за вектором скорости (метеор падает вниз — частицы идут вверх)', () => {
    const m = runSeconds(new TrailEmitter(params), seeded(3), 10, 50, { kind: 'meteor', vx: 0, vy: 120 });
    for (const p of m) expect(p.vy).toBeLessThan(0);
  });

  it('детерминирована: тот же seed — те же частицы', () => {
    const a = runSeconds(new TrailEmitter(params), seeded(5), 5, 50);
    const b = runSeconds(new TrailEmitter(params), seeded(5), 5, 50);
    expect(a).toEqual(b);
  });
});

describe('тело «из глубины»', () => {
  it('размер и alpha частицы × масштаб и alpha тела', () => {
    const got = runSeconds(new TrailEmitter(params), seeded(2), 10, 50, { depth: { scale: 0.5, alpha: 0.6, msLeft: 3000 } });
    expect(got.length).toBeGreaterThan(0);
    for (const p of got) {
      expect(p.sizePx).toBeGreaterThanOrEqual(trail.sizePx.min * 0.5);
      expect(p.sizePx).toBeLessThanOrEqual(trail.sizePx.max * 0.5);
      expect(p.alpha).toBeCloseTo(trail.alpha * 0.6, 9);
    }
  });

  it('в последние exitFadeMs жизни не рождает', () => {
    const exit = config.flight.depthMotion.exitFadeMs;
    const e = new TrailEmitter(params);
    expect(e.step(input({ dtMs: 1000, depth: { scale: 1, alpha: 1, msLeft: exit } }), seeded(1))).toHaveLength(0);
    expect(e.step(input({ dtMs: 1000, depth: { scale: 1, alpha: 1, msLeft: exit + 1 } }), seeded(1)).length).toBeGreaterThan(0);
  });

  it('боковое тело (depth = null) размер не масштабирует', () => {
    const got = runSeconds(new TrailEmitter(params), seeded(2), 10, 50);
    expect(Math.max(...got.map((p) => p.sizePx))).toBeGreaterThan(trail.sizePx.max - 0.5);
  });
});

describe('пул', () => {
  it('свободно меньше minFreeInPool — не рождает', () => {
    const e = new TrailEmitter(params);
    expect(e.step(input({ dtMs: 1000, freeInPool: trail.minFreeInPool - 1 }), seeded(1))).toHaveLength(0);
    expect(e.step(input({ dtMs: 1000, freeInPool: trail.minFreeInPool }), seeded(1)).length).toBeGreaterThan(0);
  });

  it('после запрета залпа нет: темп не копится', () => {
    const e = new TrailEmitter(params);
    const rng = seeded(1);
    for (let i = 0; i < 100; i++) e.step(input({ dtMs: 100, freeInPool: 0 }), rng);
    expect(e.step(input({ dtMs: 100 }), rng).length).toBeLessThanOrEqual(2);
  });
});

describe('данные', () => {
  it('комет и метеоров хватает: у всех головы hx,hy, а шлейфу есть чем рождаться', () => {
    expect(species.filter((s) => s.hx !== null).length).toBe(13);
  });
});
