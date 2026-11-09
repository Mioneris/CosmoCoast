// Спутники (docs/spec.md, «Тело и параметры»): только у планет; диапазоны и id кольцевых планет —
// config.json → flight.satellites (у «Кольцевой планеты» 2–3, у остальных планет 0–3).
import type { Config, Range, Species } from '../../data/types';

export function satelliteRange(species: Species, satellites: Config['flight']['satellites']): Range | null {
  if (species.kind !== 'planet') return null;
  return satellites.ringIds.includes(species.id) ? satellites.ring : satellites.planet;
}
