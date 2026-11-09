// fall: метеор. Сверху (startY, x) вниз до endY под углом angleDeg к вертикали, влево или вправо; z фиксирован.
// Вход и выход — за верхним и нижним краем видимой области (не ближе startY/endY из конфига). Метеор должен
// дойти до низа, не уйдя за боковой край раньше: x старта ограничен так, что x конца остаётся в видимой ширине,
// а на узком окне верхняя граница угла урезается (иначе 35° на пути ≈1120 px — сдвиг ≈780 px, шире окна).
import type { Config } from '../../../data/types';
import type { Rng } from '../../ports';
import { randomSign, uniform } from '../../random';
import { alphaAt, scaleAt } from '../depth';
import type { VisibleArea } from '../visible';
import { edgeFade, lerpPoint } from './shared';
import type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];
type FallPath = Extract<PathParams, { pattern: 'fall' }>;

/** Допущение Ф6в: после ограничения должно оставаться не меньше этой доли диапазона x старта. */
export const MIN_X_SLACK_SHARE = 0.25;

const toRad = (deg: number): number => (deg * Math.PI) / 180;

export function planFall(rng: Rng, flight: Flight, view: VisibleArea): FallPath {
  const cfg = flight.patterns.fall;
  const margin = flight.patterns.edgeFrom === 'visible' ? flight.patterns.edgeMarginPx : 0;
  const startY = flight.patterns.edgeFrom === 'visible' ? Math.min(cfg.startY, view.top - margin) : cfg.startY;
  const endY = flight.patterns.edgeFrom === 'visible' ? Math.max(cfg.endY, view.bottom + margin) : cfg.endY;
  const height = endY - startY;
  const xLo = Math.max(cfg.x.min, view.left);
  const xHi = Math.min(cfg.x.max, view.right);
  const slack = MIN_X_SLACK_SHARE * (xHi - xLo);
  const dir = randomSign(rng);
  // сдвиг по x до конца пути в сторону dir не должен оставлять диапазон старта уже slack
  const room = dir > 0 ? view.right - xLo - slack : xHi - view.left - slack;
  const maxAngle = Math.min(cfg.angleDeg.max, (Math.atan(Math.max(0, room) / height) * 180) / Math.PI);
  const angle = toRad(uniform(rng, cfg.angleDeg.min, Math.max(cfg.angleDeg.min, maxAngle)) * dir);
  const dx = height * Math.tan(angle);
  const lo = Math.max(xLo, view.left - Math.min(dx, 0));
  const hi = Math.min(xHi, view.right - Math.max(dx, 0));
  const x = hi > lo ? uniform(rng, lo, hi) : (lo + hi) / 2;
  return {
    pattern: 'fall',
    z: uniform(rng, cfg.z.min, cfg.z.max),
    from: { x, y: startY },
    to: { x: x + dx, y: endY },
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
