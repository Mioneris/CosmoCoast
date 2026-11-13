// Звуковой режиссёр: слушает события ядра и зовёт AudioPort по карте audio-map.ts. Единственное место,
// где игра решает «что звучит»: тоны лопания (с лимитом частоты), покупка, мотив новой карточки, гиперпрыжок (по сигналу сцены),
// тап по кнопке, смена трека и кнопка звука. Без Phaser: время приходит функцией.
import type { GameEvent } from '../../core/events';
import type { Rng } from '../../core/ports';
import type { Config, MusicTrack, SizeClass, Tier } from '../../data/types';
import type { AudioPort } from '../../services/ports';
import { ToneGate, discoveryCues, eventSlot, popCues } from './audio-map';
import { Melody } from './melody';
import { DEFAULT_TONALITY, discoveryMotif, parseKey } from './tonality';

export interface AudioDirectorDeps {
  readonly audio: AudioPort;
  readonly config: Pick<Config, 'audio' | 'calm'>;
  /** Каталог треков: тональность и строй для мелодии тапа. */
  readonly tracks: readonly MusicTrack[];
  readonly rng: Rng;
  readonly nowMs: () => number;
}

export class AudioDirector {
  private readonly bodies = new Map<number, SizeClass>();
  private readonly gate = new ToneGate();
  private readonly melody: Melody;

  constructor(private readonly deps: AudioDirectorDeps) {
    this.melody = new Melody({ melody: deps.config.audio.melody, idleMs: deps.config.calm.idleSec * 1000 }, deps.rng);
  }

  /** Стартовое состояние из сейва: кнопка звука и текущий трек. */
  start(status: { readonly sound: boolean; readonly track: string }): void {
    this.deps.audio.setMuted(!status.sound);
    this.setTrack(status.track);
  }

  /** Кнопка сработала (ButtonPress, тап по плитке или строке экрана). */
  uiTap(): void {
    this.deps.audio.play('ui-tap', { source: 'ui' });
  }

  /** Анимация гиперпрыжка пошла (первый кадр в сцене игры): кусок файла hyperjump идёт вместе со вспышкой. */
  hyperjumpStarted(): void {
    this.deps.audio.play('hyperjump', { source: 'hyperjump' });
  }

  handle(events: readonly GameEvent[]): void {
    for (const e of events) this.onEvent(e);
  }

  private onEvent(e: GameEvent): void {
    const { audio } = this.deps;
    switch (e.type) {
      case 'BodySpawned':
        this.bodies.set(e.body.id, e.body.size);
        return;
      case 'BodyExpired':
        this.bodies.delete(e.id);
        return;
      case 'BodyPopped':
        this.onPop(e.id, e.tier, e.isNewCard);
        return;
      case 'SoundChanged':
        audio.setMuted(!e.on);
        return;
      case 'TrackChanged':
        this.setTrack(e.id);
        return;
      case 'CardUnlocked':
        this.onDiscovery();
        return;
      case 'JumpStarted':
        for (const id of e.clearedIds) this.bodies.delete(id);
        break;
      default:
        break;
    }
    const slot = eventSlot(e);
    if (slot) audio.play(slot, { source: 'ui' });
  }

  private onPop(id: number, tier: Tier, isNewCard: boolean): void {
    const size = this.bodies.get(id);
    this.bodies.delete(id);
    if (size === undefined) return;
    const now = this.deps.nowMs();
    const { audio } = this.deps.config;
    if (!this.gate.allow(now, audio.minToneGapMs)) return;
    // Новая карточка: нота тапа не играет и модель мелодии не двигается (отвечает мотив); у ★★ арпеджио остаётся знаком редкости.
    if (isNewCard && tier !== 'legend') return;
    const notes = tier === 'legend' ? this.melody.arpeggio(size, now, audio.legendArp.notes) : [this.melody.next(size, now)];
    for (const cue of popCues(tier, notes, this.melody.tuneSemitones, audio, isNewCard)) {
      this.deps.audio.play(cue.slot, { semitones: cue.semitones, delayMs: cue.delayMs, source: cue.source, ...(cue.gainDb !== undefined ? { gainDb: cue.gainDb } : {}) });
    }
  }

  /** Новая карточка: мотив V → I′ в тональности текущего трека, мимо ToneGate (он относится только к лопанию). */
  private onDiscovery(): void {
    const cues = discoveryCues(discoveryMotif(this.melody.tonality), this.melody.tuneSemitones, this.deps.config.audio.newCard);
    for (const cue of cues) this.deps.audio.play(cue.slot, { semitones: cue.semitones, delayMs: cue.delayMs, source: cue.source, ...(cue.gainDb !== undefined ? { gainDb: cue.gainDb } : {}) });
  }

  /** Dev-лаборатория (Ф23): трек без покупки — музыка и тональность нот, сейв и ядро не меняются. */
  labTrack(id: string): void {
    this.setTrack(id);
  }

  /** Трек стал текущим: музыка и тональность мелодии (со следующего тапа). */
  private setTrack(id: string | null): void {
    this.deps.audio.setMusic(id);
    const track = this.deps.tracks.find((t) => t.id === id);
    this.melody.setTrack(track ? parseKey(track.key) : DEFAULT_TONALITY, track?.tuneCents ?? 0);
  }
}
