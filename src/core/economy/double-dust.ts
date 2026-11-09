// «×2 пыли» (docs/spec.md, «Удвоение пыли»): doubleDust.durationSec игрового времени.
// Время идёт только через tick: пока сцена игры стоит (атлас, пауза, реклама), таймер стоит.
// В сейв не пишется.
import type { Config } from '../../data/types';

export class DoubleDust {
  private remainingMs = 0;

  constructor(private readonly cfg: Config['doubleDust']) {}

  get active(): boolean {
    return this.remainingMs > 0;
  }

  get remaining(): number {
    return this.remainingMs;
  }

  get multiplier(): number {
    return this.active ? this.cfg.multiplier : 1;
  }

  activate(): void {
    this.remainingMs = this.cfg.durationSec * 1000;
  }

  /** Возвращает истину, если эффект закончился на этом шаге. */
  tick(dtMs: number): boolean {
    if (!this.active) return false;
    this.remainingMs = Math.max(0, this.remainingMs - dtMs);
    return !this.active;
  }
}
