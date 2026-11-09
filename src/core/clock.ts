// Ручные часы для тестов и sim: время двигает вызывающий, а не система.
import type { Clock } from './ports';

export class ManualClock implements Clock {
  private ms: number;

  constructor(startMs = 0) {
    this.ms = startMs;
  }

  nowMs(): number {
    return this.ms;
  }

  advance(ms: number): void {
    this.ms += ms;
  }
}
