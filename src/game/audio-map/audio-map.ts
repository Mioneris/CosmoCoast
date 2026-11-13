// Карта «событие ядра → слоты звука» (spec «Звук», docs/requests/to-audio.md). Чистые функции: что,
// с каким сдвигом высоты и с какой задержкой играть; громкость, лимит голосов и сами файлы — адаптер AudioPort.
// Ноты тапа выбирает модель мелодии (melody.ts); здесь только слоты. Сдвиг высоты — строй трека (tuneCents), в пределах ±2 полутонов.
import type { GameEvent } from '../../core/events';
import type { Config, Tier } from '../../data/types';
import { noteSlot, type SoundSlot } from '../../services/ports';

export interface SoundCue {
  readonly slot: SoundSlot;
  readonly semitones: number;
  readonly delayMs: number;
  /** Громкость вместо усиления слота, дБ (мотив открытия). */
  readonly gainDb?: number;
}

/** Предел сдвига высоты записи (spec «Звук», допущение 09.11). */
export const MAX_SHIFT_SEMITONES = 2;

/** Слои одного лопания по нотам модели мелодии (midi): ★ — нота и искра; ★★ — арпеджио и искра; tune — строй трека, полутоны. */
export function popCues(tier: Tier, midis: readonly number[], tune: number, audio: Config['audio']): SoundCue[] {
  const notes: SoundCue[] = midis.map((midi, i) => ({ slot: noteSlot(midi), semitones: tune, delayMs: tier === 'legend' ? i * audio.legendArp.gapMs : 0 }));
  if (tier === 'rare') return [...notes, { slot: 'pop-rare-spark', semitones: tune, delayMs: audio.sparkDelayMs.rare }];
  if (tier === 'legend') return [...notes, { slot: 'pop-legend-spark', semitones: tune, delayMs: audio.sparkDelayMs.legend }];
  return notes;
}

/** Мотив открытия: две ноты подряд (V, затем тоника выше), общий строй трека и своя громкость; два голоса, ToneGate не применяется. */
export function discoveryCues(motif: readonly number[], tune: number, newCard: Config['audio']['newCard']): SoundCue[] {
  return motif.map((midi, i) => ({ slot: noteSlot(midi), semitones: tune, delayMs: newCard.delayMs + i * newCard.noteGapMs, gainDb: newCard.gainDb }));
}

/**
 * События без параметров тела: покупка (новая карточка — мотив, discoveryCues). Гиперпрыжок сюда не входит: его звук стартует
 * вместе с анимацией (AudioDirector.hyperjumpStarted), а не на JumpStarted — между ними может идти реклама.
 */
export function eventSlot(event: GameEvent): SoundSlot | null {
  switch (event.type) {
    case 'SectorBought':
    case 'ThemeUnlocked':
    case 'TrackUnlocked':
      return 'ui-buy';
    default:
      return null;
  }
}

/** Не чаще одного тона на minGapMs (audio.minToneGapMs); лишний тон пропускается. */
export class ToneGate {
  private lastMs = Number.NEGATIVE_INFINITY;

  allow(nowMs: number, minGapMs: number): boolean {
    if (nowMs - this.lastMs < minGapMs) return false;
    this.lastMs = nowMs;
    return true;
  }
}
