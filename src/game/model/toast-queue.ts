// Тосты (docs/STYLE.md, «UI»): очередью, одновременно один, показ durationMs (въезд и уход внутри).
// Время двигает вызывающий (dt сцены), поэтому очередь проверяется без Phaser.
export interface ToastTiming {
  readonly durationMs: number;
  readonly enterMs: number;
  readonly leaveMs: number;
}

export interface ToastFrame<T> {
  readonly item: T;
  /** 0..1: въезд сверху (0 — за верхом, 1 — на месте). */
  readonly enter: number;
  /** 1..0: непрозрачность при уходе. */
  readonly alpha: number;
}

export class ToastQueue<T> {
  private readonly queue: T[] = [];
  private current: { item: T; elapsedMs: number } | null = null;

  constructor(private readonly timing: ToastTiming) {}

  push(item: T): void {
    this.queue.push(item);
  }

  /** Выбросить очередь и текущий тост (экран спрятан и открывается заново). */
  clear(): void {
    this.queue.length = 0;
    this.current = null;
  }

  get pending(): number {
    return this.queue.length;
  }

  /** Двигает время; возвращает кадр текущего тоста или null. */
  tick(dtMs: number): ToastFrame<T> | null {
    if (this.current) {
      this.current.elapsedMs += Math.max(0, dtMs);
      if (this.current.elapsedMs >= this.timing.durationMs) this.current = null;
    }
    if (!this.current) {
      const next = this.queue.shift();
      if (next === undefined) return null;
      this.current = { item: next, elapsedMs: 0 };
    }
    return this.frame(this.current.item, this.current.elapsedMs);
  }

  private frame(item: T, t: number): ToastFrame<T> {
    const { durationMs, enterMs, leaveMs } = this.timing;
    const enter = enterMs > 0 ? Math.min(1, t / enterMs) : 1;
    const left = durationMs - t;
    const alpha = leaveMs > 0 ? Math.max(0, Math.min(1, left / leaveMs)) : 1;
    return { item, enter, alpha };
  }
}
