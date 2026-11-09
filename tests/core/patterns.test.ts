// Траектории Ф6б и скорость/края Ф6в: параметры при спавне, кадр по u, полосы y, фикс. z у боковых, V(t), хит-тест и хвост.
import { describe, expect, it } from 'vitest';
import { bodyFrame } from '../../src/core/flight/body-frame';
import { isInEndZone } from '../../src/core/flight/end-point';
import { pickHit } from '../../src/core/flight/hit-test';
import { pathFrame, patternOf, planPath, type PathParams } from '../../src/core/flight/patterns';
import { vanishAt } from '../../src/core/flight/vanishing';
import { createSeededRng } from '../../src/core/random';
import { makeBodySpec } from '../../src/core/spawn/body-params';
import { tempoFor } from '../../src/core/tempo/tempo';
import type { PatternId } from '../../src/data/types';
import type { VisibleArea } from '../../src/core/flight/visible';
import { config, firstOf, makeCore, saveJson, speciesById, ZONE_VIEW } from './helpers';

const { flight } = config;
const { patterns } = flight;
const V = flight.vanishPoint;
const N = 600;

function first<T>(xs: readonly T[]): T {
  const x = xs[0];
  if (x === undefined) throw new Error('пусто');
  return x;
}

function paths<T extends PatternId>(pattern: T, seed = 3, view: VisibleArea = ZONE_VIEW): Extract<PathParams, { pattern: T }>[] {
  const rng = createSeededRng(seed);
  return Array.from({ length: N }, () => planPath(rng, pattern, flight, V, view) as Extract<PathParams, { pattern: T }>);
}

const sample = (path: PathParams, life = 5, steps = 40) =>
  Array.from({ length: steps + 1 }, (_, i) => pathFrame(path, i / steps, life, flight));

describe('тип тела → траектория', () => {
  it('patternByKind покрывает все типы и ссылается на существующие траектории', () => {
    for (const k of ['planet', 'star', 'anomaly', 'ship']) expect(patternOf(k as never, flight)).toBe('depth');
    expect(patternOf('comet', flight)).toBe('flyby');
    expect(patternOf('meteor', flight)).toBe('fall');
    expect(patternOf('asteroid', flight)).toBe('drift');
    expect(patternOf('junk', flight)).toBe('drift');
  });
});

describe('depth', () => {
  it('S в эллипсе вокруг V, E в зоне, z растёт 0→1, u>1 уходит дальше', () => {
    const { rx, ry } = patterns.depth.originEllipse;
    const origins = new Set<string>();
    for (const p of paths('depth')) {
      expect(((p.start.x - V.x) / rx) ** 2 + ((p.start.y - V.y) / ry) ** 2).toBeLessThanOrEqual(1 + 1e-9);
      expect(isInEndZone(p.end, flight.endZone)).toBe(true);
      origins.add(`${Math.round(p.start.x / 20)}:${Math.round(p.start.y / 20)}`);
      const a = pathFrame(p, 0, 5, flight);
      const b = pathFrame(p, 1, 5, flight);
      expect([a.x, a.y, a.z]).toEqual([p.start.x, p.start.y, 0]);
      expect(b.x).toBeCloseTo(p.end.x);
      expect(b.z).toBe(1);
      expect(pathFrame(p, 1.2, 5, flight).z).toBeGreaterThan(1);
    }
    expect(origins.size).toBeGreaterThan(30); // истоки рассеяны
  });

  it('эллипс следует за текущей V', () => {
    const moved = { x: V.x + 70, y: V.y - 50 };
    const rng = createSeededRng(5);
    const p = planPath(rng, 'depth', flight, moved, ZONE_VIEW) as Extract<PathParams, { pattern: 'depth' }>;
    expect(((p.start.x - moved.x) / patterns.depth.originEllipse.rx) ** 2 + ((p.start.y - moved.y) / patterns.depth.originEllipse.ry) ** 2).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('flyby (комета)', () => {
  it('старт и финиш за краем, обе стороны, z в диапазоне и фиксирован', () => {
    const sides = new Set<number>();
    for (const p of paths('flyby')) {
      const edge = { left: ZONE_VIEW.left - patterns.edgeMarginPx, right: ZONE_VIEW.right + patterns.edgeMarginPx };
      expect([edge.left, edge.right]).toContain(p.from.x);
      expect(p.to.x).toBe(p.from.x === edge.left ? edge.right : edge.left);
      sides.add(Math.sign(p.to.x - p.from.x));
      expect(Math.abs(p.sag)).toBeGreaterThanOrEqual(patterns.flyby.sag.min);
      expect(Math.abs(p.sag)).toBeLessThanOrEqual(patterns.flyby.sag.max);
      expect(p.z).toBeGreaterThanOrEqual(patterns.flyby.z.min);
      expect(p.z).toBeLessThanOrEqual(patterns.flyby.z.max);
      for (const f of sample(p)) {
        expect(f.z).toBe(p.z);
        expect(f.y).toBeGreaterThanOrEqual(patterns.flyby.y.min - 1e-9);
        expect(f.y).toBeLessThanOrEqual(patterns.flyby.y.max + 1e-9);
      }
    }
    expect(sides.size).toBe(2);
  });

  it('дуга прогибается вверх и вниз', () => {
    const ps = paths('flyby');
    expect(ps.some((p) => p.sag > 0)).toBe(true);
    expect(ps.some((p) => p.sag < 0)).toBe(true);
    const p = first(ps);
    const mid = pathFrame(p, 0.5, 5, flight);
    const k = (mid.x - p.from.x) / (p.to.x - p.from.x); // точка лежит на дуге y = lerp + sag·4k(1−k)
    expect(mid.y).toBeCloseTo(p.from.y + (p.to.y - p.from.y) * k + p.sag * 4 * k * (1 - k));
  });
});

describe('fall (метеор)', () => {
  it('сверху вниз под углом 15–35° в обе стороны, z фиксирован', () => {
    const signs = new Set<number>();
    for (const p of paths('fall')) {
      expect(p.from.y).toBe(patterns.fall.startY);
      expect(p.to.y).toBe(patterns.fall.endY);
      expect(p.from.x).toBeGreaterThanOrEqual(patterns.fall.x.min);
      expect(p.from.x).toBeLessThanOrEqual(patterns.fall.x.max);
      const angle = (Math.atan(Math.abs(p.to.x - p.from.x) / (p.to.y - p.from.y)) * 180) / Math.PI;
      expect(angle).toBeGreaterThanOrEqual(patterns.fall.angleDeg.min - 1e-6);
      expect(angle).toBeLessThanOrEqual(patterns.fall.angleDeg.max + 1e-6);
      signs.add(Math.sign(p.to.x - p.from.x));
      expect(new Set(sample(p).map((f) => f.z)).size).toBe(1);
    }
    expect(signs.size).toBe(2);
  });
});

describe('drift (астероид, мусор)', () => {
  it('поперёк экрана за краями, полоса y, подъём ≤ rise, z фиксирован', () => {
    for (const p of paths('drift')) {
      expect([ZONE_VIEW.left - patterns.edgeMarginPx, ZONE_VIEW.right + patterns.edgeMarginPx]).toContain(p.from.x);
      expect(Math.abs(p.to.y - p.from.y)).toBeLessThanOrEqual(patterns.drift.rise.max + 1e-9);
      for (const f of sample(p)) {
        expect(f.y).toBeGreaterThanOrEqual(patterns.drift.y.min - 1e-9);
        expect(f.y).toBeLessThanOrEqual(patterns.drift.y.max + 1e-9);
        expect(f.z).toBe(p.z);
        expect(f.z).toBeGreaterThanOrEqual(patterns.drift.z.min);
        expect(f.z).toBeLessThanOrEqual(patterns.drift.z.max);
      }
    }
  });

  it('кувырок асимметричен по знаку и в диапазоне tumbleDegPerSec', () => {
    const rng = createSeededRng(9);
    const tempo = tempoFor(1, config.sectorTempo);
    const specs = Array.from({ length: 300 }, (_, i) => makeBodySpec(rng, { id: i, species: firstOf((sp) => sp.kind === 'asteroid'), tempo, flight, forced: null, vanish: V, view: ZONE_VIEW }));
    for (const s of specs) {
      expect(Math.abs(s.rotationDegPerSec)).toBeGreaterThanOrEqual(patterns.drift.tumbleDegPerSec.min);
      expect(Math.abs(s.rotationDegPerSec)).toBeLessThanOrEqual(patterns.drift.tumbleDegPerSec.max);
    }
    expect(specs.some((s) => s.rotationDegPerSec < 0) && specs.some((s) => s.rotationDegPerSec > 0)).toBe(true);
  });
});

describe('fade у края боковых', () => {
  it('alpha 0 на входе и выходе, полная посередине; edgeFadeMs от края', () => {
    const p = first(paths('flyby'));
    expect(pathFrame(p, 0, 5, flight).alpha).toBe(0);
    expect(pathFrame(p, 1, 5, flight).alpha).toBe(0);
    const fadeU = patterns.edgeFadeMs / 5000;
    const full = pathFrame(p, 0.5, 5, flight).alpha;
    expect(pathFrame(p, fadeU / 2, 5, flight).alpha).toBeCloseTo(full / 2);
    expect(pathFrame(p, fadeU, 5, flight).alpha).toBeCloseTo(full);
  });
});

describe('скорость боковых тел (px/с, Ф6в)', () => {
  const STEP_MS = 1000 / 60;
  const CASES = [
    { id: 'comet-ice', pattern: 'flyby' },
    { id: 'meteor', pattern: 'fall' },
    { id: 'ast-rock', pattern: 'drift' },
    { id: 'junk-satellite', pattern: 'drift' },
  ] as const;

  /** Пройденный путь по кадрам bodyFrame (шаг 1/60 с) и прошедшее время. */
  function walk(spec: ReturnType<typeof makeBodySpec>, species: ReturnType<typeof speciesById>) {
    let age = 0;
    let dist = 0;
    let prev = bodyFrame({ spec, ageMs: 0 }, species, flight, 36);
    const steps: number[] = [];
    while (age < spec.lifeSec * 1000) {
      age = Math.min(age + STEP_MS, spec.lifeSec * 1000);
      const f = bodyFrame({ spec, ageMs: age }, species, flight, 36);
      const d = Math.hypot(f.x - prev.x, f.y - prev.y);
      dist += d;
      if (age < spec.lifeSec * 1000) steps.push(d / (STEP_MS / 1000)); // последний шаг неполный
      prev = f;
    }
    return { speed: dist / spec.lifeSec, steps };
  }

  for (const sector of [1, 3, 5]) {
    const tempo = tempoFor(sector, config.sectorTempo);
    it(`сектор ${sector}: средняя скорость по кадрам в speedPxPerSec / lifeFactor темпа`, () => {
      for (const c of CASES) {
        const species = speciesById(c.id);
        const range = patterns[c.pattern].speedPxPerSec;
        const rng = createSeededRng(11);
        for (let i = 0; i < 60; i++) {
          const spec = makeBodySpec(rng, { id: i, species, tempo, flight, forced: null, vanish: V, view: ZONE_VIEW });
          const { speed } = walk(spec, species);
          expect(speed, c.id).toBeGreaterThanOrEqual((range.min / tempo.lifeFactor) * 0.995);
          expect(speed, c.id).toBeLessThanOrEqual((range.max / tempo.lifeFactor) * 1.005);
        }
      }
    });
  }

  it('скорость равномерна по пути: постоянна у всех (дуга кометы тоже, ±1%)', () => {
    const tempo = tempoFor(1, config.sectorTempo);
    const rng = createSeededRng(4);
    for (const c of CASES) {
      const species = speciesById(c.id);
      for (let i = 0; i < 40; i++) {
        const spec = makeBodySpec(rng, { id: i, species, tempo, flight, forced: null, vanish: V, view: ZONE_VIEW });
        const { speed, steps } = walk(spec, species);
        const tol = c.pattern === 'flyby' ? 0.01 : 0.001;
        for (const v of steps) expect(Math.abs(v - speed) / speed, c.id).toBeLessThanOrEqual(tol);
      }
    }
  });

  it('depth по-прежнему живёт lifeSec × lifeFactor × темп; lifeFactor боковых не читается', () => {
    const tempo = tempoFor(5, config.sectorTempo);
    const patched = { ...flight, patterns: { ...patterns, fall: { ...patterns.fall, lifeFactor: 99 } } };
    const a = makeBodySpec(createSeededRng(2), { id: 1, species: speciesById('meteor'), tempo, flight, forced: null, vanish: V, view: ZONE_VIEW });
    const b = makeBodySpec(createSeededRng(2), { id: 1, species: speciesById('meteor'), tempo, flight: patched, forced: null, vanish: V, view: ZONE_VIEW });
    expect(b.lifeSec).toBe(a.lifeSec);
    const rng = createSeededRng(3);
    for (let i = 0; i < 50; i++) {
      const s = makeBodySpec(rng, { id: i, species: speciesById('planet-rock'), tempo, flight, forced: null, vanish: V, view: ZONE_VIEW });
      expect(s.lifeSec).toBeGreaterThanOrEqual(flight.lifeSec.min * patterns.depth.lifeFactor * tempo.lifeFactor - 1e-9);
      expect(s.lifeSec).toBeLessThanOrEqual(flight.lifeSec.max * patterns.depth.lifeFactor * tempo.lifeFactor + 1e-9);
    }
  });
});

describe('края от видимой области (Ф6в)', () => {
  const NARROW: VisibleArea = ZONE_VIEW;
  const WIDE: VisibleArea = { left: -330, right: 870, top: 0, bottom: 960 }; // окно 5:4
  const TALL: VisibleArea = { left: 0, right: 540, top: -120, bottom: 1080 }; // телефон 9:20
  const m = patterns.edgeMarginPx;

  it('flyby и drift стартуют и уходят за краем окна с запасом edgeMarginPx — на узком и широком окне', () => {
    for (const view of [NARROW, WIDE]) {
      for (const pattern of ['flyby', 'drift'] as const) {
        const sides = new Set<number>();
        for (const p of paths(pattern, 3, view)) {
          expect([view.left - m, view.right + m]).toContain(p.from.x);
          expect(p.to.x).toBe(p.from.x === view.left - m ? view.right + m : view.left - m);
          sides.add(Math.sign(p.to.x - p.from.x));
        }
        expect(sides.size).toBe(2);
      }
    }
  });

  it('при edgeFrom = zone края прежние (edgeX зоны)', () => {
    const zoneFlight = { ...flight, patterns: { ...patterns, edgeFrom: 'zone' as const } };
    const rng = createSeededRng(1);
    for (let i = 0; i < 50; i++) {
      const p = planPath(rng, 'flyby', zoneFlight, V, WIDE) as Extract<PathParams, { pattern: 'flyby' }>;
      expect([patterns.flyby.edgeX.left, patterns.flyby.edgeX.right]).toContain(p.from.x);
    }
  });

  for (const [name, view] of [['узкое', NARROW], ['широкое', WIDE], ['высокое', TALL]] as const) {
    it(`fall, ${name} окно: метеор доходит до низа внутри видимой ширины, вход выше верха, угол в диапазоне`, () => {
      let maxAngle = 0;
      for (const p of paths('fall', 7, view)) {
        expect(p.to.y).toBeGreaterThanOrEqual(Math.max(patterns.fall.endY, view.bottom + m));
        expect(p.from.y).toBeLessThanOrEqual(Math.min(patterns.fall.startY, view.top - m));
        expect(p.from.x).toBeGreaterThanOrEqual(view.left - 1e-6);
        expect(p.from.x).toBeLessThanOrEqual(view.right + 1e-6);
        expect(p.to.x).toBeGreaterThanOrEqual(view.left - 1e-6);
        expect(p.to.x).toBeLessThanOrEqual(view.right + 1e-6);
        const angle = (Math.atan(Math.abs(p.to.x - p.from.x) / (p.to.y - p.from.y)) * 180) / Math.PI;
        expect(angle).toBeGreaterThanOrEqual(patterns.fall.angleDeg.min - 1e-6);
        expect(angle).toBeLessThanOrEqual(patterns.fall.angleDeg.max + 1e-6);
        maxAngle = Math.max(maxAngle, angle);
      }
      // на широком окне доступен весь диапазон угла; на узком верхняя граница урезана по ширине
      if (view === WIDE) expect(maxAngle).toBeGreaterThan(patterns.fall.angleDeg.max - 5);
      else expect(maxAngle).toBeLessThan(patterns.fall.angleDeg.max);
    });
  }
});

describe('V(t)', () => {
  const at = (t: number) => vanishAt(t, V, flight.drift);
  it('формула STYLE: периодична по каждой оси, в пределах амплитуды', () => {
    const { amplitude, periodSec, phaseY } = flight.drift;
    const p = at(10);
    expect(p.x).toBeCloseTo(V.x + amplitude.x * Math.sin((2 * Math.PI * 10) / periodSec.x));
    expect(p.y).toBeCloseTo(V.y + amplitude.y * Math.sin((2 * Math.PI * 10) / periodSec.y + phaseY));
    const lcm = periodSec.x * periodSec.y; // периоды целые и взаимно простые
    expect(at(lcm).x).toBeCloseTo(at(0).x);
    expect(at(lcm).y).toBeCloseTo(at(0).y);
    for (let t = 0; t < 200; t += 0.7) {
      expect(Math.abs(at(t).x - V.x)).toBeLessThanOrEqual(amplitude.x + 1e-9);
      expect(Math.abs(at(t).y - V.y)).toBeLessThanOrEqual(amplitude.y + 1e-9);
    }
  });

  it('ядро: V идёт только с tick, стоит без тика и в гиперпрыжке', () => {
    const core = makeCore();
    const v0 = core.vanish();
    expect(core.vanish()).toEqual(v0);
    core.tick(5000);
    const v1 = core.vanish();
    expect(v1).not.toEqual(v0);
    expect(core.status().vanish).toEqual(v1);
    expect(v1.x).toBeCloseTo(at(5).x);
  });

  it('в гиперпрыжке V замирает, после него идёт дальше', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2], sector: 1, jumpProgress: config.jump.progressTarget }));
    core.tick(3000);
    core.startJump();
    const frozen = core.vanish();
    core.tick(500);
    core.tick(500);
    expect(core.status().hyperjumping).toBe(true);
    expect(core.vanish()).toEqual(frozen);
    core.tick(config.jump.hyperjumpSec * 1000);
    expect(core.status().hyperjumping).toBe(false);
    core.tick(2000);
    expect(core.vanish()).not.toEqual(frozen);
  });
});

describe('хит-тест и хвост на боковых телах', () => {
  const comet = speciesById('comet-ice');
  const meteor = speciesById('meteor');
  const bodySpec = (species: typeof comet, path: PathParams) => ({
    id: 1, speciesId: species.id, kind: species.kind, tier: species.tier, paletteIndex: 0, size: 'M' as const,
    path, end: path.pattern === 'depth' ? path.end : path.to, lifeSec: 5, rotationDegPerSec: 0, satellites: [], pinned: false, forced: null,
  });

  it('тап в голову летящей кометы попадает, мимо — нет; z фиксирован', () => {
    const path = first(paths('flyby'));
    const body = { spec: bodySpec(comet, path), ageMs: 2500 };
    const f = bodyFrame(body, comet, flight, config.hit.minRadiusPx);
    expect(f.z).toBe(path.z);
    expect(pickHit([f], f.x, f.y)?.id).toBe(1);
    expect(pickHit([f], f.x + f.hitRadiusPx + 5, f.y)).toBeNull();
    const later = bodyFrame({ ...body, ageMs: 3000 }, comet, flight, config.hit.minRadiusPx);
    expect(later.z).toBe(f.z);
  });

  it('при равных z лопается любое из перекрытых; боковое с большим z — выше depth с меньшим', () => {
    const fly = bodyFrame({ spec: bodySpec(comet, first(paths('flyby'))), ageMs: 2500 }, comet, flight, 36);
    const deep = { ...fly, id: 2, z: 0.1, u: 0.1 };
    expect(pickHit([deep, fly], fly.x, fly.y)?.id).toBe(1);
  });

  it('хвост против движения: rotation = atan2(−v) − 225°, повёрнутый хвост текстуры (−135°) смотрит против v', () => {
    const rot = (vx: number, vy: number) => Math.atan2(-vy, -vx) - (225 * Math.PI) / 180;
    const norm = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    expect(norm(rot(1, 1))).toBeCloseTo(0); // вправо-вниз: хвост вверх-влево, как в текстуре
    expect(norm(rot(1, 0))).toBeCloseTo(-Math.PI / 4); // вправо: хвост влево
    expect(norm(rot(-1, 0))).toBeCloseTo((3 * Math.PI) / 4); // влево: хвост вправо
    for (const m of [comet, meteor]) {
      for (const path of (m === comet ? paths('flyby') : paths('fall')).slice(0, 50)) {
        const f = bodyFrame({ spec: bodySpec(m, path), ageMs: 1500 }, m, flight, 36);
        const a = rot(f.vx, f.vy) - (3 * Math.PI) / 4; // направление хвоста после поворота
        expect(Math.cos(a) * f.vx + Math.sin(a) * f.vy).toBeLessThan(0);
      }
    }
  });
});
