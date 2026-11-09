// Параметры тела от вида (docs/spec.md, «Тело и параметры»): размер по sizes вида с весами темпа,
// палитра 0/1, спутники, вращение, конечная точка, жизнь с множителем темпа.
import type { Config, Point, SizeClass, Species } from '../../data/types';
import { pickEndPoint } from '../flight/end-point';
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
  /** Закреплённое тело (первое тело сессии): позиция и размер заданы. */
  readonly pinned?: { readonly at: Point; readonly size: SizeClass };
}

export function pickSize(rng: Rng, species: Species, tempo: Tempo): SizeClass {
  return pickWeighted(rng, species.sizes, (s) => tempo.sizeWeights[s]);
}

export function makeBodySpec(rng: Rng, input: BodyParamsInput): BodySpec {
  const { species, tempo, flight } = input;
  const size = input.pinned?.size ?? pickSize(rng, species, tempo);
  const paletteIndex = randomInt(rng, 0, Math.max(0, species.palettes.length - 1));
  const range = satelliteRange(species, flight.satellites);
  const satelliteCount = range ? randomInt(rng, range.min, range.max) : 0;
  const satellites = Array.from({ length: satelliteCount }, () => rng.next());
  const rotates = !flight.noRotationKinds.includes(species.kind);
  const rotationDegPerSec = rotates
    ? randomSign(rng) * uniform(rng, flight.rotationDegPerSec.min, flight.rotationDegPerSec.max)
    : 0;
  const end = input.pinned?.at ?? pickEndPoint(rng, flight.endZone);
  const lifeSec = uniform(rng, flight.lifeSec.min, flight.lifeSec.max) * tempo.lifeFactor;
  return {
    id: input.id,
    speciesId: species.id,
    kind: species.kind,
    tier: species.tier,
    paletteIndex,
    size,
    end,
    lifeSec,
    rotationDegPerSec,
    satellites,
    pinned: input.pinned !== undefined,
    forced: input.forced,
  };
}
