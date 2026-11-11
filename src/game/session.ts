// Сессия игры: единственная точка, через которую сцены зовут команды GameCore и получают события.
// Сцены подписываются на события (GameScene — тела и FX, HudScene — HUD) и ничего не считают сами.
// Здесь же общий InputGuard и часы (адаптер Clock), чтобы фильтр ввода был один на все сцены.
import type { Clock } from '../core/ports';
import type { GameCore } from '../core/game-core';
import type { GameEvent } from '../core/events';
import type { HyperjumpFrame } from './model/hyperjump-timeline';
import { ButtonPress } from './model/button-press';
import type { CalmModel } from './model/calm-model';
import { InputGuard } from './model/input-guard';

export type EventsListener = (events: readonly GameEvent[]) => void;
/** Ключ тоста (ui.toast.*) без параметров: его показывает верхний открытый слой тостов — HUD или экран поверх игры. */
export type ToastKey = 'ui.toast.adFailed' | 'ui.toast.rareArmed';
export type ToastParams = Readonly<Record<string, string>>;
export type ToastListener = (key: ToastKey, params?: ToastParams) => void;

export class GameSession {
  readonly guard: InputGuard;
  private readonly listeners = new Set<EventsListener>();
  private readonly toastListeners: ToastListener[] = [];
  private uiTapListener: (() => void) | null = null;
  private hyperjumpListener: (() => void) | null = null;
  /**
   * Кадр гиперпрыжка для HUD (белая вспышка и надпись рисуются в сцене HUD: её камера не зумится).
   * Пишет сцена игры каждый кадр, null — прыжка нет. Это вид, а не состояние игры: в ядро не попадает.
   */
  hyperjumpFrame: HyperjumpFrame | null = null;

  constructor(
    readonly core: GameCore,
    readonly clock: Clock,
    guardMs: number,
    /** Спокойные фразы: одна колода на загрузку, полёт, паузу и прибытие. */
    readonly calm: CalmModel,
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

  /**
   * Слой тостов регистрируется при открытии (HUD — на старте, экран поверх игры — пока открыт);
   * тост получает последний зарегистрированный: HUD под экраном скрыт. Возвращает отписку.
   */
  onToast(listener: ToastListener): () => void {
    this.toastListeners.push(listener);
    return () => {
      const i = this.toastListeners.lastIndexOf(listener);
      if (i >= 0) this.toastListeners.splice(i, 1);
    };
  }

  toast(key: ToastKey, params?: ToastParams): void {
    this.toastListeners.at(-1)?.(key, params);
  }

  /** Звук тапа по кнопке: слушатель — звуковой режиссёр (audio-map). */
  onUiTap(listener: () => void): void {
    this.uiTapListener = listener;
  }

  uiTap(): void {
    this.uiTapListener?.();
  }

  /** Анимация гиперпрыжка началась: слушатель — звуковой режиссёр (звук идёт вместе с анимацией, после рекламы). */
  onHyperjumpStart(listener: () => void): void {
    this.hyperjumpListener = listener;
  }

  hyperjumpStart(): void {
    this.hyperjumpListener?.();
  }

  /** Модель нажатия для кнопок сцены: общий InputGuard и общий звук тапа. */
  buttonPress<Id extends string>(): ButtonPress<Id> {
    return new ButtonPress<Id>(this.guard, () => this.uiTap());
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
