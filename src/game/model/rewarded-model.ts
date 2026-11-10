// Кнопки rewarded в HUD как функция состояния ядра и доступности рекламы (spec «Монетизация»: реклама
// недоступна — кнопка скрыта, мёртвых кнопок нет). Без Phaser.
export interface RewardedStatus {
  readonly chargeFull: boolean;
  readonly doubleDust: { readonly active: boolean; readonly remainingMs: number };
}

export interface RewardedView {
  /** Кнопка сверхновой и кольцо заряда видны только при доступном rewarded. */
  readonly supernovaVisible: boolean;
  /** Полный заряд: золотая кнопка, пульс, значок rewarded; тап запускает рекламу. */
  readonly supernovaReady: boolean;
  /** Кнопка «Реклама ×2»: эффект не активен и rewarded доступен. */
  readonly doubleOffer: boolean;
  /** Таблетка «×2 m:ss» активного эффекта (от рекламы не зависит). */
  readonly doubleActive: boolean;
  readonly doubleTimer: string;
}

/** «m:ss», секунды округляются вверх (2:41 → 2:40 только после полной секунды). */
export function formatTimer(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function rewardedView(status: RewardedStatus, rewardedAvailable: boolean): RewardedView {
  return {
    supernovaVisible: rewardedAvailable,
    supernovaReady: rewardedAvailable && status.chargeFull,
    doubleOffer: rewardedAvailable && !status.doubleDust.active,
    doubleActive: status.doubleDust.active,
    doubleTimer: formatTimer(status.doubleDust.remainingMs),
  };
}

/** Исход rewarded для игрока (rewarded-flow.ts): «error» и «unavailable» → failed. */
export type RewardedOutcomeKind = 'granted' | 'closed' | 'failed';

/** Тост по исходу: сбой рекламы — «не загрузилась», отказ игрока — молча (spec: ничего не теряется). */
export function rewardedToastKey(outcome: RewardedOutcomeKind): 'ui.toast.adFailed' | null {
  return outcome === 'failed' ? 'ui.toast.adFailed' : null;
}
