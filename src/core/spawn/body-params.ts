// Параметры тела от вида (docs/spec.md, «Тело и параметры»): размер по sizes вида с весами темпа,
// палитра 0/1, спутники, вращение, конечная точка, жизнь с множителем темпа.
import type { Config, PatternId, Point, SizeClass, Species } from '../../data/types';
import { patternOf, pathEnd, pathLength, planPath } from '../flight/patterns';
import type { PathParams } from '../flight/patterns/types';
import type { VisibleArea } from '../flight/visible';
import type { Rng } from '../ports';
import { pickWeighted, randomInt, randomSign, uniform } from '../random';
import type { Tempo } from '../tempo/tempo';
import type { BodySpec, ForcedSpawn } from './body-spec';
import { satelliteRange } from './satellites';

export interface BodyParamsInput {
  readonly id: number;
  readonly species: Species;
  readonly tempo: Tempo;
  readonly flight: Config['flight'];
  readonly forced: ForcedSpawn | null;
  /** Текущая V в момент спавна (исток depth-тел). */
  readonly vanish: Point;
  /** Видимая область окна: от неё считаются края боковых тел. */
  readonly view: VisibleArea;
  /** Траектория мимо flight.patternByKind (по умолчанию — по типу вида). */
  readonly pattern?: PatternId;
  /** Дополнительный множитель жизни (discovery.lifeFactor), по умолчанию 1: у боковых тел то же, что скорость ÷ множитель. */
  readonly lifeFactor?: number;
  /** Закреплённое тело (первое тело сессии): позиция и размер заданы. */
  readonly pinned?: { readonly at: Point; readonly size: SizeClass };
}

export function pickSize(rng: Rng, species: Species, tempo: Tempo): SizeClass {
  return pickWeighted(rng, species.sizes, (s) => tempo.sizeWeights[s]);
}

/** Жизнь до множителя темпа: depth — lifeSec × lifeFactor, боковые — длина пути / скорость из speedPxPerSec. */
function lifeOf(rng: Rng, path: PathParams, flight: Config['flight']): number {
  if (path.pattern === 'depth') {
    return uniform(rng, flight.lifeSec.min, flight.lifeSec.max) * flight.patterns.depth.lifeFactor;
  }
  const { min, max } = flight.patterns[path.pattern].speedPxPerSec;
  return pathLength(path) / uniform(rng, min, max);
}

export function makeBodySpec(rng: Rng, input: BodyParamsInput): BodySpec {
  const { species, tempo, flight } = input;
  const size = input.pinned?.size ?? pickSize(rng, species, tempo);
  const paletteIndex = randomInt(rng, 0, Math.max(0, species.palettes.length - 1));
  const range = satelliteRange(species, flight.satellites);
  const satelliteCount = range ? randomInt(rng, range.min, range.max) : 0;
  const satellites = Array.from({ length: satelliteCount }, () => rng.next());
  const pattern = input.pattern ?? patternOf(species.kind, flight);
  const rotates = !flight.noRotationKinds.includes(species.kind);
  // drift-тела кувыркаются быстрее обычного вращения (patterns.drift.tumbleDegPerSec)
  const spin = pattern === 'drift' ? flight.patterns.drift.tumbleDegPerSec : flight.rotationDegPerSec;
  const rotationDegPerSec = rotates ? randomSign(rng) * uniform(rng, spin.min, spin.max) : 0;
  const path: PathParams = input.pinned
    ? { pattern: 'depth', start: input.pinned.at, end: input.pinned.at }
    : planPath(rng, pattern, flight, input.vanish, input.view);
  const end = pathEnd(path);
  const lifeSec = lifeOf(rng, path, flight) * tempo.lifeFactor * (input.lifeFactor ?? 1);
  return {
    id: input.id,
    speciesId: species.id,
    kind: species.kind,
    tier: species.tier,
    paletteIndex,
    size,
    path,
    end,
    lifeSec,
    rotationDegPerSec,
    satellites,
    pinned: input.pinned !== undefined,
    forced: input.forced,
  };
}
