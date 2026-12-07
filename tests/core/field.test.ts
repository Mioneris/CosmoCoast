// Поле полёта (Ф26): числа портрета и ландшафта, перенос летящих тел при смене раскладки.
import { describe, expect, it } from 'vitest';
import { applyField, landscapeField, portraitField } from '../../src/core/flight/field';
import { isInEndZone } from '../../src/core/flight/end-point';
import type { VisibleArea } from '../../src/core/flight/visible';
import { config, makeCore, must, ofType, saveJson, speciesUpTo, tickUntil } from './helpers';

const { flight } = config;
const portrait = portraitField(flight, config.onboarding.firstBody);
const viewFor = (w: number): VisibleArea => ({ left: -100, right: w + 100, top: 0, bottom: 540 });

describe('поля', () => {
  it('портрет повторяет config.flight', () => {
    const applied = applyField(flight, portrait);
    expect(applied).toEqual(flight);
  });

  it('ландшафт: V в центре зоны, конечные точки в полосе y 190..315 и вне «×2»', () => {
    for (const w of [702, 800, 960, 1170, 1260]) {
      const field = landscapeField(flight, w);
      expect(field.vanishPoint).toEqual({ x: w / 2, y: 255 });
      const half = Math.min(330, w / 2 - 130);
      expect(field.endZone.xMin).toBe(w / 2 - half);
      expect(field.endZone.xMax).toBe(w / 2 + half);
      expect(isInEndZone({ x: w - 100, y: 200 }, field.endZone)).toBe(false);
      expect(isInEndZone({ x: w / 2, y: 250 }, field.endZone)).toBe(true);
      expect(field.firstBody).toEqual(field.vanishPoint);
    }
  });
});

describe('смена раскладки', () => {
  const setup = (save: string | null = null) => {
    const core = makeCore(save, 5);
    const vp = viewFor(540);
    core.setVisibleArea({ ...vp, left: 0, right: 540, top: 0, bottom: 960 });
    return core;
  };

  it('летящие тела не пропадают, id и жизнь те же, точки в полосе нового поля', () => {
    const core = setup(saveJson({ species: speciesUpTo(5) }));
    tickUntil(core, () => core.frames().length >= 3, 50, 60_000);
    const before = core.frames();
    const specsBefore = core.bodySpecs();
    const w = 960;
    core.setField(landscapeField(flight, w), viewFor(w));
    const after = core.frames();
    expect(after.map((f) => f.id).sort()).toEqual(before.map((f) => f.id).sort());
    for (const spec of core.bodySpecs()) {
      const old = must(specsBefore.find((s) => s.id === spec.id));
      expect(spec.lifeSec).toBe(old.lifeSec);
      expect(spec.speciesId).toBe(old.speciesId);
    }
    for (const f of after) {
      expect(Number.isFinite(f.x) && Number.isFinite(f.y)).toBe(true);
      expect(f.y).toBeGreaterThan(-100);
      expect(f.y).toBeLessThan(650);
    }
  });

  it('туда и обратно depth-тела возвращаются на место', () => {
    const core = setup(saveJson({ species: speciesUpTo(1) }));
    tickUntil(core, () => core.bodySpecs().some((b) => b.path.pattern === 'depth' && !b.pinned), 50, 60_000);
    const id = must(core.bodySpecs().find((b) => b.path.pattern === 'depth' && !b.pinned)).id;
    const start = must(core.frames().find((f) => f.id === id));
    core.setField(landscapeField(flight, 960), viewFor(960));
    core.setField(portrait, { left: 0, right: 540, top: 0, bottom: 960 });
    const end = must(core.frames().find((f) => f.id === id));
    expect(end.x).toBeCloseTo(start.x, 6);
    expect(end.y).toBeCloseTo(start.y, 6);
  });

  it('первое тело (pinned) уходит в точку первого тела ландшафта и остаётся тапабельным', () => {
    const core = setup();
    const spawned = must(ofType(core.tick(16), 'BodySpawned')[0]).body;
    expect(spawned.pinned).toBe(true);
    const field = landscapeField(flight, 800);
    core.setField(field, viewFor(800));
    const frame = must(core.frames()[0]);
    expect(frame.x).toBe(field.firstBody.x);
    expect(frame.y).toBe(field.firstBody.y);
    expect(ofType(core.tap(frame.x, frame.y), 'BodyPopped')).toHaveLength(1);
  });

  it('тело «Новый вид» переживает два поворота и лопается карточкой', () => {
    const core = setup(saveJson({ species: { 'planet-rock': 1 }, discoveryPending: true }));
    tickUntil(core, (ev) => ofType(ev, 'BodySpawned').some((e) => e.body.forced === 'discovery'), 50, 120_000);
    const id = must(core.bodySpecs().find((b) => b.forced === 'discovery')).id;
    core.setField(landscapeField(flight, 1260), viewFor(1260));
    expect(core.status().discoveryFlying).toBe(true);
    core.setField(portrait, { left: 0, right: 540, top: 0, bottom: 960 });
    expect(core.status().discoveryFlying).toBe(true);
    const f = must(core.frames().find((x) => x.id === id));
    expect(ofType(core.tap(f.x, f.y), 'BodyPopped').map((e) => e.id)).toEqual([id]);
  });

  it('новые тела после смены раскладки бросаются по полю ландшафта', () => {
    const core = setup(saveJson({ species: speciesUpTo(1) }));
    const w = 960;
    core.setField(landscapeField(flight, w), viewFor(w));
    let n = 0;
    for (let t = 0; t < 120_000 && n < 6; t += 50) {
      for (const e of ofType(core.tick(50), 'BodySpawned')) {
        n += 1;
        if (e.body.path.pattern === 'depth') {
          expect(e.body.path.end.y).toBeGreaterThanOrEqual(190);
          expect(e.body.path.end.y).toBeLessThanOrEqual(315);
        }
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});
