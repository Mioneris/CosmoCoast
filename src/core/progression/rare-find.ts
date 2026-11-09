// «Редкая находка» (docs/spec.md, «Прыжок»): ★ из собственного списка целевого сектора,
// ещё не открытые. ★★ не участвуют, для сектора 1 кнопка не показывается.
import type { Species } from '../../data/types';
import type { Catalog } from '../catalog/catalog';

export function rareFindCandidates(
  catalog: Catalog,
  targetSector: number,
  isDiscovered: (id: string) => boolean,
): Species[] {
  if (targetSector <= 1) return [];
  return catalog.ofSector(targetSector).filter((s) => s.tier === 'rare' && !isDiscovered(s.id));
}
