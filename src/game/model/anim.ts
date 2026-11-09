// Небольшие функции анимации от времени (без Phaser), чтобы проверять их тестами.
import { HAND_HINT, PULSE } from '../style';

/** Пульс подсказки: scale 1→1+amp→1 за periodMs, count раз; потом 1. */
export function pulseScale(elapsedMs: number, count: number, periodMs: number = PULSE.periodMs, amplitude: number = PULSE.amplitude): number {
  if (elapsedMs < 0 || elapsedMs >= count * periodMs) return 1;
  const phase = (elapsedMs % periodMs) / periodMs;
  return 1 + amplitude * Math.sin(Math.PI * phase);
}

/** Качание руки-подсказки по Y: ±swingPx. */
export function handOffsetY(elapsedMs: number): number {
  return HAND_HINT.swingPx * Math.sin((2 * Math.PI * elapsedMs) / HAND_HINT.swingPeriodMs);
}

/** Кольцевая рябь: доля 0..1 текущего круга. */
export function rippleProgress(elapsedMs: number): number {
  return (Math.max(0, elapsedMs) % HAND_HINT.rippleMs) / HAND_HINT.rippleMs;
}

export const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
export const easeInQuad = (t: number): number => t * t;
export const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
