// Общее для боковых траекторий: линейная интерполяция и fade у края (config.flight.patterns.edgeFadeMs).
import type { Point } from '../../../data/types';

export const lerpPoint = (a: Point, b: Point, u: number): Point => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });

/** Множитель alpha: нарастает на входе и гаснет на выходе за edgeFadeMs от краёв жизни тела. */
export function edgeFade(u: number, lifeSec: number, edgeFadeMs: number): number {
  const fadeU = edgeFadeMs / (lifeSec * 1000);
  if (!(fadeU > 0)) return 1;
  return Math.max(0, Math.min(1, u / fadeU, (1 - u) / fadeU));
}
