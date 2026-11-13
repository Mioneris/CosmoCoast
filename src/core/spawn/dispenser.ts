// Дозатор новых видов (docs/spec.md, «Выбор вида на спавне», п. 4а): пока с последней новой карточки
// прошло меньше spawn.newCardGapSec[maxSector − 1] секунд игрового времени, на обычном броске обычного тира
// выбираются только уже открытые виды пула. ★ и ★★, принудительные спавны и «Новый вид» дозатор обходят.
import type { Species } from '../../data/types';

/** Пауза для максимального сектора, с: массив короче числа секторов — берётся последнее значение, пустой — 0. */
export function gapSecFor(gaps: readonly number[], maxSector: number): number {
  const index = Math.min(Math.max(maxSector, 1), gaps.length) - 1;
  return gaps[index] ?? 0;
}

/**
 * Дозатор закрыт: есть последняя новая карточка (null — таймер истёк: после покупки сектора и загрузки сейва)
 * и с неё прошло меньше gapSec. 0 — дозатор выключен.
 */
export function isDispenserClosed(lastNewCardMs: number | null, nowMs: number, gapSec: number): boolean {
  if (lastNewCardMs === null || !(gapSec > 0)) return false;
  return nowMs - lastNewCardMs < gapSec * 1000;
}

/** Кандидаты обычного тира: при закрытом дозаторе — только открытые; если открытых нет, список прежний. */
export function commonCandidates(
  candidates: readonly Species[],
  isDiscovered: (id: string) => boolean,
  closed: boolean,
): readonly Species[] {
  if (!closed) return candidates;
  const open = candidates.filter((s) => isDiscovered(s.id));
  return open.length > 0 ? open : candidates;
}
