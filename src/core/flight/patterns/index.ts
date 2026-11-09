// Диспетчер траекторий: тип тела → траектория (config.flight.patternByKind), параметры при спавне и кадр по u.
import type { Config, Kind, PatternId, Point } from '../../../data/types';
import type { Rng } from '../../ports';
import { frameDepth, planDepth } from './depth';
import { frameDrift, planDrift } from './drift';
import { frameFall, planFall } from './fall';
import { frameFlyby, planFlyby } from './flyby';
import type { PathFrame, PathParams } from './types';

export type { PathFrame, PathParams } from './types';

type Flight = Config['flight'];

export function patternOf(kind: Kind, flight: Flight): PatternId {
  return flight.patternByKind[kind];
}

export function planPath(rng: Rng, pattern: PatternId, flight: Flight, vanish: Point): PathParams {
  switch (pattern) {
    case 'depth':
      return planDepth(rng, flight, vanish);
    case 'flyby':
      return planFlyby(rng, flight);
    case 'fall':
      return planFall(rng, flight);
    case 'drift':
      return planDrift(rng, flight);
  }
}

/** Кадр пути по прогрессу u = возраст / жизнь. Для depth u > 1 допустим (пролёт за край у вида). */
export function pathFrame(path: PathParams, u: number, lifeSec: number, flight: Flight): PathFrame {
  switch (path.pattern) {
    case 'depth':
      return frameDepth(path, u, flight);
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
