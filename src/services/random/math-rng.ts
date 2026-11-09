// Адаптер порта Rng для игры: Math.random. Ядро о нём не знает (docs/architecture.md, «Ядро: GameCore»);
// в тестах и sim вместо него seeded-генератор из core/random.ts.
import type { Rng } from '../../core/ports';

export class MathRng implements Rng {
  next(): number {
    return Math.random();
  }
}
