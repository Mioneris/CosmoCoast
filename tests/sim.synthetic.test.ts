// Синтетический каталог sim (Ф21, -- --counts) и таблица «сектора: когда закрыты».
import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { formatSectorClosure } from '../tools/sim/report';
import { simulate } from '../tools/sim/simulate';
import { parseCounts, withCounts } from '../tools/sim/synthetic';

const COUNTS = [8, 10, 14, 18, 23];
const synthetic = withCounts(gameData, COUNTS);
const inSector = (s: number) => synthetic.species.filter((x) => x.sector === s);

describe('sim: синтетический каталог --counts', () => {
  it('число видов по секторам и уникальные id с суффиксом -x<N>', () => {
    expect(COUNTS.map((_, i) => inSector(i + 1).length)).toEqual(COUNTS);
    expect(new Set(synthetic.species.map((s) => s.id)).size).toBe(synthetic.species.length);
    const clones = synthetic.species.filter((s) => /-x\d+$/.test(s.id));
    expect(clones.length).toBe(73 - gameData.species.length);
  });

  it('тиры: ★★ прежние три, ★ в секторе 1 нет, в остальных доля исходного и не меньше исходного', () => {
    expect(synthetic.species.filter((s) => s.tier === 'legend')).toHaveLength(3);
    expect(inSector(1).some((s) => s.tier === 'rare')).toBe(false);
    for (let s = 2; s <= 5; s++) {
      const was = gameData.species.filter((x) => x.sector === s && x.tier === 'rare').length;
      const now = inSector(s).filter((x) => x.tier === 'rare').length;
      expect(now).toBeGreaterThanOrEqual(Math.max(1, was));
    }
  });

  it('клон копирует вид-источник из того же сектора', () => {
    for (const c of synthetic.species.filter((s) => /-x\d+$/.test(s.id))) {
      const src = gameData.species.find((s) => c.id.startsWith(`${s.id}-x`));
      expect(src?.sector).toBe(c.sector);
      expect(src?.kind).toBe(c.kind);
    }
  });

  it('parseCounts отвергает чужую длину и не-числа; меньше исходного — ошибка', () => {
    expect(parseCounts('8,10,14,18,23', 5)).toEqual(COUNTS);
    expect(() => parseCounts('8,10', 5)).toThrow();
    expect(() => parseCounts('8,a,14,18,23', 5)).toThrow();
    expect(() => withCounts(gameData, [8, 5, 14, 18, 23])).toThrow();
  });

  it('прогон на синтетическом каталоге идёт, таблица секторов печатается', () => {
    const result = simulate({ data: synthetic, seed: 1, minutes: 15 });
    expect(Object.keys(result.cardMinute).length).toBeGreaterThan(20);
    const table = formatSectorClosure([result], synthetic.species, 5, 15);
    expect(table).toMatch(/\| 2 \| 9 \/ 1 \|/);
    expect(table).toMatch(/\| 5 \| .* \| — \|$/m);
  });
});
