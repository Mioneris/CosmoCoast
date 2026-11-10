// Радиус диска тела в единицах бокса 100 (STYLE «Радиус диска»): база кольца лопания.
import type { Species } from '../../data/types';
import { BODY_LOOK } from '../style';

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

export function discRadius(species: Species): number {
  const fixed = BODY_LOOK.discRadiusById[species.id];
  if (fixed !== undefined) return fixed;
  if (species.hx !== null) return clamp(species.hit_r, BODY_LOOK.cometHead.min, BODY_LOOK.cometHead.max);
  return clamp(species.hit_r, BODY_LOOK.discRadius.min, BODY_LOOK.discRadius.max);
}
