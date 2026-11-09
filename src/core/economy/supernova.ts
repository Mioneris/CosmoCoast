// Волна сверхновой (docs/spec.md, «Сверхновая»): от центра наружу, лопание с шагом
// supernova.popIntervalMs; k-е тело лопается на k × шаг после старта (первое — сразу).
import type { Point } from '../../data/types';

export interface WaveTarget {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

/** Порядок волны: ближние к центру раньше. */
export function waveOrder(targets: readonly WaveTarget[], center: Point): number[] {
  return [...targets]
    .sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y))
    .map((t) => t.id);
}

export class SupernovaWave {
  private elapsedMs = 0;
  private next = 0;

  constructor(
    readonly ids: readonly number[],
    private readonly intervalMs: number,
  ) {}

  get done(): boolean {
    return this.next >= this.ids.length;
  }

  /** Id тел, которым пора лопнуть на этом шаге. */
  tick(dtMs: number): number[] {
    const due: number[] = [];
    while (!this.done && this.next * this.intervalMs <= this.elapsedMs) {
      const id = this.ids[this.next++];
      if (id !== undefined) due.push(id);
    }
    this.elapsedMs += dtMs;
    return due;
  }
}
