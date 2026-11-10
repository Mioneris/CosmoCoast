// Оверлей прыжка как функция события JumpReady и доступности rewarded (docs/STYLE.md, «Оверлей прыжка»;
// spec «Прыжок»). Без Phaser: сцена только показывает то, что здесь решено.
import type { EventOf } from '../../core/events';

export interface JumpReadyInfo {
  readonly target: number;
  readonly sameSector: boolean;
  /** buy — «Купить и лететь», fly — «Лететь». */
  readonly mode: 'buy' | 'fly';
  readonly price?: number;
  /** Не хватает пыли до следующего сектора (needSector) — строка «До … ещё N». */
  readonly need?: number;
  readonly needSector?: number;
  /** Ядро предлагает «Редкую находку» (в целевом секторе есть неоткрытая ★, награда ещё не заряжена). */
  readonly rareFindOffered: boolean;
}

/** JumpReady ядра → данные оверлея (необязательные поля переносятся только если заданы). */
export function jumpInfoOf(e: EventOf<'JumpReady'>): JumpReadyInfo {
  return {
    target: e.target,
    sameSector: e.sameSector,
    mode: e.mode,
    rareFindOffered: e.rareFindOffered,
    ...(e.price !== undefined && { price: e.price }),
    ...(e.need !== undefined && { need: e.need }),
    ...(e.needSector !== undefined && { needSector: e.needSector }),
  };
}

export interface JumpOverlayView {
  readonly target: number;
  readonly mode: 'buy' | 'fly';
  /** Цена на кнопке «Купить и лететь». */
  readonly price: number | null;
  /** Строка «До «название» ещё N»: сектор и число. */
  readonly need: { readonly sector: number; readonly n: number } | null;
  /** Кнопка «Реклама: Редкая находка»: ядро предлагает и rewarded доступен. */
  readonly showRareFind: boolean;
}

export function jumpOverlayView(info: JumpReadyInfo, rewardedAvailable: boolean): JumpOverlayView {
  const buy = info.mode === 'buy';
  return {
    target: info.target,
    mode: info.mode,
    price: buy ? (info.price ?? 0) : null,
    need: !buy && info.need !== undefined && info.needSector !== undefined ? { sector: info.needSector, n: info.need } : null,
    showRareFind: info.rareFindOffered && rewardedAvailable,
  };
}
