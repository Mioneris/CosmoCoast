// Полоска «до прыжка», вариант F (docs/STYLE.md, «Полоска «до прыжка»»; config.json → jump.bar):
// заливка доезжает за fillStepMs, звёзды с переднего края при росте, мигание полной. Чистые функции без Phaser.
import type { JumpBarConfig } from '../../data/types';
import { clamp01, easeOutCubic } from './anim';

const DEG = Math.PI / 180;
/** Поворот звезды за жизнь: 0 → 60°. */
const STAR_SPIN_RAD = 60 * DEG;

/** Заливка при переходе from → to: доезжает за fillStepMs с ease-out. */
export function fillAt(from: number, to: number, elapsedMs: number, stepMs: number): number {
  if (stepMs <= 0) return to;
  return from + (to - from) * easeOutCubic(clamp01(elapsedMs / stepMs));
}

export interface StarPlan {
  readonly size: number;
  readonly delayMs: number;
  /** Подъём вверх, px (положительный). */
  readonly risePx: number;
  /** Снос по x, px (со знаком). */
  readonly driftPx: number;
}

/** Звёзды одного лопания, пока полоска растёт: starsPerPop штук с размерами и задержками из конфига. */
export function starPlans(cfg: JumpBarConfig, rng: () => number): StarPlan[] {
  const [riseMin = 0, riseMax = riseMin] = cfg.starRisePx;
  return Array.from({ length: cfg.starsPerPop }, (_, i) => ({
    size: cfg.starSizes[i] ?? cfg.starSizes[cfg.starSizes.length - 1] ?? 10,
    delayMs: cfg.starDelayMs[i] ?? 0,
    risePx: riseMin + (riseMax - riseMin) * rng(),
    driftPx: (rng() * 2 - 1) * cfg.starDriftPx,
  }));
}

/**
 * Сколько звёзд родить: только когда полоска выросла, не при пустом/полном шаге, и пока в пуле занято не больше
 * starPoolGuard (пул принадлежит лопанию). Остальное — решение пула (ParticleBudget.take).
 */
export function starsWanted(progressBefore: number, progressAfter: number, poolInUse: number, cfg: JumpBarConfig): number {
  if (progressAfter <= progressBefore) return 0;
  if (poolInUse > cfg.starPoolGuard) return 0;
  return cfg.starsPerPop;
}

export interface StarFrame {
  readonly visible: boolean;
  /** Смещение от точки рождения, px. */
  readonly dx: number;
  readonly dy: number;
  readonly rotation: number;
  readonly alpha: number;
  readonly finished: boolean;
}

/** Кадр звезды: линейный подъём и снос, поворот 0→60°, α 1→0, до задержки не видна. */
export function starFrame(star: StarPlan, ageMs: number, lifeMs: number): StarFrame {
  const t = (ageMs - star.delayMs) / lifeMs;
  if (t < 0) return { visible: false, dx: 0, dy: 0, rotation: 0, alpha: 0, finished: false };
  const k = clamp01(t);
  return { visible: t < 1, dx: star.driftPx * k + 0, dy: -star.risePx * k + 0, rotation: STAR_SPIN_RAD * k, alpha: 1 - k, finished: t >= 1 };
}

/** Множитель мигания 0↔1 по синусу (Sine.easeInOut, yoyo), старт с 0, период periodSec. */
export function blinkAlpha(runMs: number, periodSec: number): number {
  const phase = (runMs / 1000 / periodSec) * 2 * Math.PI;
  return 0.5 - 0.5 * Math.cos(phase);
}

export interface BarOverlay {
  /** Накладка blinkColor и ореол рисуются. */
  readonly visible: boolean;
  /** Итоговый множитель α накладки и ореола. */
  readonly alpha: number;
}

/**
 * Накладка и ореол: пока полоска полная — мигают (blinkMs — время, идущее только когда игра на ходу);
 * когда перестала быть полной — гаснут за fadeOutMs с того α, что был.
 */
export function barOverlay(full: boolean, blinkMs: number, sinceNotFullMs: number, fadeFromAlpha: number, cfg: JumpBarConfig): BarOverlay {
  if (full) return { visible: true, alpha: blinkAlpha(blinkMs, cfg.blinkPeriodSec) };
  const left = 1 - clamp01(sinceNotFullMs / cfg.fadeOutMs);
  const alpha = fadeFromAlpha * left;
  return { visible: alpha > 0, alpha };
}

/** Мигание стоит: пауза игры, оверлей прыжка, атлас, «Темы», реклама (решено Claude 10.11 по вопросу 4 «Стиля»). */
export function blinkRuns(state: { readonly gamePaused: boolean; readonly covered: boolean; readonly overlayOpen: boolean; readonly adBusy: boolean }): boolean {
  return !state.gamePaused && !state.covered && !state.overlayOpen && !state.adBusy;
}

/** Геометрия ореола: три «таблетки» вокруг полоски. */
export interface HaloRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly alpha: number;
}

export function haloRects(bar: { readonly cx: number; readonly cy: number; readonly width: number; readonly height: number }, cfg: JumpBarConfig): HaloRect[] {
  return cfg.haloOffsets.map((off, i) => {
    const width = bar.width + 2 * off;
    const height = bar.height + 2 * off;
    return { x: bar.cx - width / 2, y: bar.cy - height / 2, width, height, radius: height / 2, alpha: cfg.haloAlpha[i] ?? 0 };
  });
}
