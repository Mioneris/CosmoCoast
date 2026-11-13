// Карта «событие ядра → слоты звука» (spec «Звук», docs/requests/to-audio.md). Чистые функции: что,
// с каким сдвигом высоты и с какой задержкой играть; громкость, лимит голосов и сами файлы — адаптер AudioPort.
// Ноты тапа выбирает модель мелодии (melody.ts); здесь только слоты. Сдвиг высоты — строй трека (tuneCents), в пределах ±2 полутонов.
import type { GameEvent } from '../../core/events';
import type { Config, Tier } from '../../data/types';
import { noteSlot, type SoundSlot, type SoundSource } from '../../services/ports';

export interface SoundCue {
  readonly slot: SoundSlot;
  readonly semitones: number;
  readonly delayMs: number;
  /** Громкость вместо усиления слота, дБ (мотив открытия). */
  readonly gainDb?: number;
  /** Группа источника (Ф23): тап, мотив, искра, арпеджио ★★. */
  readonly source: SoundSource;
}

/** Предел сдвига высоты записи (spec «Звук», допущение 09.11). */
export const MAX_SHIFT_SEMITONES = 2;

/** Верхняя граница набора pop-note-* (C6): выше акцент уходит октавой вниз. */
const MAX_NOTE_MIDI = 84;

/** Нота-акцент редких тел: октавой выше данной (midi + 12); не помещается в набор (> C6) — октавой ниже. */
export function accentMidi(midi: number): number {
  return midi + 12 > MAX_NOTE_MIDI ? midi - 12 : midi + 12;
}

/**
 * Слои одного лопания по нотам модели мелодии (midi), tune — строй трека, полутоны.
 * Новая карточка (Ф24): нота тапа не играет, акцент ★ тоже (звучит один мотив); ★★ — арпеджио и акцент остаются.
 * ★ открытого вида — нота и акцент через sparkDelayMs.rare; ★★ — арпеджио и акцент после последней ноты арпеджио.
 */
export function popCues(tier: Tier, midis: readonly number[], tune: number, audio: Config['audio'], isNewCard = false): SoundCue[] {
  if (tier !== 'legend') {
    if (isNewCard) return [];
    const [midi] = midis;
    if (midi === undefined) return [];
    const tap: SoundCue = { slot: noteSlot(midi), semitones: tune, delayMs: 0, source: 'tap' };
    if (tier !== 'rare') return [tap];
    return [tap, accentCue(midi, tune, audio.sparkDelayMs.rare, audio)];
  }
  const arp: SoundCue[] = midis.map((midi, i) => ({ slot: noteSlot(midi), semitones: tune, delayMs: i * audio.legendArp.gapMs, source: 'arp' }));
  const last = midis[midis.length - 1];
  if (last === undefined) return arp;
  return [...arp, accentCue(last, tune, (midis.length - 1) * audio.legendArp.gapMs + audio.sparkDelayMs.legend, audio)];
}

function accentCue(midi: number, tune: number, delayMs: number, audio: Config['audio']): SoundCue {
  return { slot: noteSlot(accentMidi(midi)), semitones: tune, delayMs, gainDb: audio.accent.gainDb, source: 'spark' };
}

/** Мотив открытия: две ноты подряд (V, затем тоника выше), общий строй трека и своя громкость; два голоса, ToneGate не применяется. */
export function discoveryCues(motif: readonly number[], tune: number, newCard: Config['audio']['newCard']): SoundCue[] {
  return motif.map((midi, i) => ({ slot: noteSlot(midi), semitones: tune, delayMs: newCard.delayMs + i * newCard.noteGapMs, gainDb: newCard.gainDb, source: 'motif' }));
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
