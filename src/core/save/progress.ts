// Постоянное состояние игрока — то, что пишется в сейв (docs/spec.md, «Сохранения»).
// Сессионное (тела, pity, ×2, подсказки на экране) живёт в GameCore и в сейв не попадает.
import type { HintFlags } from '../onboarding/hints';
import type { MusicState } from '../music/music';

export interface SaveFlags extends HintFlags {
  /** Тост «Атлас собран!» показан. */
  readonly atlasDone: boolean;
  /** Был хотя бы один гиперпрыжок (по полоске или после покупки). */
  readonly firstJump: boolean;
}

export const FLAG_KEYS = ['tapHint', 'atlasHint', 'jumpHint', 'atlasDone', 'firstJump'] as const satisfies readonly (keyof SaveFlags)[];

export interface Progress {
  dust: number;
  charge: number;
  sound: boolean;
  /** Открытые карточки: id → сколько раз лопнут вид. */
  species: Record<string, number>;
  /** Открытые сектора по возрастанию (всегда 1..max). */
  sectors: number[];
  sector: number;
  jumpProgress: number;
  themes: string[];
  theme: string;
  music: MusicState;
  flags: SaveFlags;
  /** Награда «Новый вид» выдана, тело ещё не лопнуто (spec «Новый вид»). */
  discoveryPending: boolean;
  /** Сектор с зарядом «Редкой находки» (награда получена, ★ ещё не лопнута) или null (spec «Сохранения»). */
  rareFind: number | null;
}

export const NO_FLAGS: SaveFlags = { tapHint: false, atlasHint: false, jumpHint: false, atlasDone: false, firstJump: false };

export function cardsCount(progress: Progress): number {
  return Object.keys(progress.species).length;
}
