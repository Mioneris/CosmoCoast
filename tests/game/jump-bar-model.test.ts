// Полоска «до прыжка», вариант F: заливка, звёзды, мигание (docs/STYLE.md, «Полоска «до прыжка»»).
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { barOverlay, blinkAlpha, blinkRuns, fillAt, haloRects, starFrame, starPlans, starsWanted } from '../../src/game/model/jump-bar-model';

const bar = config.jump.bar;

describe('заливка', () => {
  it('доезжает за fillStepMs с ease-out: в начале from, в конце to, посередине больше половины', () => {
    expect(fillAt(0.2, 0.4, 0, bar.fillStepMs)).toBeCloseTo(0.2);
    expect(fillAt(0.2, 0.4, bar.fillStepMs, bar.fillStepMs)).toBeCloseTo(0.4);
    expect(fillAt(0.2, 0.4, bar.fillStepMs * 3, bar.fillStepMs)).toBeCloseTo(0.4);
    expect(fillAt(0.2, 0.4, bar.fillStepMs / 2, bar.fillStepMs)).toBeGreaterThan(0.3);
  });
});

describe('звёзды', () => {
  it('3 звезды с размерами 18/13/10 и задержками 0/60/120; подъём и снос в пределах конфига', () => {
    for (const r of [0, 0.5, 1]) {
      const plans = starPlans(bar, () => r);
      expect(plans.map((p) => p.size)).toEqual([18, 13, 10]);
      expect(plans.map((p) => p.delayMs)).toEqual([0, 60, 120]);
      for (const p of plans) {
        expect(p.risePx).toBeGreaterThanOrEqual(bar.starRisePx[0] ?? 0);
        expect(p.risePx).toBeLessThanOrEqual(bar.starRisePx[1] ?? 0);
        expect(Math.abs(p.driftPx)).toBeLessThanOrEqual(bar.starDriftPx);
      }
    }
  });

  it('рождаются только при росте полоски и пока пул занят не больше starPoolGuard', () => {
    expect(starsWanted(10, 11, 0, bar)).toBe(3);
    expect(starsWanted(11, 11, 0, bar)).toBe(0);
    expect(starsWanted(60, 0, 0, bar)).toBe(0);
    expect(starsWanted(10, 11, bar.starPoolGuard, bar)).toBe(3);
    expect(starsWanted(10, 11, bar.starPoolGuard + 1, bar)).toBe(0);
  });

  it('кадр: до задержки не виден; потом подъём вверх, поворот 0→60°, α 1→0; к концу жизни завершена', () => {
    const star = { size: 18, delayMs: 60, risePx: 20, driftPx: -8 };
    expect(starFrame(star, 59, bar.starLifeMs).visible).toBe(false);
    const start = starFrame(star, 60, bar.starLifeMs);
    expect(start.visible).toBe(true);
    expect(start.dx).toBeCloseTo(0);
    expect(start.dy).toBeCloseTo(0);
    expect(start.rotation).toBe(0);
    expect(start.alpha).toBe(1);
    const mid = starFrame(star, 60 + bar.starLifeMs / 2, bar.starLifeMs);
    expect(mid.dy).toBeCloseTo(-10);
    expect(mid.dx).toBeCloseTo(-4);
    expect(mid.alpha).toBeCloseTo(0.5);
    expect(mid.rotation).toBeCloseTo((30 * Math.PI) / 180);
    const end = starFrame(star, 60 + bar.starLifeMs, bar.starLifeMs);
    expect(end.finished).toBe(true);
    expect(end.visible).toBe(false);
  });
});

describe('мигание полной полоски', () => {
  it('α 0↔1 по синусу: старт с 0, пик на половине периода, снова 0 через период', () => {
    const period = bar.blinkPeriodSec * 1000;
    expect(blinkAlpha(0, bar.blinkPeriodSec)).toBeCloseTo(0);
    expect(blinkAlpha(period / 2, bar.blinkPeriodSec)).toBeCloseTo(1);
    expect(blinkAlpha(period, bar.blinkPeriodSec)).toBeCloseTo(0);
    for (let t = 0; t <= 3 * period; t += 37) {
      const a = blinkAlpha(t, bar.blinkPeriodSec);
      expect(a).toBeGreaterThanOrEqual(-1e-9);
      expect(a).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('полная — накладка и ореол по мигалке; не полная — гаснут за fadeOutMs с прежнего α', () => {
    expect(barOverlay(true, 500, 0, 0, bar)).toEqual({ visible: true, alpha: blinkAlpha(500, bar.blinkPeriodSec) });
    expect(barOverlay(false, 0, 0, 0.8, bar).alpha).toBeCloseTo(0.8);
    expect(barOverlay(false, 0, bar.fadeOutMs / 2, 0.8, bar).alpha).toBeCloseTo(0.4);
    expect(barOverlay(false, 0, bar.fadeOutMs, 0.8, bar)).toEqual({ visible: false, alpha: 0 });
    expect(barOverlay(false, 0, 10_000, 0.8, bar).visible).toBe(false);
  });

  it('стоит на паузе, под экраном, под оверлеем прыжка и под рекламой', () => {
    const run = { gamePaused: false, covered: false, overlayOpen: false, adBusy: false };
    expect(blinkRuns(run)).toBe(true);
    for (const key of Object.keys(run) as (keyof typeof run)[]) expect(blinkRuns({ ...run, [key]: true })).toBe(false);
  });

  it('ореол: три таблетки с отступами 14/9/5; не заходит на чип сектора (y ≥ 146) и в тулбар сверху', () => {
    const geom = { cx: 270, cy: 124, width: 340, height: 14 };
    const rects = haloRects(geom, bar);
    expect(rects.map((r) => r.width)).toEqual([368, 358, 350]);
    expect(rects.map((r) => r.height)).toEqual([42, 32, 24]);
    expect(rects.map((r) => r.radius)).toEqual([21, 16, 12]);
    expect(rects.map((r) => r.alpha)).toEqual([...bar.haloAlpha]);
    for (const r of rects) expect(r.y + r.height).toBeLessThan(146);
    expect(Math.min(...rects.map((r) => r.y))).toBe(103);
  });
});
