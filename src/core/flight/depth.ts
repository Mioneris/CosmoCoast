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

/** Скорость круиза c = (1 − P)/(1 − T) в долях пути на долю жизни. */
function cruiseRate(motion: Config['flight']['depthMotion']): number {
  return (1 - motion.burstPathShare) / (1 - motion.burstTimeShare);
}

/**
 * Доля пути s(u) тела «из глубины» (spec «Траектории», «Стык без толчка», Ф17б): T = burstTimeShare, P = burstPathShare,
 * c = (1 − P)/(1 − T). При u ≤ T: s = c·u + (P − c·T)·(1 − (1 − u/T)²) — рывок с замедлением до скорости круиза;
 * при u > T: s = P + c·(u − T). u > 1 продолжает круиз с тем же наклоном (вид дотягивает пролёт).
 */
export function depthShare(u: number, motion: Config['flight']['depthMotion']): number {
  const { burstTimeShare: tb, burstPathShare: sb } = motion;
  const c = cruiseRate(motion);
  const t = Math.max(0, u);
  if (t <= tb) return c * t + (sb - c * tb) * (1 - (1 - t / tb) ** 2);
  return sb + c * (t - tb);
}

/** Скорость ds/du: на старте c + 2(P − c·T)/T, линейно падает до c на u = T, дальше постоянна (c). */
export function depthShareRate(u: number, motion: Config['flight']['depthMotion']): number {
  const { burstTimeShare: tb, burstPathShare: sb } = motion;
  const c = cruiseRate(motion);
  const t = Math.max(0, u);
  return t <= tb ? c + (2 * (sb - c * tb) * (1 - t / tb)) / tb : c;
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
