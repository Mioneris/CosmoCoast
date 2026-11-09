// Разрешённое: core берёт типы из data и порты, игра — строки через t().
import type { Species } from '../data/types';
import type { Rng } from './ports';

export function pick(items: readonly Species[], rng: Rng): Species | undefined {
  return items[Math.floor(rng.next() * items.length)];
}
