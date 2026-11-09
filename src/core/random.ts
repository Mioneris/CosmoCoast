// Случайность ядра поверх порта Rng: seeded-генератор для тестов и sim и общие броски.
// Math.random в core запрещён (ESLint): в игре Rng реализует адаптер снаружи.
import type { Rng } from './ports';

/** Детерминированный генератор mulberry32: один сид — одна и та же последовательность. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

/** Равномерное число в [min, max). */
export function uniform(rng: Rng, min: number, max: number): number {
  return min + (max - min) * rng.next();
}

/** Целое в [min, max] включительно. */
export function randomInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng.next() * (max - min + 1));
}

/** Истина с вероятностью p. */
export function chance(rng: Rng, p: number): boolean {
  return rng.next() < p;
}

/** Знак +1 или −1 с равной вероятностью. */
export function randomSign(rng: Rng): 1 | -1 {
  return rng.next() < 0.5 ? -1 : 1;
}

/** Случайный элемент с весами. Веса ≤ 0 не выпадают. */
export function pickWeighted<T>(rng: Rng, items: readonly T[], weight: (item: T) => number): T {
  let total = 0;
  for (const item of items) total += Math.max(0, weight(item));
  if (items.length === 0 || total <= 0) throw new Error('pickWeighted: нет элементов с положительным весом');
  let roll = rng.next() * total;
  for (const item of items) {
    const w = Math.max(0, weight(item));
    if (roll < w) return item;
    roll -= w;
  }
  // Погрешность плавающей точки: последний элемент с положительным весом.
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i] as T;
    if (weight(item) > 0) return item;
  }
  throw new Error('pickWeighted: недостижимо');
}

/** Случайный элемент с равными весами. */
export function pickOne<T>(rng: Rng, items: readonly T[]): T {
  return pickWeighted(rng, items, () => 1);
}
