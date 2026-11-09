// Радиус зоны попадания (docs/spec.md, «Полёт и спавн»):
// радиус в px холста = max(minRadiusPx, hit_r / 100 × отображаемая сторона бокса).
// Числа приходят из данных: hit_r — assets/species.json, minRadiusPx — config.json → hit.

/** Сторона бокса вида в единицах species.json (все тела нарисованы в боксе 100×100). */
export const SPECIES_BOX_UNITS = 100;

export interface HitRadiusInput {
  /** Радиус зоны в единицах бокса 100 (species.json → hit_r). */
  readonly hitR: number;
  /** Отображаемая сторона бокса спрайта в px холста (с учётом масштаба z и размера S/M/L). */
  readonly boxSidePx: number;
  /** Нижняя граница радиуса в px холста (config.json → hit.minRadiusPx). */
  readonly minRadiusPx: number;
}

export function hitRadiusPx({ hitR, boxSidePx, minRadiusPx }: HitRadiusInput): number {
  return Math.max(minRadiusPx, (hitR / SPECIES_BOX_UNITS) * boxSidePx);
}
