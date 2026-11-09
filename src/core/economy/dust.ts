// Пыль и заряд (docs/spec.md, «Пыль»):
//   пыль тела = база типа × множитель тира × множитель ×2 (размер не влияет);
//   заряд = база типа — без тира, ×2 и бонуса за карточку;
//   новая карточка — отдельный бонус dust.newCardBonus (не умножается на ×2).
import type { Config, Species } from '../../data/types';

export function bodyDust(species: Species, dust: Config['dust'], dustMultiplier: number): number {
  return dust.baseByKind[species.kind] * dust.tierMultiplier[species.tier] * dustMultiplier;
}

export function bodyCharge(species: Species, dust: Config['dust']): number {
  return dust.baseByKind[species.kind];
}

export interface ChargeResult {
  readonly charge: number;
  readonly becameFull: boolean;
}

/** Заряд копится до порога и не выше (Допущение: лишнее не копится, кнопка уже полна). */
export function addCharge(charge: number, add: number, threshold: number): ChargeResult {
  const next = Math.min(threshold, charge + add);
  return { charge: next, becameFull: charge < threshold && next >= threshold };
}
