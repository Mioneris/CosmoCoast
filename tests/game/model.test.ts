// Чистые модели игрового слоя (src/game/model, src/game/layout.ts): считаются без Phaser.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import type { Kind } from '../../src/data/types';
import { handOffsetY, pulseScale } from '../../src/game/model/anim';
import { ButtonPress } from '../../src/game/model/button-press';
import { hexToInt, mixColor } from '../../src/game/model/color';
import { fxRecipe, particleCount } from '../../src/game/model/fx-recipes';
import { InputGuard } from '../../src/game/model/input-guard';
import { ParticleBudget, particlesToSpawn, splitGranted } from '../../src/game/model/particle-budget';
import { StarField } from '../../src/game/model/star-field';
import { ToastQueue } from '../../src/game/model/toast-queue';
import { HUD_LAYOUT, MIN_BUTTON_PX, PAUSE_LAYOUT, ZONE, boxesOverlap, hudButtonBoxes } from '../../src/game/layout';
import { HAND_HINT, PULSE, TOAST } from '../../src/game/style';
import { createSeededRng } from '../../src/core/random';

const guardMs = config.input.guardMs;

describe('InputGuard', () => {
  it(`глушит ввод input.guardMs (${guardMs} мс) после закрытия экрана и не раньше`, () => {
    const g = new InputGuard(guardMs);
    expect(g.isBlocked(0)).toBe(false);
    g.arm(1000);
    expect(g.isBlocked(1000)).toBe(true);
    expect(g.isBlocked(1000 + guardMs - 1)).toBe(true);
    expect(g.isBlocked(1000 + guardMs)).toBe(false);
  });

  it('повторный arm продлевает, но не укорачивает окно', () => {
    const g = new InputGuard(guardMs);
    g.arm(1000);
    g.arm(900);
    expect(g.isBlocked(1000 + guardMs - 1)).toBe(true);
    g.arm(1200);
    expect(g.isBlocked(1200 + guardMs - 1)).toBe(true);
  });
});

describe('ButtonPress: кнопка по отпусканию на той же кнопке', () => {
  it('down и up на одной кнопке → срабатывает', () => {
    const b = new ButtonPress<'a' | 'b'>(new InputGuard(guardMs));
    b.down('a', 0);
    expect(b.up('a', 10)).toBe('a');
  });

  it('up на другой кнопке, уход указателя или отпускание мимо → не срабатывает', () => {
    const b = new ButtonPress<'a' | 'b'>(new InputGuard(guardMs));
    b.down('a', 0);
    expect(b.up('b', 10)).toBeNull();
    b.down('a', 0);
    b.out('a');
    expect(b.up('a', 10)).toBeNull();
    b.down('a', 0);
    expect(b.up(null, 10)).toBeNull();
  });

  it('нажатие во время InputGuard не засчитывается, даже если отпустить после окна', () => {
    const guard = new InputGuard(guardMs);
    const b = new ButtonPress<'a'>(guard);
    guard.arm(0);
    b.down('a', 10);
    expect(b.up('a', guardMs + 50)).toBeNull();
    b.down('a', guardMs + 60);
    expect(b.up('a', guardMs + 70)).toBe('a');
  });
});

describe('ToastQueue', () => {
  const timing = { durationMs: TOAST.durationMs, enterMs: TOAST.enterMs, leaveMs: TOAST.leaveMs };

  it('один тост за раз, очередью, каждый durationMs', () => {
    const q = new ToastQueue<string>(timing);
    q.push('a');
    q.push('b');
    expect(q.tick(0)?.item).toBe('a');
    expect(q.pending).toBe(1);
    expect(q.tick(TOAST.durationMs - 1)?.item).toBe('a');
    expect(q.tick(1)?.item).toBe('b');
    expect(q.tick(TOAST.durationMs)).toBeNull();
  });

  it('въезд за enterMs, уход по alpha в последние leaveMs', () => {
    const q = new ToastQueue<string>(timing);
    q.push('a');
    expect(q.tick(0)?.enter).toBe(0);
    expect(q.tick(TOAST.enterMs / 2)?.enter).toBeCloseTo(0.5);
    expect(q.tick(TOAST.enterMs)?.enter).toBe(1);
    const frame = q.tick(TOAST.durationMs - TOAST.enterMs * 1.5 - TOAST.leaveMs / 2);
    expect(frame?.alpha).toBeCloseTo(0.5);
  });
});

describe('пул частиц и правило «вполовину»', () => {
  const limits = config.particles;

  it('помещается — рождается сколько просили', () => {
    expect(particlesToSpawn(20, 0, limits)).toBe(20);
    expect(particlesToSpawn(20, limits.max - 20, limits)).toBe(20);
  });

  it('не помещается — вполовину (ceil), но не больше свободных мест', () => {
    expect(particlesToSpawn(20, limits.max - 15, limits)).toBe(10);
    expect(particlesToSpawn(21, limits.max - 15, limits)).toBe(11);
    expect(particlesToSpawn(20, limits.max - 4, limits)).toBe(4);
    expect(particlesToSpawn(20, limits.max, limits)).toBe(0);
  });

  it('без halfWhenExhausted — сколько влезет', () => {
    expect(particlesToSpawn(20, limits.max - 15, { ...limits, halfWhenExhausted: false })).toBe(15);
  });

  it(`бюджет никогда не превышает particles.max (${limits.max}) на волне 7 тел ★ и сверх неё`, () => {
    const budget = new ParticleBudget(limits);
    const burst = particleCount(fxRecipe('planet', 'rare'));
    for (let i = 0; i < 40; i++) budget.take(burst);
    expect(budget.inUse).toBeLessThanOrEqual(limits.max);
    expect(budget.inUse).toBe(limits.max);
    budget.release(20);
    expect(budget.take(burst)).toBe(Math.ceil(burst / 2));
    expect(budget.inUse).toBeLessThanOrEqual(limits.max);
  });

  it('splitGranted делит выданное пропорционально и без потерь', () => {
    expect(splitGranted([8, 6, 6], 20)).toEqual([8, 6, 6]);
    const half = splitGranted([16, 6, 12], 17);
    expect(half.reduce((a, b) => a + b, 0)).toBe(17);
    expect(splitGranted([3, 3], 0)).toEqual([0, 0]);
  });
});

describe('FX лопания по таблице STYLE', () => {
  const COMMON: Readonly<Record<Kind, number>> = { comet: 16, star: 18, planet: 20, meteor: 16, asteroid: 20, junk: 20, anomaly: 16, ship: 18 };

  it('число частиц обычного тира по типам', () => {
    for (const [kind, n] of Object.entries(COMMON) as [Kind, number][]) {
      if (kind === 'ship') continue;
      expect(particleCount(fxRecipe(kind, 'common')), kind).toBe(n);
    }
  });

  it('корабль ★★: 12 искр, 6 обломков, 12 пылинок = 30 частиц, три кольца, виньетка .10, тряска 4 px / 200 мс', () => {
    const r = fxRecipe('ship', 'legend');
    expect([r.sparks, r.chunks, r.dust]).toEqual([12, 6, 12]);
    expect(particleCount(r)).toBe(30);
    expect(r.rings.map((x) => x.delayMs)).toEqual([0, 80, 160]);
    expect(r.vignette?.alpha).toBe(0.1);
    expect(r.shake).toEqual({ px: 4, ms: 200 });
  });

  it('★: искр ×2, пылинок 12, два кольца (второе через 80 мс), тряска 4 px / 150 мс, виньетка .06', () => {
    const c = fxRecipe('planet', 'common');
    const r = fxRecipe('planet', 'rare');
    expect(r.sparks).toBe(c.sparks * 2);
    expect(r.dust).toBe(12);
    expect(r.rings).toEqual([{ delayMs: 0, color: 'body' }, { delayMs: 80, color: 'rare' }]);
    expect(r.shake).toEqual({ px: 4, ms: 150 });
    expect(r.vignette?.alpha).toBe(0.06);
    expect(particleCount(r)).toBe(34);
  });

  it('у обычных — без тряски и виньетки; кольцо у планеты и аномалии, блик у звезды, штрихи у комет и метеоров', () => {
    for (const kind of Object.keys(COMMON) as Kind[]) {
      const r = fxRecipe(kind, 'common');
      expect(r.shake, kind).toBeNull();
      expect(r.vignette, kind).toBeNull();
    }
    expect(fxRecipe('planet', 'common').rings).toHaveLength(1);
    expect(fxRecipe('anomaly', 'common').rings).toHaveLength(1);
    expect(fxRecipe('star', 'common').sparkle).toBe(true);
    expect(fxRecipe('comet', 'common').streaks).toBe(10);
    expect(fxRecipe('meteor', 'common').streaks).toBe(10);
    expect(fxRecipe('junk', 'common').sparkColor).toBe('metal');
  });

  it('худшая волна сверхновой (7 тел ★) помещается в пул', () => {
    const worst = Math.max(...(['comet', 'star', 'planet', 'asteroid', 'meteor', 'junk', 'anomaly'] as Kind[]).map((k) => particleCount(fxRecipe(k, 'rare'))));
    expect(worst * config.flight.maxBodies).toBeLessThanOrEqual(config.particles.max);
  });
});

describe('раскладка HUD (STYLE «UI»)', () => {
  const boxes = hudButtonBoxes();

  it('кнопки внутри зоны и не меньше 64', () => {
    for (const [id, b] of Object.entries(boxes)) {
      expect(b.x, id).toBeGreaterThanOrEqual(0);
      expect(b.y, id).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, id).toBeLessThanOrEqual(ZONE.width);
      expect(b.y + b.height, id).toBeLessThanOrEqual(ZONE.height);
      // полоска (зона 340×40) и «×2» (176×56, размер задан STYLE «UI») меньше 64 по построению
      if (id !== 'jumpBar' && id !== 'double') expect(Math.min(b.width, b.height), id).toBeGreaterThanOrEqual(MIN_BUTTON_PX);
    }
  });

  it('кнопки не пересекаются', () => {
    const list = Object.entries(boxes);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, ba] = list[i] ?? ['', boxes.pause];
        const [b, bb] = list[j] ?? ['', boxes.pause];
        expect(boxesOverlap(ba, bb), `${a} × ${b}`).toBe(false);
      }
    }
  });

  it('позиции по STYLE: пыль y=56, пауза (62,56), звук (478,56), полоска y=124 340×14, чип 24..176 × 146..182, низ y=850', () => {
    expect(HUD_LAYOUT.dust).toMatchObject({ cy: 56, width: 190, height: 56 });
    expect([boxes.pause.x + 32, boxes.pause.y + 32]).toEqual([62, 56]);
    expect([boxes.sound.x + 32, boxes.sound.y + 32]).toEqual([478, 56]);
    expect(HUD_LAYOUT.jumpBar).toMatchObject({ cy: 124, width: 340, height: 14 });
    const chip = HUD_LAYOUT.sectorChip;
    expect([chip.x, chip.x + chip.width, chip.y, chip.y + chip.height]).toEqual([24, 176, 146, 182]);
    expect([HUD_LAYOUT.atlas.cx, HUD_LAYOUT.discovery.cx, HUD_LAYOUT.themes.cx]).toEqual([100, 270, 440]);
    expect(HUD_LAYOUT.toast.cy).toBe(258);
    expect(PAUSE_LAYOUT.resume).toMatchObject({ width: 360, height: 80 });
  });

  it('тост (230..286) не перекрывает кнопки HUD', () => {
    const t = HUD_LAYOUT.toast;
    const toast = { x: t.cx - t.maxWidth / 2, y: t.cy - t.height / 2, width: t.maxWidth, height: t.height };
    expect(toast.y).toBe(230);
    for (const [id, b] of Object.entries(boxes)) expect(boxesOverlap(toast, b), id).toBe(false);
  });

  it('конечные точки тел не заходят под кнопки сверху и снизу (зона endZone)', () => {
    const z = config.flight.endZone;
    expect(z.yMin).toBeGreaterThan(boxes.jumpBar.y + boxes.jumpBar.height);
    expect(z.yMax).toBeLessThan(boxes.atlas.y);
  });
});

describe('анимации и цвета', () => {
  it('пульс: 1→1.1→1 за 0.9 с, pulseCount раз, потом 1', () => {
    const n = config.onboarding.hints.pulseCount;
    expect(pulseScale(0, n)).toBe(1);
    expect(pulseScale(PULSE.periodMs / 2, n)).toBeCloseTo(1 + PULSE.amplitude);
    expect(pulseScale(PULSE.periodMs * (n - 0.5), n)).toBeCloseTo(1 + PULSE.amplitude);
    expect(pulseScale(PULSE.periodMs * n, n)).toBe(1);
  });

  it('пульс без счёта (кнопка «Атлас» до открытия атласа) не кончается', () => {
    expect(pulseScale(PULSE.periodMs * 1000.5, Number.POSITIVE_INFINITY)).toBeCloseTo(1 + PULSE.amplitude);
  });

  it('рука качается в пределах ±12 px', () => {
    for (let t = 0; t < 3000; t += 37) expect(Math.abs(handOffsetY(t))).toBeLessThanOrEqual(HAND_HINT.swingPx + 1e-9);
  });

  it('искры: цвет тела + белый 30%', () => {
    expect(hexToInt('#FF0000')).toBe(0xff0000);
    expect(mixColor(0x000000, 0xffffff, 0.3)).toBe(0x4d4d4d);
    expect(mixColor(0x102030, 0x102030, 0.5)).toBe(0x102030);
  });
});

describe('фоновые звёзды', () => {
  const layers = config.backgroundStars.map((l) => ({ count: l.count, speedFactor: l.speedFactor }));
  const rng = createSeededRng(3);
  const view = { x: -100, y: 0, width: 740, height: 960 };
  const make = () =>
    new StarField(layers, {
      vanish: config.flight.vanishPoint,
      positionExponent: config.flight.positionExponent,
      bodyLifeSec: 5,
      respawnZ: 0.1,
      random: () => rng.next(),
    });

  it('98 звёзд в 3 слоях, число не меняется, все в видимой области', () => {
    const field = make();
    field.fit(view);
    expect(field.stars).toHaveLength(98);
    for (let i = 0; i < 2000; i++) field.update(16, view);
    expect(field.stars).toHaveLength(98);
    for (const s of field.stars) {
      expect(s.x).toBeGreaterThanOrEqual(view.x);
      expect(s.x).toBeLessThanOrEqual(view.x + view.width);
    }
  });

  it('ближний слой летит быстрее дальнего (параллакс), вылетевшая звезда возрождается у V', () => {
    const field = make();
    field.fit(view);
    const near = field.stars.find((s) => s.layer === 2);
    const far = field.stars.find((s) => s.layer === 0);
    if (!near || !far) throw new Error('нет слоёв');
    near.z = 0.2;
    far.z = 0.2;
    field.update(100, view);
    expect(near.z - 0.2).toBeGreaterThan(far.z - 0.2);
    near.z = 5;
    field.update(16, view);
    expect(near.z).toBeLessThanOrEqual(0.1);
  });
});
