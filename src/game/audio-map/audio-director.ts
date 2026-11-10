// Звуковой режиссёр: слушает события ядра и зовёт AudioPort по карте audio-map.ts. Единственное место,
// где игра решает «что звучит»: тоны лопания (с лимитом частоты), покупка, новая карточка, гиперпрыжок (по сигналу сцены),
// тап по кнопке, смена трека и кнопка звука. Без Phaser: время приходит функцией.
import type { GameEvent } from '../../core/events';
import type { Config, Kind, SizeClass } from '../../data/types';
import type { AudioPort } from '../../services/ports';
import { ToneGate, eventSlot, popCues } from './audio-map';

export interface AudioDirectorDeps {
  readonly audio: AudioPort;
  readonly config: Pick<Config, 'audio' | 'supernova'>;
  readonly nowMs: () => number;
}

export class AudioDirector {
  private readonly bodies = new Map<number, { kind: Kind; size: SizeClass }>();
  private readonly gate = new ToneGate();
  private wave: { index: number; count: number } | null = null;

  constructor(private readonly deps: AudioDirectorDeps) {}

  /** Стартовое состояние из сейва: кнопка звука и текущий трек. */
  start(status: { readonly sound: boolean; readonly track: string }): void {
    this.deps.audio.setMuted(!status.sound);
    this.deps.audio.setMusic(status.track);
  }

  /** Кнопка сработала (ButtonPress, тап по плитке или строке экрана). */
  uiTap(): void {
    this.deps.audio.play('ui-tap');
  }

  /** Анимация гиперпрыжка пошла (первый кадр в сцене игры): кусок файла hyperjump идёт вместе со вспышкой. */
  hyperjumpStarted(): void {
    this.deps.audio.play('hyperjump');
  }

  handle(events: readonly GameEvent[]): void {
    for (const e of events) this.onEvent(e);
  }

  private onEvent(e: GameEvent): void {
    const { audio } = this.deps;
    switch (e.type) {
      case 'BodySpawned':
        this.bodies.set(e.body.id, { kind: e.body.kind, size: e.body.size });
        return;
      case 'BodyExpired':
        this.bodies.delete(e.id);
        return;
      case 'BodyPopped':
        this.onPop(e.id, e.tier, e.bySupernova);
        return;
      case 'SupernovaWave':
        this.wave = { index: 0, count: e.ids.length };
        return;
      case 'SupernovaWaveEnded':
        this.wave = null;
        return;
      case 'SoundChanged':
        audio.setMuted(!e.on);
        return;
      case 'TrackChanged':
        audio.setMusic(e.id);
        return;
      case 'JumpStarted':
        for (const id of e.clearedIds) this.bodies.delete(id);
        break;
      default:
        break;
    }
    const slot = eventSlot(e);
    if (slot) audio.play(slot);
  }

  private onPop(id: number, tier: 'common' | 'rare' | 'legend', bySupernova: boolean): void {
    const body = this.bodies.get(id);
    this.bodies.delete(id);
    const wave = bySupernova && this.wave ? { index: this.wave.index, count: this.wave.count } : null;
    if (bySupernova && this.wave) this.wave.index += 1;
    if (!body) return;
    // волна — отдельный режим: шаг задаёт ядро (supernova.popIntervalMs), пауза minToneGapMs к ней не применяется
    const gapMs = wave ? 0 : this.deps.config.audio.minToneGapMs;
    if (!this.gate.allow(this.deps.nowMs(), gapMs)) return;
    for (const cue of popCues({ kind: body.kind, tier, size: body.size, wave }, this.deps.config.audio)) {
      this.deps.audio.play(cue.slot, { semitones: cue.semitones, delayMs: cue.delayMs });
    }
  }
}
