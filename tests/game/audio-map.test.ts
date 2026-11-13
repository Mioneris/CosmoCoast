// Карта «событие → слоты» (spec «Звук»): тон по типу, ★ с искрой, ★★ арпеджио, лимит частоты тонов, волна.
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/events';
import { createSeededRng } from '../../src/core/random';
import { config, musicFile } from '../../src/data';
import type { Kind } from '../../src/data/types';
import { AudioDirector } from '../../src/game/audio-map/audio-director';
import { MAX_SHIFT_SEMITONES, ToneGate, discoveryCues, eventSlot, popCues } from '../../src/game/audio-map/audio-map';
import { discoveryMotif, parseKey, pentatonicNotes } from '../../src/game/audio-map/tonality';
import { NOTE_MIDI_MAX, NOTE_MIDI_MIN, noteSlot, type PlayOptions, type SoundSlot } from '../../src/services/ports';
import { SilentAudio } from '../../src/services/stub/audio-stub';

const audio = config.audio;

class RecordingAudio extends SilentAudio {
  readonly plays: { slot: SoundSlot; semitones: number; delayMs: number; gainDb?: number }[] = [];
  readonly calls: string[] = [];
  override play(slot?: SoundSlot, opts: PlayOptions = {}): void {
    if (slot) this.plays.push({ slot, semitones: opts.semitones ?? 0, delayMs: opts.delayMs ?? 0, ...(opts.gainDb !== undefined ? { gainDb: opts.gainDb } : {}) });
  }
  override setMusic(id?: string | null): void {
    this.calls.push(`music:${id}`);
  }
  override setMuted(muted?: boolean): void {
    this.calls.push(`muted:${muted}`);
  }
}

const spawned = (id: number, kind: Kind, size: 'S' | 'M' | 'L' = 'M'): GameEvent => ({ type: 'BodySpawned', body: { id, kind, size } } as unknown as GameEvent);
const popped = (id: number, tier: 'common' | 'rare' | 'legend' = 'common'): GameEvent =>
  ({ type: 'BodyPopped', id, speciesId: 'x', tier, x: 0, y: 0, dust: 1, charge: 1, isNewCard: false }) as GameEvent;

function director(): { d: AudioDirector; rec: RecordingAudio; clock: { now: number } } {
  const rec = new RecordingAudio();
  const clock = { now: 1000 };
  return { d: new AudioDirector({ audio: rec, config, tracks: musicFile.tracks, rng: createSeededRng(7), nowMs: () => clock.now }), rec, clock };
}

const cardUnlocked = { type: 'CardUnlocked', speciesId: 'x', tier: 'common', bonus: 10, atlas: { done: 1, total: 50 } } as unknown as GameEvent;

describe('мотив открытия', () => {
  it('для каждой тональности из music.json: [V, тоника выше], обе ноты в пентатонике трека и в наборе C4…C6', () => {
    for (const track of musicFile.tracks) {
      const tonality = parseKey(track.key);
      const [fifth, tonic] = discoveryMotif(tonality);
      expect(tonic, track.id).toBe(72 + tonality.tonic);
      expect(tonic - fifth, track.id).toBe(5);
      const notes = pentatonicNotes(tonality);
      for (const midi of [fifth, tonic]) {
        expect(notes, track.id).toContain(midi);
        expect(midi).toBeGreaterThanOrEqual(NOTE_MIDI_MIN);
        expect(midi).toBeLessThanOrEqual(NOTE_MIDI_MAX);
      }
    }
  });

  it('все 12 тоник и режимы (включая drone): ноты в наборе', () => {
    for (let tonic = 0; tonic < 12; tonic++) {
      for (const mode of ['major', 'minor', 'drone'] as const) {
        for (const midi of discoveryMotif({ tonic, mode })) expect(() => noteSlot(midi)).not.toThrow();
      }
    }
  });

  it('discoveryCues: две ноты с задержками delayMs и delayMs + noteGapMs, громкость newCard.gainDb, строй трека', () => {
    const cues = discoveryCues([67, 72], -0.41, audio.newCard);
    expect(cues).toEqual([
      { slot: 'pop-note-G4', semitones: -0.41, delayMs: audio.newCard.delayMs, gainDb: audio.newCard.gainDb, source: 'motif' },
      { slot: 'pop-note-C5', semitones: -0.41, delayMs: audio.newCard.delayMs + audio.newCard.noteGapMs, gainDb: audio.newCard.gainDb, source: 'motif' },
    ]);
  });

  it('CardUnlocked: директор играет V и тонику выше текущего трека со строем; без трека — C major', () => {
    const { d, rec } = director();
    d.handle([cardUnlocked]);
    expect(rec.plays.map((p) => p.slot)).toEqual(['pop-note-G4', 'pop-note-C5']);
    rec.plays.length = 0;
    d.start({ sound: true, track: 'space-echo' });
    d.handle([cardUnlocked]);
    expect(rec.plays.map((p) => p.slot)).toEqual(['pop-note-B4', 'pop-note-E5']);
    expect(rec.plays.every((p) => p.semitones === -0.41 && p.gainDb === audio.newCard.gainDb)).toBe(true);
    expect(rec.plays.map((p) => p.delayMs)).toEqual([audio.newCard.delayMs, audio.newCard.delayMs + audio.newCard.noteGapMs]);
  });

  it('мотив не режется ToneGate и не зависит от лопания открытого вида', () => {
    const { d, rec, clock } = director();
    d.handle([spawned(1, 'star'), spawned(2, 'star')]);
    d.handle([popped(1)]);
    d.handle([cardUnlocked]); // в тот же момент: ToneGate закрыт для тонов, мотив идёт
    expect(rec.plays.map((p) => p.slot)).toHaveLength(3);
    clock.now += 1000;
    rec.plays.length = 0;
    d.handle([popped(2)]);
    expect(rec.plays).toHaveLength(1);
    expect(rec.plays[0]?.gainDb).toBeUndefined();
  });
});

describe('popCues', () => {
  it('обычное лопание — одна нота модели, сдвиг = строй трека', () => {
    expect(popCues('common', [72], 0, audio)).toEqual([{ slot: 'pop-note-C5', semitones: 0, delayMs: 0, source: 'tap' }]);
    expect(popCues('common', [61], -0.41, audio)).toEqual([{ slot: 'pop-note-Cs4', semitones: -0.41, delayMs: 0, source: 'tap' }]);
  });

  it('★: нота и искра pop-rare-spark с задержкой audio.sparkDelayMs.rare', () => {
    const cues = popCues('rare', [67], 0, audio);
    expect(cues.map((c) => c.slot)).toEqual(['pop-note-G4', 'pop-rare-spark']);
    expect(cues.map((c) => c.delayMs)).toEqual([0, audio.sparkDelayMs.rare]);
  });

  it('★★: арпеджио нот с шагом audio.legendArp.gapMs и искра pop-legend-spark с задержкой sparkDelayMs.legend', () => {
    const cues = popCues('legend', [60, 62, 64, 67], 0, audio);
    expect(cues.map((c) => c.slot)).toEqual(['pop-note-C4', 'pop-note-D4', 'pop-note-E4', 'pop-note-G4', 'pop-legend-spark']);
    expect(cues.slice(0, 4).map((c) => c.delayMs)).toEqual([0, 1, 2, 3].map((i) => i * audio.legendArp.gapMs));
    // Ф23: группы источников для лаборатории — арпеджио ★★ и искра отдельно от нот тапа
    expect(cues.map((c) => c.source)).toEqual(['arp', 'arp', 'arp', 'arp', 'spark']);
    expect(cues.at(-1)?.delayMs).toBe(audio.sparkDelayMs.legend);
  });

  it('строй трека (tuneCents) сдвигает и ноты, и искры, не больше ±2 полутонов', () => {
    for (const tier of ['common', 'rare', 'legend'] as const) {
      for (const cue of popCues(tier, [72], -0.41, audio)) expect(cue.semitones).toBe(-0.41);
    }
    expect(MAX_SHIFT_SEMITONES).toBe(2);
  });
});

describe('eventSlot', () => {
  it('покупка и новая карточка; гиперпрыжок звучит по сигналу анимации, не по JumpStarted', () => {
    expect(eventSlot({ type: 'SectorBought', sector: 2, price: 120 })).toBe('ui-buy');
    expect(eventSlot({ type: 'ThemeUnlocked', id: 'aurora', via: 'dust' })).toBe('ui-buy');
    expect(eventSlot({ type: 'TrackUnlocked', id: 'space-echo', via: 'rewarded' })).toBe('ui-buy');
    expect(eventSlot(cardUnlocked)).toBeNull();
    expect(eventSlot({ type: 'JumpStarted', from: 1, to: 2, via: 'bar', clearedIds: [] })).toBeNull();
    expect(eventSlot({ type: 'ChargeFull' })).toBeNull();
  });
});

describe('ToneGate', () => {
  it('тон не чаще audio.minToneGapMs: лишний пропускается', () => {
    const gate = new ToneGate();
    const gap = audio.minToneGapMs;
    expect(gate.allow(0, gap)).toBe(true);
    expect(gate.allow(gap - 1, gap)).toBe(false);
    expect(gate.allow(gap, gap)).toBe(true);
    expect(gate.allow(gap + 10, 0)).toBe(true);
  });
});

describe('AudioDirector', () => {
  const noteSlots = (rec: RecordingAudio): string[] => rec.plays.map((p) => p.slot);

  it('два лопания подряд быстрее 60 мс дают один тон, после паузы — снова', () => {
    const { d, rec, clock } = director();
    d.handle([spawned(1, 'star'), spawned(2, 'comet'), spawned(3, 'planet')]);
    d.handle([popped(1)]);
    clock.now += config.audio.minToneGapMs - 1;
    d.handle([popped(2)]);
    clock.now += config.audio.minToneGapMs;
    d.handle([popped(3)]);
    expect(rec.plays).toHaveLength(2);
    expect(noteSlots(rec).every((s) => s.startsWith('pop-note-'))).toBe(true);
  });

  it('лопание даёт ноту набора; тип тела на звук не влияет', () => {
    const { d, rec, clock } = director();
    d.start({ sound: true, track: 'calm-ambient' });
    d.handle([spawned(1, 'comet'), spawned(2, 'junk')]);
    d.handle([popped(1)]);
    clock.now += 500;
    d.handle([popped(2)]);
    // первая нота после старта — «дом» C-мажора (C5), вторая — соседняя ступень пентатоники
    expect(noteSlots(rec)[0]).toBe('pop-note-C5');
    expect(['pop-note-A4', 'pop-note-D5', 'pop-note-G4', 'pop-note-E5']).toContain(noteSlots(rec)[1]);
  });

  it('★ — нота и искра, ★★ — четыре ноты вверх и искра', () => {
    const { d, rec, clock } = director();
    d.handle([spawned(1, 'star'), spawned(2, 'ship')]);
    d.handle([popped(1, 'rare')]);
    expect(noteSlots(rec).map((s) => s.startsWith('pop-note-'))).toEqual([true, false]);
    expect(noteSlots(rec)[1]).toBe('pop-rare-spark');
    rec.plays.length = 0;
    clock.now += 500;
    d.handle([popped(2, 'legend')]);
    expect(noteSlots(rec)).toHaveLength(5);
    expect(noteSlots(rec)[4]).toBe('pop-legend-spark');
  });

  it('смена трека меняет тональность со следующего тапа и строй (space-echo: −41 цент)', () => {
    const { d, rec, clock } = director();
    d.start({ sound: true, track: 'calm-ambient' });
    d.handle([{ type: 'TrackChanged', id: 'space-echo' }, spawned(1, 'star')]);
    d.handle([popped(1)]);
    // E-мажор: «дом» — E4, строй трека −0,41 полутона
    expect(rec.plays[0]).toMatchObject({ slot: 'pop-note-E4', semitones: -0.41 });
    clock.now += 100;
  });

  it('кнопка звука, смена трека, тап по кнопке, покупка и гиперпрыжок', () => {
    const { d, rec } = director();
    d.start({ sound: true, track: 'calm-ambient' });
    d.handle([{ type: 'SoundChanged', on: false }, { type: 'TrackChanged', id: 'space-echo' }]);
    d.uiTap();
    d.handle([{ type: 'SectorBought', sector: 2, price: 120 }, { type: 'JumpStarted', from: 1, to: 2, via: 'purchase', clearedIds: [] }]);
    d.hyperjumpStarted();
    expect(rec.calls).toEqual(['muted:false', 'music:calm-ambient', 'muted:true', 'music:space-echo']);
    expect(rec.plays.map((p) => p.slot)).toEqual(['ui-tap', 'ui-buy', 'hyperjump']);
  });

  it('тело без записи о спавне (снято прыжком) звука не даёт', () => {
    const { d, rec } = director();
    d.handle([spawned(1, 'star'), { type: 'JumpStarted', from: 1, to: 2, via: 'bar', clearedIds: [1] }]);
    rec.plays.length = 0;
    d.handle([popped(1)]);
    expect(rec.plays).toEqual([]);
  });
});
