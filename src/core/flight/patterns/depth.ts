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

/**
 * Угасание «из глубины» внутри жизни (STYLE «Холст и глубина z», с Ф17): последние DEPTH_EXIT_FADE_MS жизни alpha → 0
 * на конце пути; на u = 1 тело невидимо, и ядро снимает его (BodyExpired). Допущение: число живёт здесь, пока штаб не
 * перенесёт его в config (раньше это был BODY_LOOK.exitFadeMs в style.ts, ядро его читать не может).
 */
export const DEPTH_EXIT_FADE_MS = 500;

export function exitFade(u: number, lifeSec: number): number {
  const fadeU = DEPTH_EXIT_FADE_MS / (lifeSec * 1000);
  return Math.max(0, Math.min(1, (1 - u) / fadeU));
}

/** P — по доле пути s(u), z = s^(1/exponent); alpha гаснет на последних DEPTH_EXIT_FADE_MS жизни. */
export function frameDepth(path: DepthPath, u: number, lifeSec: number, flight: Flight): PathFrame {
  const s = depthShare(u, flight.depthMotion);
  const z = depthFromShare(s, flight.positionExponent);
  const p = pointAtShare(s, path.start, path.end);
  const rate = depthShareRate(u, flight.depthMotion);
  return {
    x: p.x,
    y: p.y,
    z,
    scale: scaleAt(z, flight.scale),
    alpha: alphaAt(z, flight.alpha) * exitFade(u, lifeSec),
    vx: (path.end.x - path.start.x) * rate,
    vy: (path.end.y - path.start.y) * rate,
  };
}
