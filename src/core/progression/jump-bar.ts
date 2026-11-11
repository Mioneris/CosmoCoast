// Полоска «до прыжка» (docs/spec.md, «Прыжок», «Какой режим у полоски»).
// Режим определяется по состоянию в каждый момент и не хранится в сейве:
//   «пыль» — игрок на рубеже (текущий сектор = максимальный открытый) и есть следующий сектор к покупке:
//            заливка = min(1, пыль / цена), полная ⇔ хватает на «Купить и лететь»;
//   «лопания» — иначе (ниже рубежа или куплено всё): заливка = лопнутые тела / jump.progressTarget.
// Счётчик лопаний (jumpProgress) копится до цели в обоих режимах; прыжок по полоске его обнуляет.
// Прыжка в тот же сектор нет: если цель совпала бы с текущим сектором, полоска не бывает полной.
import type { SectorConfig } from '../../data/types';
import { jumpTarget, maxSector, nextSectorToBuy } from './sectors';

export interface JumpBarStep {
  readonly progress: number;
  readonly becameFull: boolean;
}

export function addJumpProgress(progress: number, target: number): JumpBarStep {
  if (progress >= target) return { progress: target, becameFull: false };
  const next = progress + 1;
  return { progress: next, becameFull: next >= target };
}

export interface JumpBarInput {
  readonly owned: readonly number[];
  readonly current: number;
  readonly dust: number;
  readonly jumpProgress: number;
  readonly progressTarget: number;
  readonly sectors: readonly SectorConfig[];
  /** release.sectors: сколько секторов выпущено. */
  readonly releasedSectors: number;
}

export interface JumpBarState {
  readonly mode: 'pops' | 'dust';
  /** Доля заливки 0..1. */
  readonly fill: number;
  readonly full: boolean;
  /** Куда ведёт прыжок (для полной полоски; для неполной — куда повёл бы). */
  readonly target: number;
  /** buyGo — «Купить и лететь» (цель ещё не куплена); fly — «Лететь» в открытый сектор. */
  readonly action: 'buyGo' | 'fly';
  /** Цена цели (только buyGo). */
  readonly price?: number;
  /** Не хватает пыли до следующего сектора (только fly, пока следующий есть). */
  readonly need?: number;
  readonly needSector?: number;
}

export function jumpBarState(input: JumpBarInput): JumpBarState {
  const { owned, current, dust, sectors, releasedSectors } = input;
  const popsFill = input.progressTarget > 0 ? Math.min(1, Math.max(0, input.jumpProgress / input.progressTarget)) : 1;
  const popsFull = input.jumpProgress >= input.progressTarget;
  const next = nextSectorToBuy(owned, releasedSectors);
  const max = maxSector(owned);

  if (next === null) {
    const target = jumpTarget(owned, current);
    return { mode: 'pops', fill: popsFill, full: popsFull && target !== current, target, action: 'fly' };
  }

  const price = sectors.find((s) => s.id === next)?.price ?? 0;
  const canBuy = dust >= price;

  if (current >= max) {
    const fill = price > 0 ? Math.min(1, Math.max(0, dust / price)) : 1;
    return { mode: 'dust', fill, full: canBuy, target: next, action: 'buyGo', price };
  }
  // Ниже рубежа: счётчик лопаний; хватает пыли — прыжок покупает следующий, иначе летит на рубеж.
  if (canBuy) return { mode: 'pops', fill: popsFill, full: popsFull, target: next, action: 'buyGo', price };
  return { mode: 'pops', fill: popsFill, full: popsFull, target: max, action: 'fly', need: price - dust, needSector: next };
}
