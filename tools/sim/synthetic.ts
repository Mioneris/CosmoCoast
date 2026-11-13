// Синтетический каталог для sim (Ф21, `-- --counts 8,10,14,18,23`): до Ф22 заменял настоящие 73 вида; теперь — для других размеров каталога;
// число видов каждого сектора доводится клонами из его собственного списка по кругу (id с суффиксом -x<N>).
// ★ в секторе — доля ★ исходного сектора (минимум 1, если ★ в нём были), недостающие ★ получают первые клоны,
// остальные клоны обычные; ★★ не клонируются и остаются прежними.
import type { GameData } from '../../src/core/game-data';
import type { Species } from '../../src/data/types';

export function parseCounts(text: string, sectorCount: number): number[] {
  const counts = text.split(',').map((part) => Number(part.trim()));
  if (counts.length !== sectorCount || counts.some((n) => !Number.isInteger(n) || n <= 0)) {
    throw new Error(`--counts: нужно ${sectorCount} целых > 0 через запятую, получено «${text}»`);
  }
  return counts;
}

export function cloneSector(own: readonly Species[], count: number): Species[] {
  if (count < own.length) throw new Error(`--counts: в секторе уже ${own.length} видов, просят ${count}`);
  const sources = own.filter((s) => s.tier !== 'legend');
  const need = count - own.length;
  if (need > 0 && sources.length === 0) throw new Error('--counts: в секторе нечего клонировать');
  const origRare = own.filter((s) => s.tier === 'rare').length;
  const rareQuota = origRare > 0 ? Math.max(1, Math.round((count * origRare) / own.length)) : 0;
  const extraRare = Math.min(need, Math.max(0, rareQuota - origRare));
  const clones = Array.from({ length: need }, (_, i): Species => {
    const src = sources[i % sources.length] as Species;
    return { ...src, id: `${src.id}-x${i + 1}`, tier: i < extraRare ? 'rare' : 'common' };
  });
  return [...own, ...clones];
}

/** Копия данных с каталогом, где в секторе N ровно counts[N − 1] видов. */
export function withCounts(data: GameData, counts: readonly number[]): GameData {
  const species = counts.flatMap((count, i) => cloneSector(data.species.filter((s) => s.sector === i + 1), count));
  return { ...data, species };
}
