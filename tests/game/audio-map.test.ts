// Карта «событие → слоты» (spec «Звук»): тон по типу, ★ с искрой, ★★ арпеджио, лимит частоты тонов, волна.
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/events';
import { config } from '../../src/data';
import type { Kind } from '../../src/data/types';
import { AudioDirector } from '../../src/game/audio-map/audio-director';
import { MAX_SHIFT_SEMITONES, ToneGate, eventSlot, popCues } from '../../src/game/audio-map/audio-map';
import type { PlayOptions, SoundSlot } from '../../src/services/ports';
import { SilentAudio } from '../../src/services/stub/audio-stub';

const audio = config.audio;

class RecordingAudio extends SilentAudio {
  readonly plays: { slot: SoundSlot; semitones: number; delayMs: number }[] = [];
  readonly calls: string[] = [];
  override play(slot?: SoundSlot, opts: PlayOptions = {}): void {
    if (slot) this.plays.push({ slot, semitones: opts.semitones ?? 0, delayMs: opts.delayMs ?? 0 });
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
  return { d: new AudioDirector({ audio: rec, config, nowMs: () => clock.now }), rec, clock };
}

describe('popCues', () => {
  it('у каждого типа тела свой слот pop-<тип>', () => {
    const kinds: Kind[] = ['comet', 'star', 'planet', 'asteroid', 'meteor', 'junk', 'anomaly'];
    for (const kind of kinds) {
      expect(popCues({ kind, tier: 'common', size: 'M' }, audio)).toEqual([{ slot: `pop-${kind}`, semitones: 0, delayMs: 0 }]);
    }
  });

  it('размер сдвигает тон на ступень: S выше, L ниже, не больше ±2 полутонов', () => {
    const shift = (size: 'S' | 'M' | 'L'): number => popCues({ kind: 'star', tier: 'common', size }, audio)[0]?.semitones ?? NaN;
    expect(shift('S')).toBeGreaterThan(0);
    expect(shift('M')).toBe(0);
    expect(shift('L')).toBeLessThan(0);
    for (const size of ['S', 'M', 'L'] as const) expect(Math.abs(shift(size))).toBeLessThanOrEqual(MAX_SHIFT_SEMITONES);
  });

  it('★: тон типа + pop-rare + искра pop-rare-spark с задержкой audio.sparkDelayMs.rare', () => {
    const cues = popCues({ kind: 'planet', tier: 'rare', size: 'M' }, audio);
    expect(cues.map((c) => c.slot)).toEqual(['pop-planet', 'pop-rare', 'pop-rare-spark']);
    expect(cues.map((c) => c.delayMs)).toEqual([0, 0, audio.sparkDelayMs.rare]);
  });

  it('★★: арпеджио из четырёх нот pop-rare (audio.legendArp) + pop-legend-spark с задержкой sparkDelayMs.legend', () => {
    const cues = popCues({ kind: 'ship', tier: 'legend', size: 'L' }, audio);
    const notes = cues.filter((c) => c.slot === audio.legendArp.slot);
    expect(notes).toHaveLength(4);
    expect(notes.map((c) => c.semitones)).toEqual(audio.legendArp.semitones);
    expect(notes.map((c) => c.delayMs)).toEqual([0, 1, 2, 3].map((i) => i * audio.legendArp.gapMs));
    expect(cues.at(-1)).toEqual({ slot: 'pop-legend-spark', semitones: 0, delayMs: audio.sparkDelayMs.legend });
    expect(cues).toHaveLength(5);
  });

  it('кроме арпеджио, ни один сдвиг не выходит за ±2 полутона', () => {
    for (const tier of ['common', 'rare'] as const) {
      for (const size of ['S', 'M', 'L'] as const) {
        for (const cue of popCues({ kind: 'comet', tier, size }, audio)) expect(Math.abs(cue.semitones)).toBeLessThanOrEqual(MAX_SHIFT_SEMITONES);
      }
    }
  });

});

describe('eventSlot', () => {
  it('покупка и новая карточка; гиперпрыжок звучит по сигналу анимации, не по JumpStarted', () => {
    expect(eventSlot({ type: 'SectorBought', sector: 2, price: 120 })).toBe('ui-buy');
    expect(eventSlot({ type: 'ThemeUnlocked', id: 'aurora', via: 'dust' })).toBe('ui-buy');
    expect(eventSlot({ type: 'TrackUnlocked', id: 'space-echo', via: 'rewarded' })).toBe('ui-buy');
    expect(eventSlot({ type: 'CardUnlocked', speciesId: 'x', tier: 'common', bonus: 10, atlas: { done: 1, total: 50 } } as unknown as GameEvent)).toBe('ui-new-card');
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
  it('два лопания подряд быстрее 60 мс дают один тон, после паузы — снова', () => {
    const { d, rec, clock } = director();
    d.handle([spawned(1, 'star'), spawned(2, 'comet'), spawned(3, 'planet')]);
    d.handle([popped(1)]);
    clock.now += config.audio.minToneGapMs - 1;
    d.handle([popped(2)]);
    clock.now += config.audio.minToneGapMs;
    d.handle([popped(3)]);
    expect(rec.plays.map((p) => p.slot)).toEqual(['pop-star', 'pop-planet']);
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
