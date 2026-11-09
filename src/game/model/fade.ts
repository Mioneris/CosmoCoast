// Линейный переход по времени игры (кроссфейд темы 400 мс, смена туманности сектора): прогресс 0..1.
// Время приходит снаружи (dt кадра сцены игры), поэтому на паузе переход стоит.
export class Fade {
  private elapsed = 0;
  private total = 0;

  /** Запустить переход; durationMs ≤ 0 — мгновенно. */
  start(durationMs: number): void {
    this.elapsed = 0;
    this.total = Math.max(0, durationMs);
  }

  tick(dtMs: number): void {
    if (this.active) this.elapsed = Math.min(this.total, this.elapsed + dtMs);
  }

  get active(): boolean {
    return this.elapsed < this.total;
  }

  /** 0 в начале, 1 в конце (и без запущенного перехода). */
  get progress(): number {
    return this.total <= 0 ? 1 : this.elapsed / this.total;
  }
}
