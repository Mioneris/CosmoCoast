// Детектор щелчков и перегрузов на выходе (Ф23, dev). Чистая логика: блок отсчётов → сколько щелчков и перегрузов.
// Работает в AudioWorklet (click-worklet.ts) и в тестах. Щелчок — скачок между соседними отсчётами, который
// намного больше обычного для этого звука: порог адаптивный (медленное среднее максимального скачка блока),
// чувствительность 1..10 из панели. Перегруз — отсчёт не ниже −0,1 дБFS.

/** −0,1 дБFS линейно. */
export const OVER_LEVEL = 10 ** (-0.1 / 20);
/** Скачок меньше этого не считается щелчком при любой чувствительности (тишина, тихий хвост). */
export const CLICK_FLOOR = 0.02;
/** Вес нового блока в медленном среднем: ≈ 0,4 с при блоке 128 отсчётов и 48 кГц. */
export const BASELINE_WEIGHT = 0.007;
export const SENSITIVITY_MIN = 1;
export const SENSITIVITY_MAX = 10;
export const SENSITIVITY_DEFAULT = 5;

/** Во сколько раз скачок должен превысить обычный: чувствительность 10 → ×2, 1 → ×11. */
export function clickRatio(sensitivity: number): number {
  const s = Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, sensitivity));
  return SENSITIVITY_MAX + 2 - s;
}

export interface BlockResult {
  /** 0 или 1: один щелчок на блок (≈ 2,7 мс), а не на отсчёт. */
  readonly clicks: number;
  /** Отсчётов не ниже OVER_LEVEL. */
  readonly overs: number;
  /** Пик блока, линейно. */
  readonly peak: number;
  /** Максимальный скачок между соседними отсчётами в блоке. */
  readonly maxStep: number;
}

export class ClickDetector {
  sensitivity = SENSITIVITY_DEFAULT;
  private readonly last: number[] = [];
  private baseline = -1;

  /** Блок по каналам (одинаковой длины). Последний отсчёт канала переносится в следующий блок. */
  process(channels: readonly Float32Array[]): BlockResult {
    let maxStep = 0;
    let peak = 0;
    let overs = 0;
    channels.forEach((data, ch) => {
      let prev = this.last[ch] ?? (data.length > 0 ? (data[0] ?? 0) : 0);
      for (let i = 0; i < data.length; i++) {
        const x = data[i] ?? 0;
        const step = Math.abs(x - prev);
        if (step > maxStep) maxStep = step;
        const a = Math.abs(x);
        if (a > peak) peak = a;
        if (a >= OVER_LEVEL) overs += 1;
        prev = x;
      }
      this.last[ch] = prev;
    });
    if (this.baseline < 0) {
      this.baseline = maxStep;
      return { clicks: 0, overs, peak, maxStep };
    }
    const click = maxStep > CLICK_FLOOR && maxStep > this.baseline * clickRatio(this.sensitivity);
    // щелчок не поднимает «обычный» уровень: иначе серия щелчков спрячет следующие
    if (!click) this.baseline += (maxStep - this.baseline) * BASELINE_WEIGHT;
    return { clicks: click ? 1 : 0, overs, peak, maxStep };
  }
}
