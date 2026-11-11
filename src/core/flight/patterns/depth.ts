// depth: планета, звезда, аномалия, корабль. S — случайная точка в эллипсе вокруг текущей V, E — как раньше.
import type { Config, Point } from '../../../data/types';
import type { Rng } from '../../ports';
import { alphaAt, depthFromShare, depthShare, depthShareRate, pointAtShare, scaleAt } from '../depth';
import { pickEndPoint } from '../end-point';
import type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];
type DepthPath = Extract<PathParams, { pattern: 'depth' }>;

/** Равномерная точка в эллипсе rx × ry вокруг V. */
export function pickOrigin(rng: Rng, vanish: Point, ellipse: Flight['patterns']['depth']['originEllipse']): Point {
  const r = Math.sqrt(rng.next());
  const a = rng.next() * Math.PI * 2;
  return { x: vanish.x + Math.cos(a) * r * ellipse.rx, y: vanish.y + Math.sin(a) * r * ellipse.ry };
}

export function planDepth(rng: Rng, flight: Flight, vanish: Point): DepthPath {
  return {
    pattern: 'depth',
    start: pickOrigin(rng, vanish, flight.patterns.depth.originEllipse),
    end: pickEndPoint(rng, flight.endZone),
  };
}

/** u > 1 допустимо: вид дотягивает пролёт за край. P — по доле пути s(u), z = s^(1/exponent). */
export function frameDepth(path: DepthPath, u: number, flight: Flight): PathFrame {
  const s = depthShare(u, flight.depthMotion);
  const z = depthFromShare(s, flight.positionExponent);
  const p = pointAtShare(s, path.start, path.end);
  const rate = depthShareRate(u, flight.depthMotion);
  return {
    x: p.x,
    y: p.y,
    z,
    scale: scaleAt(z, flight.scale),
    alpha: alphaAt(z, flight.alpha),
    vx: (path.end.x - path.start.x) * rate,
    vy: (path.end.y - path.start.y) * rate,
  };
}
