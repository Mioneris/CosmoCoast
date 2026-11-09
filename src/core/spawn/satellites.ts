// Спутники (docs/spec.md, «Тело и параметры»): только у планет, 0–3; у «Кольцевой планеты» 2–3.
// Допущение: в config.json полей для спутников нет, поэтому диапазоны живут здесь одной
// таблицей до переноса в config (вопрос в штаб, reports/F3.md). Это не баланс: на пыль и темп не влияют.
import type { Range, Species } from '../../data/types';

const PLANET_SATELLITES: Range = { min: 0, max: 3 };
const RING_PLANET_SATELLITES: Range = { min: 2, max: 3 };
const RING_PLANET_IDS: readonly string[] = ['planet-ring'];

export function satelliteRange(species: Species): Range | null {
  if (species.kind !== 'planet') return null;
  return RING_PLANET_IDS.includes(species.id) ? RING_PLANET_SATELLITES : PLANET_SATELLITES;
}
