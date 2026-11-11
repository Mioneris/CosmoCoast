// Живой хвост комет и метеоров (docs/STYLE.md, «Живой хвост»; config.json → flight.tailAnim): чистая функция
// формы хвоста по игровому времени. Колыхание — волна от головы к кончику, дыхание — длина, мерцание — alpha.
// Фазы у тела свои (от id), чтобы две кометы не колыхались синхронно. Без Phaser.
import type { Kind, TailAnimConfig } from '../../data/types';

const TAU = Math.PI * 2;

export interface TailPhases {
  readonly wave: number;
  readonly stretch: number;
  readonly flicker: number;
}

export interface TailShape {
  /** Поперечное смещение точек от головы (i = 0) к кончику, в долях текущей длины хвоста. */
  readonly offsets: readonly number[];
  /** Множитель длины хвоста (дыхание), около 1. */
  readonly length: number;
  readonly alpha: number;
}

/** Целочисленный хэш (Knuth) → [0, 1). */
function unit(n: number): number {
  let h = Math.imul(n | 0, 2654435761) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Три независимые фазы (рад) от id тела. */
export function tailPhases(id: number): TailPhases {
  return { wave: unit(id * 3 + 1) * TAU, stretch: unit(id * 3 + 2) * TAU, flicker: unit(id * 3 + 3) * TAU };
}

/** Форма хвоста в момент tMs игрового времени тела. */
export function tailShape(id: number, kind: Kind, tMs: number, cfg: TailAnimConfig): TailShape {
  const phases = tailPhases(id);
  const n = Math.max(2, Math.floor(cfg.ropePoints));
  const amp = cfg.waveAmp * (kind === 'meteor' ? cfg.meteorAmpFactor : 1);
  const offsets: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    offsets.push(i === 0 ? 0 : amp * s * Math.sin(TAU * (s / cfg.waveLength - tMs / cfg.wavePeriodMs) + phases.wave));
  }
  const k = 0.5 + 0.5 * Math.sin((TAU * tMs) / cfg.flicker.periodMs + phases.flicker);
  return {
    offsets,
    length: 1 + cfg.stretch * Math.sin((TAU * tMs) / cfg.stretchPeriodMs + phases.stretch),
    alpha: cfg.flicker.min + (cfg.flicker.max - cfg.flicker.min) * k,
  };
}
