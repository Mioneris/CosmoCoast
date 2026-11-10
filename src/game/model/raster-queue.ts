// Очередь растеризации текстур (docs/spec.md: «не больше 4 за кадр»). Два этапа: decode — асинхронный, без
// лимита (браузер разбирает SVG вне кадра), register — синхронный, не больше `max` за вызов pump(). Чистая
// логика: декодер и регистратор приходят снаружи, поэтому очередь тестируется без графики.
export interface RasterJob<Req> {
  readonly key: string;
  readonly request: Req;
  /** Меньше — раньше: 0 — тело уже летит, 1 — прогрев, 2 — фоновая догрузка. */
  priority: number;
}

/** Приоритет фоновой догрузки (после первого кадра): тянется медленнее прогрева. */
export const BACKGROUND_PRIORITY = 2;

export class RasterQueue<Req, Src> {
  private readonly known = new Set<string>();
  private readonly waiting: RasterJob<Req>[] = [];
  private readonly decoded = new Map<string, { job: RasterJob<Req>; source: Src | null }>();
  private readonly done = new Set<string>();

  constructor(
    private readonly decode: (request: Req) => Promise<Src>,
    private readonly register: (key: string, request: Req, source: Src | null) => void,
  ) {}

  /** Ключ уже собран или стоит в очереди. */
  has(key: string): boolean {
    return this.known.has(key);
  }

  isReady(key: string): boolean {
    return this.done.has(key);
  }

  /** Всего ключей поставлено. */
  get size(): number {
    return this.known.size;
  }

  /** Число задач, ещё не зарегистрированных. */
  get pending(): number {
    return this.known.size - this.done.size;
  }

  /** Поставить задачу; повторный ключ повышает приоритет, но не дублирует. */
  enqueue(key: string, request: Req, priority: number): void {
    if (this.known.has(key)) {
      this.raise(key, priority);
      return;
    }
    this.known.add(key);
    const job: RasterJob<Req> = { key, request, priority };
    this.waiting.push(job);
    void this.decode(request).then(
      (source) => this.decoded.set(key, { job: this.currentJob(job), source }),
      () => this.decoded.set(key, { job: this.currentJob(job), source: null }),
    );
  }

  /**
   * Зарегистрировать до max готовых к регистрации задач (по приоритету, затем по порядку постановки);
   * из них фоновых (priority ≥ BACKGROUND_PRIORITY) не больше backgroundMax.
   */
  pump(max: number, backgroundMax: number = max): number {
    const ready = [...this.decoded.values()].sort((a, b) => a.job.priority - b.job.priority || this.order(a.job) - this.order(b.job));
    let count = 0;
    let background = 0;
    for (const item of ready) {
      if (count >= max) break;
      const isBackground = item.job.priority >= BACKGROUND_PRIORITY;
      if (isBackground && background >= backgroundMax) continue;
      if (isBackground) background += 1;
      this.decoded.delete(item.job.key);
      this.removeWaiting(item.job.key);
      this.register(item.job.key, item.job.request, item.source);
      this.done.add(item.job.key);
      count += 1;
    }
    return count;
  }

  /** Забыть ключ (текстура выгружена): его можно поставить заново. Задача, ещё не собранная, отменяется. */
  forget(key: string): void {
    this.known.delete(key);
    this.done.delete(key);
    this.decoded.delete(key);
    this.removeWaiting(key);
  }

  private raise(key: string, priority: number): void {
    const job = this.waiting.find((j) => j.key === key);
    if (job && priority < job.priority) job.priority = priority;
  }

  private currentJob(job: RasterJob<Req>): RasterJob<Req> {
    return this.waiting.find((j) => j.key === job.key) ?? job;
  }

  private order(job: RasterJob<Req>): number {
    return this.waiting.findIndex((j) => j.key === job.key);
  }

  private removeWaiting(key: string): void {
    const i = this.waiting.findIndex((j) => j.key === key);
    if (i >= 0) this.waiting.splice(i, 1);
  }
}
