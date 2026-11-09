// Оверлей прыжка как функция события JumpReady и доступности rewarded (docs/STYLE.md, «Оверлей прыжка»;
// spec «Прыжок»). Без Phaser: сцена только показывает то, что здесь решено.
export interface JumpReadyInfo {
  readonly target: number;
  /** Открыт один сектор: подпись «других секторов пока нет». */
  readonly sameSector: boolean;
  /** Ядро предлагает «Редкую находку» (в целевом секторе есть неоткрытая ★, награда ещё не заряжена). */
  readonly rareFindOffered: boolean;
}

export interface JumpOverlayView {
  readonly target: number;
  readonly showNoOthers: boolean;
  /** Кнопка «Реклама: Редкая находка»: ядро предлагает и rewarded доступен. */
  readonly showRareFind: boolean;
}

export function jumpOverlayView(info: JumpReadyInfo, rewardedAvailable: boolean): JumpOverlayView {
  return {
    target: info.target,
    showNoOthers: info.sameSector,
    showRareFind: info.rareFindOffered && rewardedAvailable,
  };
}
