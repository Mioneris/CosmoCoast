// flyby: комета. Из-за края к противоположному по дуге с прогибом sag, z фиксирован.
// Дуга: y(u) = lerp(y0, y1, u) + sag · 4u(1−u). Вход и выход по y сужены на |sag| в сторону прогиба,
// поэтому вся дуга остаётся в полосе y (не заходит под верхние и нижние кнопки; допущение Ф6б).
import type { Config, Point } from '../../../data/types';
import type { Rng } from '../../ports';
import { randomSign, uniform } from '../../random';
import { alphaAt, scaleAt } from '../depth';
import { lateralEdges, type VisibleArea } from '../visible';
import { edgeFade, lerpPoint } from './shared';
import type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];
type FlybyPath = Extract<PathParams, { pattern: 'flyby' }>;

const ARC_NODES = 33;

const arcPoint = (from: Point, to: Point, sag: number, k: number): Point => {
  const p = lerpPoint(from, to, k);
  return { x: p.x, y: p.y + sag * 4 * k * (1 - k) };
};

/** Длина дуги и таблица долей длины по узлам k: жизнь = длина / скорость, скорость по дуге ровная. */
export function measureArc(from: Point, to: Point, sag: number): { length: number; arc: number[] } {
  const cum = [0];
  let prev = from;
  for (let i = 1; i < ARC_NODES; i++) {
    const cur = arcPoint(from, to, sag, i / (ARC_NODES - 1));
    cum.push((cum[i - 1] ?? 0) + Math.hypot(cur.x - prev.x, cur.y - prev.y));
    prev = cur;
  }
  const length = cum[ARC_NODES - 1] ?? 0;
  return { length, arc: cum.map((c) => (length > 0 ? c / length : 0)) };
}

/** Параметр дуги k по доле пройденной длины s (кусочно-линейная обратная таблица). */
function paramAtShare(arc: readonly number[], s: number): number {
  const target = Math.max(0, Math.min(1, s));
  let i = 1;
  while (i < arc.length - 1 && (arc[i] ?? 1) < target) i++;
  const a = arc[i - 1] ?? 0;
  const b = arc[i] ?? 1;
  const t = b > a ? (target - a) / (b - a) : 0;
  return (i - 1 + t) / (arc.length - 1);
}

export function planFlyby(rng: Rng, flight: Flight, view: VisibleArea): FlybyPath {
  const cfg = flight.patterns.flyby;
  const dir = randomSign(rng);
  const sag = randomSign(rng) * uniform(rng, cfg.sag.min, cfg.sag.max);
  const lo = cfg.y.min + (sag < 0 ? -sag : 0);
  const hi = cfg.y.max - (sag > 0 ? sag : 0);
  const edge = lateralEdges(flight.patterns, cfg.edgeX, view);
  const [xa, xb] = dir > 0 ? [edge.left, edge.right] : [edge.right, edge.left];
  const from = { x: xa, y: uniform(rng, lo, hi) };
  const to = { x: xb, y: uniform(rng, lo, hi) };
  const { length, arc } = measureArc(from, to, sag);
  return { pattern: 'flyby', z: uniform(rng, cfg.z.min, cfg.z.max), from, to, sag, length, arc };
}

export function frameFlyby(path: FlybyPath, u: number, lifeSec: number, flight: Flight): PathFrame {
  const k = paramAtShare(path.arc, u);
  const p = arcPoint(path.from, path.to, path.sag, k);
  return {
    x: p.x,
    y: p.y,
    z: path.z,
    scale: scaleAt(path.z, flight.scale),
    alpha: alphaAt(path.z, flight.alpha) * edgeFade(u, lifeSec, flight.patterns.edgeFadeMs),
    vx: path.to.x - path.from.x,
    vy: path.to.y - path.from.y + path.sag * 4 * (1 - 2 * k),
  };
}
