// Кнопка срабатывает по отпусканию на той же кнопке, где было нажатие (docs/spec.md, «Управление»).
// Нажатие во время InputGuard не засчитывается: палец, закрывший экран, не нажмёт кнопку под ним.
import type { InputGuard } from './input-guard';

export class ButtonPress<Id extends string> {
  private pressed: Id | null = null;

  constructor(
    private readonly guard: InputGuard,
    /** Кнопка сработала: общий звук тапа (ui-tap) — одна точка на все кнопки. */
    private readonly onFire: () => void = () => undefined,
  ) {}

  down(id: Id, nowMs: number): void {
    this.pressed = this.guard.isBlocked(nowMs) ? null : id;
  }

  /** Указатель ушёл с кнопки: нажатие отменяется. */
  out(id: Id): void {
    if (this.pressed === id) this.pressed = null;
  }

  /** Отпускание: возвращает id кнопки, если она нажата и отпущена на себе. */
  up(id: Id | null, nowMs: number): Id | null {
    const pressed = this.pressed;
    this.pressed = null;
    if (pressed === null || pressed !== id || this.guard.isBlocked(nowMs)) return null;
    this.onFire();
    return pressed;
  }

  /** Отпускание вне кнопок. */
  cancel(): void {
    this.pressed = null;
  }

  get current(): Id | null {
    return this.pressed;
  }
}
