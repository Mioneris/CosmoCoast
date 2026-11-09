// drift: астероид, мусор. Поперёк экрана, вход по y в полосе, подъём или спуск ≤ rise, z фиксирован.
// Кувырок — BodySpec.rotationDegPerSec (диапазон patterns.drift.tumbleDegPerSec, см. body-params).
// Выход по y также остаётся в полосе: rise выбирается первым, вход сужается на его величину.
import type { Config } from '../../../data/types';
import type { Rng } from '../../ports';
import { randomSign, uniform } from '../../random';
import { alphaAt, scaleAt } from '../depth';
import { lateralEdges, type VisibleArea } from '../visible';
import { edgeFade, lerpPoint } from './shared';
import type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];
type DriftPath = Extract<PathParams, { pattern: 'drift' }>;

export function planDrift(rng: Rng, flight: Flight, view: VisibleArea): DriftPath {
  const cfg = flight.patterns.drift;
  const rise = uniform(rng, -cfg.rise.max, cfg.rise.max);
  const y0 = uniform(rng, cfg.y.min + Math.max(0, -rise), cfg.y.max - Math.max(0, rise));
  const edge = lateralEdges(flight.patterns, cfg.edgeX, view);
  const [xa, xb] = randomSign(rng) > 0 ? [edge.left, edge.right] : [edge.right, edge.left];
  return {
    pattern: 'drift',
    z: uniform(rng, cfg.z.min, cfg.z.max),
    from: { x: xa, y: y0 },
    to: { x: xb, y: y0 + rise },
  };
}

export function frameDrift(path: DriftPath, u: number, lifeSec: number, flight: Flight): PathFrame {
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
