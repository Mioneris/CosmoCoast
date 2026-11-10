// Карта «событие ядра → слоты звука» (spec «Звук», docs/requests/to-audio.md). Чистые функции: что,
// с каким сдвигом высоты и с какой задержкой играть; громкость, лимит голосов и сами файлы — адаптер AudioPort.
// Сдвиг высоты — playbackRate записи, не больше ±2 полутонов; исключение — арпеджио ★★ (audio.legendArp).
import type { GameEvent } from '../../core/events';
import type { Config, Kind, SizeClass, Tier } from '../../data/types';
import { SOUND_SLOTS, type SoundSlot } from '../../services/ports';

export interface SoundCue {
  readonly slot: SoundSlot;
  readonly semitones: number;
  readonly delayMs: number;
}

/** Предел сдвига высоты записи (spec «Звук», допущение 09.11). */
export const MAX_SHIFT_SEMITONES = 2;

/** Размер сдвигает тон на ступень пентатоники: S выше, L ниже (Допущение Ф8: ступень = 2 полутона, в пределе ±2). */
export const SIZE_SEMITONES: Readonly<Record<SizeClass, number>> = { S: 2, M: 0, L: -2 };

/** Слот тона по типу тела; у корабля (только ★★) своего тона нет — звучит арпеджио. */
const POP_SLOT: Readonly<Record<Kind, SoundSlot | null>> = {
  comet: 'pop-comet',
  star: 'pop-star',
  planet: 'pop-planet',
  asteroid: 'pop-asteroid',
  meteor: 'pop-meteor',
  junk: 'pop-junk',
  anomaly: 'pop-anomaly',
  ship: null,
};

export interface PopSound {
  readonly kind: Kind;
  readonly tier: Tier;
  readonly size: SizeClass;
  /** Лопание волной сверхновой: номер тела в волне и их число; null — обычный тап. */
  readonly wave: { readonly index: number; readonly count: number } | null;
}

const isSoundSlot = (slot: string): slot is SoundSlot => (SOUND_SLOTS as readonly string[]).includes(slot);
const clampShift = (semitones: number): number => Math.max(-MAX_SHIFT_SEMITONES, Math.min(MAX_SHIFT_SEMITONES, semitones));

/** Волна сверхновой: тоны идут вверх, от −2 до +2 полутонов по порядку тел (в пределе сдвига записи). */
export function waveSemitones(index: number, count: number): number {
  if (count <= 1) return 0;
  const k = Math.max(0, Math.min(1, index / (count - 1)));
  return Math.round(-MAX_SHIFT_SEMITONES + 2 * MAX_SHIFT_SEMITONES * k);
}

/** Слои одного лопания: тон типа; ★ — ещё колокольчик и искра; ★★ — арпеджио из pop-rare и искра. */
export function popCues(pop: PopSound, audio: Config['audio']): SoundCue[] {
  if (pop.tier === 'legend') {
    const arp = audio.legendArp;
    const notes: SoundCue[] = isSoundSlot(arp.slot) ? arp.semitones.map((semitones, i) => ({ slot: arp.slot as SoundSlot, semitones, delayMs: i * arp.gapMs })) : [];
    return [...notes, { slot: 'pop-legend-spark', semitones: 0, delayMs: audio.sparkDelayMs.legend }];
  }
  const cues: SoundCue[] = [];
  const slot = POP_SLOT[pop.kind];
  const semitones = clampShift(pop.wave ? waveSemitones(pop.wave.index, pop.wave.count) : SIZE_SEMITONES[pop.size]);
  if (slot) cues.push({ slot, semitones, delayMs: 0 });
  if (pop.tier === 'rare') {
    cues.push({ slot: 'pop-rare', semitones: 0, delayMs: 0 }, { slot: 'pop-rare-spark', semitones: 0, delayMs: audio.sparkDelayMs.rare });
  }
  return cues;
}

/**
 * События без параметров тела: покупка и новая карточка. Гиперпрыжок сюда не входит: его звук стартует
 * вместе с анимацией (AudioDirector.hyperjumpStarted), а не на JumpStarted — между ними может идти реклама.
 */
export function eventSlot(event: GameEvent): SoundSlot | null {
  switch (event.type) {
    case 'SectorBought':
    case 'ThemeUnlocked':
    case 'TrackUnlocked':
      return 'ui-buy';
    case 'CardUnlocked':
      return 'ui-new-card';
    default:
      return null;
  }
}

/** Не чаще одного тона на minGapMs (audio.minToneGapMs); лишний тон пропускается. Волна идёт с gap 0. */
export class ToneGate {
  private lastMs = Number.NEGATIVE_INFINITY;

  allow(nowMs: number, minGapMs: number): boolean {
    if (nowMs - this.lastMs < minGapMs) return false;
    this.lastMs = nowMs;
    return true;
  }
}
