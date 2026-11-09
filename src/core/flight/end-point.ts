// Конечная точка E: равномерно в игровой зоне config.flight.endZone, кроме прямоугольника
// исключения под кнопкой «×2» (x > excluded.xMin и y < excluded.yMax; docs/STYLE.md).
import type { Config, Point } from '../../data/types';
import type { Rng } from '../ports';
import { uniform } from '../random';

type EndZone = Config['flight']['endZone'];

export function isInEndZone(p: Point, zone: EndZone): boolean {
  const inside = p.x >= zone.xMin && p.x <= zone.xMax && p.y >= zone.yMin && p.y <= zone.yMax;
  const excluded = p.x > zone.excluded.xMin && p.y < zone.excluded.yMax;
  return inside && !excluded;
}

/**
 * Выборка с отбрасыванием. Исключённый прямоугольник занимает малую долю зоны,
 * поэтому почти всегда хватает одной-двух попыток; после лимита x переносится левее границы исключения.
 */
export function pickEndPoint(rng: Rng, zone: EndZone, maxAttempts = 32): Point {
  for (let i = 0; i < maxAttempts; i++) {
    const p = { x: uniform(rng, zone.xMin, zone.xMax), y: uniform(rng, zone.yMin, zone.yMax) };
    if (isInEndZone(p, zone)) return p;
  }
  return { x: uniform(rng, zone.xMin, zone.excluded.xMin), y: uniform(rng, zone.yMin, zone.yMax) };
}
