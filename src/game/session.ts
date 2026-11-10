// Сессия игры: единственная точка, через которую сцены зовут команды GameCore и получают события.
// Сцены подписываются на события (GameScene — тела и FX, HudScene — HUD) и ничего не считают сами.
// Здесь же общий InputGuard и часы (адаптер Clock), чтобы фильтр ввода был один на все сцены.
import type { Clock } from '../core/ports';
import type { GameCore } from '../core/game-core';
import type { GameEvent } from '../core/events';
import type { HyperjumpFrame } from './model/hyperjump-timeline';
import { InputGuard } from './model/input-guard';

export type EventsListener = (events: readonly GameEvent[]) => void;
/** Ключ тоста вида (ui.toast.*), который показывает HUD; экраны поверх игры сами тосты не рисуют. */
export type ToastListener = (key: 'ui.toast.adFailed') => void;

export class GameSession {
  readonly guard: InputGuard;
  private readonly listeners = new Set<EventsListener>();
  private toastListener: ToastListener | null = null;
  /**
   * Кадр гиперпрыжка для HUD (белая вспышка и надпись рисуются в сцене HUD: её камера не зумится).
   * Пишет сцена игры каждый кадр, null — прыжка нет. Это вид, а не состояние игры: в ядро не попадает.
   */
  hyperjumpFrame: HyperjumpFrame | null = null;

  constructor(
    readonly core: GameCore,
    readonly clock: Clock,
    guardMs: number,
  ) {
    this.guard = new InputGuard(guardMs);
  }

  /** Подписка на события ядра; возвращает отписку. */
  subscribe(listener: EventsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Выполнить команду ядра и разослать её события всем сценам. */
  run(command: (core: GameCore) => GameEvent[]): readonly GameEvent[] {
    const events = command(this.core);
    if (events.length > 0) for (const listener of [...this.listeners]) listener(events);
    return events;
  }

  /** HUD регистрирует показ тостов; возвращает отписку. */
  onToast(listener: ToastListener): () => void {
    this.toastListener = listener;
    return () => {
      if (this.toastListener === listener) this.toastListener = null;
    };
  }

  toast(key: 'ui.toast.adFailed'): void {
    this.toastListener?.(key);
  }

  nowMs(): number {
    return this.clock.nowMs();
  }

  inputBlocked(): boolean {
    return this.guard.isBlocked(this.clock.nowMs());
  }

  /** Экран поверх игры закрыт (пауза; в Ф5–Ф9 атлас, «Темы», оверлей, реклама): глушить ввод guardMs. */
  armGuard(): void {
    this.guard.arm(this.clock.nowMs());
  }
}
