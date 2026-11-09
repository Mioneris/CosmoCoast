// flyby: комета. Из-за края к противоположному по дуге с прогибом sag, z фиксирован.
// Дуга: y(u) = lerp(y0, y1, u) + sag · 4u(1−u). Вход и выход по y сужены на |sag| в сторону прогиба,
// поэтому вся дуга остаётся в полосе y (не заходит под верхние и нижние кнопки; допущение Ф6б).
import type { Config } from '../../../data/types';
import type { Rng } from '../../ports';
import { randomSign, uniform } from '../../random';
import { alphaAt, scaleAt } from '../depth';
import { edgeFade, lerpPoint } from './shared';
import type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];
type FlybyPath = Extract<PathParams, { pattern: 'flyby' }>;

export function planFlyby(rng: Rng, flight: Flight): FlybyPath {
  const cfg = flight.patterns.flyby;
  const dir = randomSign(rng);
  const sag = randomSign(rng) * uniform(rng, cfg.sag.min, cfg.sag.max);
  const lo = cfg.y.min + (sag < 0 ? -sag : 0);
  const hi = cfg.y.max - (sag > 0 ? sag : 0);
  const [xa, xb] = dir > 0 ? [cfg.edgeX.left, cfg.edgeX.right] : [cfg.edgeX.right, cfg.edgeX.left];
  return {
    pattern: 'flyby',
    z: uniform(rng, cfg.z.min, cfg.z.max),
    from: { x: xa, y: uniform(rng, lo, hi) },
    to: { x: xb, y: uniform(rng, lo, hi) },
    sag,
  };
}

export function frameFlyby(path: FlybyPath, u: number, lifeSec: number, flight: Flight): PathFrame {
  const k = Math.max(0, Math.min(1, u));
  const p = lerpPoint(path.from, path.to, k);
  const arc = 4 * k * (1 - k);
  return {
    x: p.x,
    y: p.y + path.sag * arc,
    z: path.z,
    scale: scaleAt(path.z, flight.scale),
    alpha: alphaAt(path.z, flight.alpha) * edgeFade(u, lifeSec, flight.patterns.edgeFadeMs),
    vx: path.to.x - path.from.x,
    vy: path.to.y - path.from.y + path.sag * 4 * (1 - 2 * k),
  };
}
