// Мелодия тапа (spec «Звук тапа: мелодия», вариант C): каждое лопание — следующая ступень пентатоники
// текущего трека. Случайное блуждание: шаг ±1 чаще, ±2 реже (веса audio.melody.stepWeights), на краю набора шаг идёт
// в обратную сторону; после паузы в тапах (calm.idleSec) — возврат к «домашней» ноте; размер тела сдвигает регистр
// на октаву (ступени audio.melody.registerSteps), если нота остаётся в наборе. Без Phaser, случайность через Rng.
import type { Rng } from '../../core/ports';
import type { Config, SizeClass } from '../../data/types';
import { DEFAULT_TONALITY, homeIndex, pentatonicNotes, type Tonality } from './tonality';

export interface MelodyTiming {
  readonly melody: Config['audio']['melody'];
  /** Пауза в тапах, после которой мелодия начинается заново (calm.idleSec, мс). */
  readonly idleMs: number;
}

export class Melody {
  private notes: readonly number[] = [];
  private home = 0;
  private position: number | null = null;
  private lastMs = Number.NEGATIVE_INFINITY;
  private tuneCents = 0;
  private current: Tonality = DEFAULT_TONALITY;

  constructor(private readonly timing: MelodyTiming, private readonly rng: Rng) {
    this.setTrack(DEFAULT_TONALITY, 0);
  }

  /** Новый трек: новая тональность и строй со следующего тапа, блуждание начнётся с «дома». */
  setTrack(tonality: Tonality, tuneCents: number): void {
    this.current = tonality;
    this.notes = pentatonicNotes(tonality);
    this.home = homeIndex(this.notes, tonality);
    this.tuneCents = tuneCents;
    this.position = null;
  }

  /** Тональность текущего трека (источник и для мелодии тапа, и для мотива открытия). */
  get tonality(): Tonality {
    return this.current;
  }

  /** Сдвиг нот трека относительно A=440, полутоны (дробные). */
  get tuneSemitones(): number {
    return this.tuneCents / 100;
  }

  /** Нота (midi) для лопания тела размера size в момент nowMs. */
  next(size: SizeClass, nowMs: number): number {
    const last = this.notes.length - 1;
    const restart = this.position === null || nowMs - this.lastMs >= this.timing.idleMs;
    this.position = restart ? this.home : this.step(this.position ?? this.home, last);
    this.lastMs = nowMs;
    return this.noteAt(this.shifted(this.position, size, last));
  }

  /** count нот пентатоники по возрастанию, начиная с ноты этого лопания; не хватает ступеней вверх — старт ниже. */
  arpeggio(size: SizeClass, nowMs: number, count: number): number[] {
    const last = this.notes.length - 1;
    this.next(size, nowMs);
    const from = Math.max(0, Math.min(this.shifted(this.position ?? this.home, size, last), last - (count - 1)));
    return Array.from({ length: count }, (_, i) => this.noteAt(Math.min(last, from + i)));
  }

  private step(position: number, last: number): number {
    const [w1 = 1, w2 = 0] = this.timing.melody.stepWeights;
    const size = this.rng.next() * (w1 + w2) < w1 ? 1 : 2;
    const direction = this.rng.next() < 0.5 ? -1 : 1;
    let next = position + direction * size;
    if (next < 0 || next > last) next = position - direction * size;
    return Math.max(0, Math.min(last, next));
  }

  private shifted(position: number, size: SizeClass, last: number): number {
    const target = position + this.timing.melody.registerSteps[size];
    return target >= 0 && target <= last ? target : position;
  }

  private noteAt(index: number): number {
    return this.notes[index] ?? this.notes[0] ?? 60;
  }
}
