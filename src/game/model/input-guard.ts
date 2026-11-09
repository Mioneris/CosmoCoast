// Фильтр ввода (docs/spec.md, «Управление»): после закрытия экрана поверх игры (пауза; в Ф5–Ф6 атлас,
// «Темы», оверлей прыжка) и после рекламы (Ф9) ввод игнорируется input.guardMs. Это не таймер игрока:
// время передаётся снаружи (часы сцены), состояния игры фильтр не трогает.
export class InputGuard {
  private blockedUntilMs = Number.NEGATIVE_INFINITY;

  constructor(private readonly guardMs: number) {}

  /** Экран закрыт или реклама кончилась: глушить ввод guardMs начиная с nowMs. */
  arm(nowMs: number): void {
    this.blockedUntilMs = Math.max(this.blockedUntilMs, nowMs + this.guardMs);
  }

  isBlocked(nowMs: number): boolean {
    return nowMs < this.blockedUntilMs;
  }
}
