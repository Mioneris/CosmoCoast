// Диспетчер траекторий: тип тела → траектория (config.flight.patternByKind), параметры при спавне и кадр по u.
import type { Config, Kind, PatternId, Point } from '../../../data/types';
import type { Rng } from '../../ports';
import { frameDepth, planDepth } from './depth';
import { frameDrift, planDrift } from './drift';
import { frameFall, planFall } from './fall';
import { frameFlyby, planFlyby } from './flyby';
import type { VisibleArea } from '../visible';
import type { PathFrame, PathParams } from './types';

export type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];

export function patternOf(kind: Kind, flight: Flight): PatternId {
  return flight.patternByKind[kind];
}

export function planPath(rng: Rng, pattern: PatternId, flight: Flight, vanish: Point, view: VisibleArea): PathParams {
  switch (pattern) {
    case 'depth':
      return planDepth(rng, flight, vanish);
    case 'flyby':
      return planFlyby(rng, flight, view);
    case 'fall':
      return planFall(rng, flight, view);
    case 'drift':
      return planDrift(rng, flight, view);
  }
}

/** Кадр пути по прогрессу u = возраст / жизнь. Для depth u ≤ 1 (на u = 1 тело погасло и снято ядром); u > 1 вычисляется, но не рисуется. */
export function pathFrame(path: PathParams, u: number, lifeSec: number, flight: Flight): PathFrame {
  switch (path.pattern) {
    case 'depth':
      return frameDepth(path, u, lifeSec, flight);
    case 'flyby':
      return frameFlyby(path, u, lifeSec, flight);
    case 'fall':
      return frameFall(path, u, lifeSec, flight);
    case 'drift':
      return frameDrift(path, u, lifeSec, flight);
  }
}

/** Конечная точка пути (для BodySpec.end). */
export function pathEnd(path: PathParams): Point {
  return path.pattern === 'depth' ? path.end : path.to;
}

/** Длина пути, px. Боковые тела живут длину / скорость; у depth путь не прямой и не нужен. */
export function pathLength(path: PathParams): number {
  switch (path.pattern) {
    case 'depth':
      return Math.hypot(path.end.x - path.start.x, path.end.y - path.start.y);
    case 'flyby':
      return path.length;
    case 'fall':
    case 'drift':
      return Math.hypot(path.to.x - path.from.x, path.to.y - path.from.y);
  }
}
