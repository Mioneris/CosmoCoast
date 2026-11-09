import { describe, expect, it } from 'vitest';
import { ManualClock } from '../../src/core/clock';
import { createSeededRng, pickWeighted, randomInt } from '../../src/core/random';

describe('seeded Rng', () => {
  it('один сид — одна последовательность, разные сиды — разные', () => {
    const seq = (seed: number): number[] => {
      const rng = createSeededRng(seed);
      return Array.from({ length: 5 }, () => rng.next());
    };
    expect(seq(7)).toEqual(seq(7));
    expect(seq(7)).not.toEqual(seq(8));
  });

  it('числа в [0, 1)', () => {
    const rng = createSeededRng(3);
    for (let i = 0; i < 10_000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('randomInt включает обе границы', () => {
    const rng = createSeededRng(5);
    const seen = new Set(Array.from({ length: 2000 }, () => randomInt(rng, 0, 3)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });

  it('pickWeighted не выбирает нулевой вес и соблюдает пропорцию', () => {
    const rng = createSeededRng(9);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 20_000; i++) counts[pickWeighted(rng, ['a', 'b', 'c'] as const, (k) => ({ a: 1, b: 3, c: 0 })[k])]++;
    expect(counts.c).toBe(0);
    expect(counts.b / counts.a).toBeGreaterThan(2.7);
    expect(counts.b / counts.a).toBeLessThan(3.3);
  });
});

describe('ManualClock', () => {
  it('время двигает только вызывающий', () => {
    const clock = new ManualClock(100);
    expect(clock.nowMs()).toBe(100);
    clock.advance(50);
    expect(clock.nowMs()).toBe(150);
  });
});
