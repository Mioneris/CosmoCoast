// Очередь порций фоновой сборки экранов (docs/spec.md, «Экраны без подвисания»): шаги выполняются по кадрам,
// не дольше бюджета работы за кадр. Чистая логика: часы приходят снаружи, Phaser не нужен.
export interface WarmupStep {
  readonly name: string;
  readonly run: () => void;
}

/** Бюджет работы за кадр, мс (spec «Экраны без подвисания»). */
export const WARMUP_BUDGET_MS = 8;

export class WarmupQueue {
  private readonly steps: WarmupStep[] = [];

  /** Шаг в конец очереди. */
  add(name: string, run: () => void): void {
    this.steps.push({ name, run });
  }

  /** Шаги, порождённые шагом, идут сразу за ним (до остальной очереди). */
  addNext(name: string, run: () => void, offset = 0): void {
    this.steps.splice(offset, 0, { name, run });
  }

  get remaining(): number {
    return this.steps.length;
  }

  get done(): boolean {
    return this.steps.length === 0;
  }

  /**
   * Шаги, пока не вышел бюджет; хотя бы один шаг за вызов, если очередь не пуста (иначе длинный шаг встал бы навсегда).
   * Возвращает число выполненных шагов.
   */
  run(budgetMs: number, nowMs: () => number): number {
    const start = nowMs();
    let count = 0;
    while (this.steps.length > 0 && (count === 0 || nowMs() - start < budgetMs)) {
      this.steps.shift()?.run();
      count += 1;
    }
    return count;
  }

  /** Достроить остаток сразу (игрок открыл экран раньше конца прогрева). */
  flush(): number {
    let count = 0;
    while (this.steps.length > 0) {
      this.steps.shift()?.run();
      count += 1;
    }
    return count;
  }
}
