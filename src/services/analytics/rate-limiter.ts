// Ограничитель частоты событий: «ведро» на perMinute событий, пополняется равномерно. В среднем не больше
// perMinute событий в минуту; короткий всплеск (загрузка, первые карточки) проходит, лишнее отбрасывается.
export class RateLimiter {
  private tokens: number;
  private lastMs: number;

  constructor(
    private readonly perMinute: number,
    private readonly nowMs: () => number,
  ) {
    this.tokens = perMinute;
    this.lastMs = nowMs();
  }

  /** Можно ли отправить событие сейчас (и списать его). */
  take(): boolean {
    const now = this.nowMs();
    this.tokens = Math.min(this.perMinute, this.tokens + (Math.max(0, now - this.lastMs) * this.perMinute) / 60_000);
    this.lastMs = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
