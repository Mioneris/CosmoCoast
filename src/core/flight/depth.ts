// Формулы глубины (docs/STYLE.md, «Холст и глубина z»; числа — config.flight):
//   P = V + (E − V) · s(u),  s — доля пути по времени жизни u (рывок, затем круиз; depthShare)
//   z = s^(1/positionExponent) — глубина для масштаба, прозрачности, хит-теста и порядка отрисовки
//   scale(z) = base + gain · z^exponent
//   alpha(z) = base + gain · smoothstep(0, smoothstepTo, z)
import type { Config, Point } from '../../data/types';

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Доля пути от точки схода к конечной точке. */
export function pathShare(z: number, exponent: number): number {
  return Math.max(0, z) ** exponent;
}

/**
 * Доля пути s(u) тела «из глубины» (spec «Траектории», Ф17): за burstTimeShare жизни — burstPathShare пути с
 * квадратичным замедлением, дальше линейно до 1. u > 1 продолжает круиз с тем же наклоном (вид дотягивает пролёт).
 */
export function depthShare(u: number, motion: Config['flight']['depthMotion']): number {
  const { burstTimeShare: tb, burstPathShare: sb } = motion;
  const t = Math.max(0, u);
  if (t <= tb) return sb * (1 - (1 - t / tb) ** 2);
  return sb + ((1 - sb) * (t - tb)) / (1 - tb);
}

/** Скорость ds/du: на старте 2·sb/tb, в круизе (1−sb)/(1−tb). */
export function depthShareRate(u: number, motion: Config['flight']['depthMotion']): number {
  const { burstTimeShare: tb, burstPathShare: sb } = motion;
  const t = Math.max(0, u);
  return t <= tb ? (2 * sb * (1 - t / tb)) / tb : (1 - sb) / (1 - tb);
}

/** Глубина z по доле пути s: обратная к pathShare (s = z^positionExponent). */
export function depthFromShare(s: number, exponent: number): number {
  return Math.max(0, s) ** (1 / exponent);
}

/** Точка пути по доле s. */
export function pointAtShare(s: number, vanish: Point, end: Point): Point {
  return { x: vanish.x + (end.x - vanish.x) * s, y: vanish.y + (end.y - vanish.y) * s };
}

export function positionAt(z: number, vanish: Point, end: Point, exponent: number): Point {
  const k = pathShare(z, exponent);
  return { x: vanish.x + (end.x - vanish.x) * k, y: vanish.y + (end.y - vanish.y) * k };
}

export function scaleAt(z: number, scale: Config['flight']['scale']): number {
  return scale.base + scale.gain * Math.max(0, z) ** scale.exponent;
}

export function alphaAt(z: number, alpha: Config['flight']['alpha']): number {
  return alpha.base + alpha.gain * smoothstep(0, alpha.smoothstepTo, z);
}
