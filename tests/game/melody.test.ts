// Мелодия тапа (spec «Звук тапа: мелодия», вариант C): разбор key, пентатоника, блуждание, возврат к тонике, регистр.
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../src/core/random';
import { config, musicFile } from '../../src/data';
import { Melody } from '../../src/game/audio-map/melody';
import { homeIndex, parseKey, pentatonicNotes } from '../../src/game/audio-map/tonality';

const timing = { melody: config.audio.melody, idleMs: config.calm.idleSec * 1000 };
const melodyOf = (key: string, tuneCents = 0, seed = 1): Melody => {
  const m = new Melody(timing, createSeededRng(seed));
  m.setTrack(parseKey(key), tuneCents);
  return m;
};
const name = (midi: number): number => ((midi % 12) + 12) % 12;

describe('parseKey', () => {
  it('тоника и лад', () => {
    expect(parseKey('C major')).toEqual({ tonic: 0, mode: 'major' });
    expect(parseKey('A minor')).toEqual({ tonic: 9, mode: 'minor' });
    expect(parseKey('C drone')).toEqual({ tonic: 0, mode: 'drone' });
    expect(parseKey('F# minor')).toEqual({ tonic: 6, mode: 'minor' });
    expect(parseKey('Bb major')).toEqual({ tonic: 10, mode: 'major' });
  });
  it('мусор — ошибка', () => {
    for (const bad of ['', 'H major', 'C', 'C lydian']) expect(() => parseKey(bad)).toThrow();
  });
});

describe('pentatonicNotes', () => {
  it('C major и C drone: C D E G A; A minor: A C D E G; C minor: C Eb F G Bb', () => {
    const pcs = (key: string): number[] => [...new Set(pentatonicNotes(parseKey(key)).map(name))].sort((a, b) => a - b);
    expect(pcs('C major')).toEqual([0, 2, 4, 7, 9]);
    expect(pcs('C drone')).toEqual([0, 2, 4, 7, 9]);
    expect(pcs('A minor')).toEqual([0, 2, 4, 7, 9]);
    expect(pcs('C minor')).toEqual([0, 3, 5, 7, 10]);
  });
  it('ноты в пределах C4…C6, по возрастанию, у каждого трека каталога', () => {
    for (const track of musicFile.tracks) {
      const notes = pentatonicNotes(parseKey(track.key));
      expect(Math.min(...notes), track.id).toBeGreaterThanOrEqual(60);
      expect(Math.max(...notes), track.id).toBeLessThanOrEqual(84);
      expect([...notes].sort((a, b) => a - b)).toEqual(notes);
    }
  });
  it('«дом» — тоника, ближайшая к G4: C5 в C-мажоре, G4 в G-мажоре', () => {
    for (const [key, home] of [['C major', 72], ['G major', 67], ['E major', 64]] as const) {
      const t = parseKey(key);
      expect(pentatonicNotes(t)[homeIndex(pentatonicNotes(t), t)], key).toBe(home);
    }
  });
});

describe('Melody', () => {
  it('первая нота — «дом»; шаги по набору ±1 (чаще) и ±2 (реже), всегда в пределах C4…C6', () => {
    const m = melodyOf('C major');
    const notes = pentatonicNotes(parseKey('C major'));
    expect(m.next('M', 0)).toBe(72);
    let prev = notes.indexOf(72);
    const steps = { 1: 0, 2: 0 } as Record<number, number>;
    for (let t = 1; t <= 10_000; t++) {
      const i = notes.indexOf(m.next('M', t * 500));
      expect(i).toBeGreaterThanOrEqual(0);
      const d = Math.abs(i - prev);
      expect([1, 2]).toContain(d);
      steps[d] = (steps[d] ?? 0) + 1;
      prev = i;
    }
    expect(steps[1]).toBeGreaterThan((steps[2] ?? 0) * 1.5);
    expect(steps[2]).toBeGreaterThan(1000);
  });

  it('после паузы ≥ calm.idleSec мелодия возвращается к «дому»; короче паузы — продолжает', () => {
    const m = melodyOf('C major');
    m.next('M', 0);
    let t = 0;
    for (let i = 0; i < 6; i++) m.next('M', (t += 400));
    expect(m.next('M', t + timing.idleMs)).toBe(72);
    const a = melodyOf('C major', 0, 5);
    a.next('M', 0);
    const b = melodyOf('C major', 0, 5);
    b.next('M', 0);
    expect(a.next('M', timing.idleMs - 1)).toBe(b.next('M', 400));
  });

  it('размер сдвигает регистр: S — октава вверх, L — вниз, в пределах набора, иначе нота не сдвигается', () => {
    const at = (size: 'S' | 'M' | 'L'): number => melodyOf('C major').next(size, 0);
    expect(at('M')).toBe(72);
    expect(at('S')).toBe(84);
    expect(at('L')).toBe(60);
    // у верхнего края сдвиг вверх невозможен — играет несдвинутая нота
    const m = melodyOf('C major', 0, 3);
    for (let t = 0; t < 2000; t++) {
      const midi = m.next(t % 3 === 0 ? 'S' : t % 3 === 1 ? 'L' : 'M', t * 500);
      expect(midi).toBeGreaterThanOrEqual(60);
      expect(midi).toBeLessThanOrEqual(84);
    }
  });

  it('тот же сид — та же мелодия', () => {
    const run = (): number[] => {
      const m = melodyOf('G major', 0, 42);
      return Array.from({ length: 20 }, (_, i) => m.next('M', i * 400));
    };
    expect(run()).toEqual(run());
  });

  it('смена трека: новая тональность и «дом» со следующего тапа; строй tuneCents в полутонах', () => {
    const m = melodyOf('C major');
    m.next('M', 0);
    m.next('M', 400);
    m.setTrack(parseKey('E major'), -41);
    expect(m.tuneSemitones).toBeCloseTo(-0.41, 5);
    expect(m.next('M', 800)).toBe(64);
    m.setTrack(parseKey('C minor'), 0);
    expect(m.tuneSemitones).toBe(0);
    const notes = pentatonicNotes(parseKey('C minor'));
    for (let t = 0; t < 200; t++) expect(notes).toContain(m.next('M', 1200 + t * 400));
  });

  it('арпеджио: notes нот пентатоники строго вверх; у верхнего края старт ниже', () => {
    const notes = pentatonicNotes(parseKey('C major'));
    const n = config.audio.legendArp.notes;
    for (let seed = 1; seed <= 40; seed++) {
      const m = melodyOf('C major', 0, seed);
      for (const size of ['S', 'M', 'L'] as const) {
        const arp = m.arpeggio(size, seed * 100_000, n);
        expect(arp).toHaveLength(n);
        for (let i = 1; i < arp.length; i++) expect(arp[i]).toBeGreaterThan(arp[i - 1] ?? 0);
        for (const midi of arp) expect(notes).toContain(midi);
      }
    }
  });
});
