// Вид внутри тира (docs/spec.md, «Выбор вида на спавне», п. 4): равные веса,
// ещё не открытые в атласе виды — вес spawn.undiscoveredWeight (×3).
import type { Species } from '../../data/types';
import type { Rng } from '../ports';
import { pickWeighted } from '../random';

export function pickSpecies(
  rng: Rng,
  candidates: readonly Species[],
  isDiscovered: (id: string) => boolean,
  undiscoveredWeight: number,
): Species {
  return pickWeighted(rng, candidates, (s) => (isDiscovered(s.id) ? 1 : undiscoveredWeight));
}
