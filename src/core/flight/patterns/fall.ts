// fall: метеор. Сверху (startY, x) вниз до endY под углом angleDeg к вертикали, влево или вправо; z фиксирован.
import type { Config } from '../../../data/types';
import type { Rng } from '../../ports';
import { randomSign, uniform } from '../../random';
import { alphaAt, scaleAt } from '../depth';
import { edgeFade, lerpPoint } from './shared';
import type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];
type FallPath = Extract<PathParams, { pattern: 'fall' }>;

export function planFall(rng: Rng, flight: Flight): FallPath {
  const cfg = flight.patterns.fall;
  const x = uniform(rng, cfg.x.min, cfg.x.max);
  const angle = (randomSign(rng) * uniform(rng, cfg.angleDeg.min, cfg.angleDeg.max) * Math.PI) / 180;
  return {
    pattern: 'fall',
    z: uniform(rng, cfg.z.min, cfg.z.max),
    from: { x, y: cfg.startY },
    to: { x: x + (cfg.endY - cfg.startY) * Math.tan(angle), y: cfg.endY },
  };
}

export function frameFall(path: FallPath, u: number, lifeSec: number, flight: Flight): PathFrame {
  const p = lerpPoint(path.from, path.to, Math.max(0, Math.min(1, u)));
  return {
    x: p.x,
    y: p.y,
    z: path.z,
    scale: scaleAt(path.z, flight.scale),
    alpha: alphaAt(path.z, flight.alpha) * edgeFade(u, lifeSec, flight.patterns.edgeFadeMs),
    vx: path.to.x - path.from.x,
    vy: path.to.y - path.from.y,
  };
}
