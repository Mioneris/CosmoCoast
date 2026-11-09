// Формулы глубины (docs/STYLE.md, «Холст и глубина z»; числа — config.flight):
//   P(z) = V + (E − V) · z^positionExponent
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
