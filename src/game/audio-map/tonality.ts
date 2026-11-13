// Тональность трека (music.json → key) и набор нот тапа: пентатоника тоники в пределах C4…C6.
// Чистые функции. major и drone дают мажорную пентатонику тоники, minor — минорную (spec «Звук тапа: мелодия»).
import { NOTE_MIDI_MAX, NOTE_MIDI_MIN } from '../../services/ports';

export type Mode = 'major' | 'minor' | 'drone';

export interface Tonality {
  /** Класс высоты тоники: 0 = C … 11 = B. */
  readonly tonic: number;
  readonly mode: Mode;
}

const LETTER_PITCH: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PENTATONIC: Readonly<Record<'major' | 'minor', readonly number[]>> = { major: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] };

/** Тональность по умолчанию, пока трек неизвестен. */
export const DEFAULT_TONALITY: Tonality = { tonic: 0, mode: 'major' };

/** «C major», «A minor», «C drone», «F# minor», «Bb major». Неверная запись — ошибка. */
export function parseKey(text: string): Tonality {
  const match = /^\s*([A-G])([#♯b♭]?)\s+(major|minor|drone)\s*$/.exec(text);
  const letter = match?.[1];
  const mode = match?.[3] as Mode | undefined;
  if (!match || letter === undefined || mode === undefined) throw new Error(`key: не разобрать «${text}»`);
  const accidental = match[2] === '#' || match[2] === '♯' ? 1 : match[2] === '' ? 0 : -1;
  return { tonic: (((LETTER_PITCH[letter] ?? 0) + accidental) % 12 + 12) % 12, mode };
}

/** Ноты тапа (midi по возрастанию) в пределах набора файлов NOTE_MIDI_MIN…NOTE_MIDI_MAX. */
export function pentatonicNotes(tonality: Tonality): number[] {
  const degrees = PENTATONIC[tonality.mode === 'minor' ? 'minor' : 'major'];
  const notes: number[] = [];
  for (let midi = NOTE_MIDI_MIN; midi <= NOTE_MIDI_MAX; midi++) {
    if (degrees.includes((((midi - tonality.tonic) % 12) + 12) % 12)) notes.push(midi);
  }
  return notes;
}

/** Тоника второй ноты мотива открытия: C5 + класс высоты тоники (C5…B5). */
const MOTIF_TONIC_BASE_MIDI = 72;
/** V ступень лежит на чистую квинту выше тоники, то есть на 5 полутонов ниже тоники октавой выше. */
const MOTIF_FIFTH_BELOW = 5;

/** Мотив открытия (spec «Звук открытия»): [V ступень, тоника октавой выше] в тональности трека, midi. */
export function discoveryMotif(tonality: Tonality): [number, number] {
  const tonic = MOTIF_TONIC_BASE_MIDI + tonality.tonic;
  return [tonic - MOTIF_FIFTH_BELOW, tonic];
}

/** Опорная высота «домашней» ноты: G4. */
const HOME_TARGET_MIDI = 67;

/** Индекс «домашней» ноты в наборе: тоника, ближайшая к G4. */
export function homeIndex(notes: readonly number[], tonality: Tonality): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  notes.forEach((midi, i) => {
    if ((((midi - tonality.tonic) % 12) + 12) % 12 !== 0) return;
    const distance = Math.abs(midi - HOME_TARGET_MIDI);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}
