// Адаптер звука игры (docs/architecture.md, «Порты»; spec «Звук», «Музыка»). Эффекты — буферы CC0-файлов
// через Phaser WebAudio (громкость, высота через playbackRate, кусок файла); синтеза нет: ни осцилляторов,
// ни генерации. Музыка — стрим (music-player.ts) в том же AudioContext. Тишина — только через
// VolumeController: любая причина глушит эффекты (mute менеджера) и музыку (узел + пауза элементов).
import type Phaser from 'phaser';
import type { Config, MusicTrack } from '../../data/types';
import { NOTE_SLOTS, SOUND_SLOTS, type AudioPort, type PlayOptions, type PreviewStatus, type SilenceReason, type SoundSlot } from '../ports';
import { buildAudioGraph, describeGraph, type AudioGraph, type AudioGraphDebug } from './audio-graph';
import { MusicMixer } from './music-mixer';
import { MusicPlayer } from './music-player';
import { pickSfxFormat, slotVolume, type SfxFormat } from './sfx-format';
import { VoicePool } from './voice-pool';
import { VolumeController, type MuteCause } from './volume-controller';

const CENTS_PER_SEMITONE = 100;
/** Сглаживание включения и выключения музыки, с (без щелчка). */
const MUTE_SMOOTH_SEC = 0.02;

type Sound = Phaser.Sound.WebAudioSound;
type SoundManager = Phaser.Sound.WebAudioSoundManager;

interface Voice {
  readonly sound: Sound;
  timer: number | null;
}

export interface GameAudioDeps {
  readonly config: Config['audio'];
  readonly tracks: readonly MusicTrack[];
  /** slot → { ogg, mp3 } и id трека → { mp3 } (audio-files.ts). */
  readonly sfxUrls: ReadonlyMap<string, Readonly<Record<string, string>>>;
  readonly musicUrls: ReadonlyMap<string, Readonly<Record<string, string>>>;
}

export interface PlayLogEntry {
  readonly slot: string;
  /** Когда звук начнётся: время вызова плюс delayMs, по AudioContext, мс. */
  readonly startMs: number;
  readonly gainDb: number | null;
}

const LOG_LIMIT = 64;

export interface AudioDebug {
  readonly context: string;
  readonly silent: boolean;
  readonly causes: readonly string[];
  readonly format: SfxFormat | null;
  readonly sfxLoaded: number;
  readonly voices: number;
  readonly played: number;
  /** Последняя сыгранная нота (для e2e: лопание даёт ноту). */
  readonly lastNote: string | null;
  /** Журнал последних вызовов play (до LOG_LIMIT): слот и время старта звука по часам AudioContext, мс (для e2e). */
  readonly log: readonly PlayLogEntry[];
  /** Параметры узлов обработки (null — Web Audio не подключён). */
  readonly graph: AudioGraphDebug | null;
  readonly elements: number;
  readonly current: string | null;
  readonly preview: PreviewStatus;
  readonly decks: readonly { track: string | null; paused: boolean; level: number; timeSec: number }[];
}

const isWebAudio = (manager: Phaser.Sound.BaseSoundManager): manager is SoundManager => 'context' in manager && 'decodeAudio' in manager;

export class GameAudio implements AudioPort {
  private readonly volume = new VolumeController((silent) => this.applySilence(silent));
  private readonly voices: VoicePool<Voice>;
  private readonly mixer: MusicMixer;
  private manager: SoundManager | null = null;
  private player: MusicPlayer | null = null;
  private musicMaster: GainNode | null = null;
  private graph: AudioGraph | null = null;
  private format: SfxFormat | null = null;
  private readonly loaded = new Set<SoundSlot>();
  private played = 0;
  private lastNote: string | null = null;
  private readonly log: PlayLogEntry[] = [];
  /** Усиление слотов, дБ: ноты тапа — audio.melody.gainDb, поверх audio.slotGainDb. */
  private readonly gainDb: Readonly<Record<string, number>>;
  private pendingTrack: string | null = null;
  private resuming = false;

  constructor(private readonly deps: GameAudioDeps) {
    const { config, tracks } = deps;
    this.voices = new VoicePool<Voice>(config.maxVoices);
    this.gainDb = { ...Object.fromEntries(NOTE_SLOTS.map((slot) => [slot, config.melody.gainDb])), ...config.slotGainDb };
    this.mixer = new MusicMixer({ crossfadeMs: config.musicCrossfadeMs, previewMs: config.musicPreviewMs }, (id) => tracks.find((tr) => tr.id === id)?.previewStartSec ?? 0);
  }

  /**
   * Подключить менеджер звука Phaser (после создания игры). Без Web Audio адаптер остаётся немым.
   * Контекст стартует по первому pointerdown (автоплей браузера): слушатель на окне, в фазе захвата.
   */
  attach(manager: Phaser.Sound.BaseSoundManager, target: Pick<Window, 'addEventListener'>, canPlayType: (mime: string) => string): void {
    if (this.manager || !isWebAudio(manager)) return;
    this.manager = manager;
    // фокусом и видимостью управляет VolumeController (причина hidden), а не автопауза Phaser
    manager.pauseOnBlur = false;
    const context = manager.context;
    const graph = buildAudioGraph(context, this.deps.config);
    graph.musicMaster.gain.value = this.volume.silent ? 0 : 1;
    // эффекты Phaser шли мимо общего узла (masterVolumeNode → destination): ведём их через лимитер
    manager.masterVolumeNode.disconnect();
    manager.masterVolumeNode.connect(graph.output);
    this.graph = graph;
    this.musicMaster = graph.musicMaster;
    const bus = graph.musicInput;
    this.player = new MusicPlayer({ context, output: bus, mixer: this.mixer, urlOf: (id) => this.deps.musicUrls.get(id)?.mp3, loopFadeSec: this.deps.config.musicLoopFadeMs / 1000 });
    manager.mute = this.volume.silent;
    this.format = pickSfxFormat(canPlayType);
    void this.loadSfx(manager, this.format);
    target.addEventListener('pointerdown', () => this.unlock(), true);
    if (this.pendingTrack !== null) this.setMusic(this.pendingTrack);
  }

  /** Кадр игры (реальное время): кроссфейды, повтор, превью. */
  tick(dtMs: number): void {
    if (!this.player) return;
    this.applyMusic(this.mixer.tick(dtMs, this.previewPlayedMs()));
    this.player.tick(this.canPlay());
  }

  play(slot: SoundSlot, opts: PlayOptions = {}): void {
    const manager = this.manager;
    if (!manager || this.volume.silent || !this.contextLive() || !this.loaded.has(slot)) return;
    const { config } = this.deps;
    const sound = manager.add(slot) as Sound;
    const voice: Voice = { sound, timer: null };
    const slice = slot === 'hyperjump' ? config.hyperjump : null;
    const gain = opts.gainDb === undefined ? this.gainDb : { ...this.gainDb, [slot]: opts.gainDb };
    const volume = slotVolume(slot, gain, config.sfxGain);
    sound.once('complete', () => this.endVoice(voice));
    for (const old of this.voices.add(voice)) this.stopVoice(old);
    sound.play({
      volume,
      detune: (opts.semitones ?? 0) * CENTS_PER_SEMITONE,
      delay: (opts.delayMs ?? 0) / 1000,
      ...(slice ? { seek: slice.startSec } : {}),
    });
    this.played += 1;
    this.log.push({ slot, startMs: manager.context.currentTime * 1000 + (opts.delayMs ?? 0), gainDb: opts.gainDb ?? null });
    if (this.log.length > LOG_LIMIT) this.log.shift();
    if ((NOTE_SLOTS as readonly string[]).includes(slot)) this.lastNote = slot;
    if (slice) this.cutSlice(voice, volume, slice);
  }

  setMusic(trackId: string | null): void {
    if (!this.player) {
      // менеджер ещё не подключён: трек запомнен и стартует в attach()
      this.pendingTrack = trackId;
      return;
    }
    this.applyMusic(this.mixer.setCurrent(trackId));
  }

  previewMusic(trackId: string): void {
    if (!this.player) return;
    this.applyMusic(this.mixer.startPreview(trackId));
    // запуск идёт из обработчика касания: play() новой деки должен попасть в жест (iOS)
    this.player?.kick(this.canPlay());
  }

  stopPreview(): void {
    this.applyMusic(this.mixer.stopPreview());
  }

  previewStatus(): PreviewStatus {
    const status = this.mixer.previewStatus();
    if (status.trackId === null || status.state !== 'playing') return { ...status, elapsedMs: 0 };
    return { ...status, elapsedMs: this.player?.playedMs(status.trackId) ?? 0 };
  }

  /** Сыгранное превью по времени аудиоэлемента; null — звук не идёт (тишина) или превью нет: тогда отсчёт по dt. */
  private previewPlayedMs(): number | null {
    const { trackId, state } = this.mixer.previewStatus();
    if (trackId === null || state !== 'playing' || !this.canPlay()) return null;
    return this.player?.playedMs(trackId) ?? null;
  }

  setMuted(muted: boolean): void {
    this.volume.set('player', muted);
  }

  setPlatformAudio(enabled: boolean): void {
    this.volume.set('platformAudio', !enabled);
  }

  pauseAll(reason: SilenceReason): void {
    this.volume.set(reason satisfies MuteCause, true);
  }

  resumeAll(reason: SilenceReason): void {
    this.volume.set(reason satisfies MuteCause, false);
  }

  /** Для dev-хука и e2e: состояние звука без доступа к узлам. */
  debug(): AudioDebug {
    return {
      context: this.manager?.context.state ?? 'none',
      silent: this.volume.silent,
      causes: this.volume.list(),
      format: this.format,
      sfxLoaded: this.loaded.size,
      voices: this.voices.size,
      played: this.played,
      lastNote: this.lastNote,
      log: [...this.log],
      graph: this.graph ? describeGraph(this.graph) : null,
      elements: this.player?.elementCount ?? 0,
      current: this.mixer.currentTrack,
      preview: this.previewStatus(),
      decks: this.player?.debug() ?? [],
    };
  }

  /** Контекст запущен или запускается этим касанием: звук первого тапа не теряется (стартует, как только контекст пойдёт). */
  private contextLive(): boolean {
    return this.manager?.context.state === 'running' || this.resuming;
  }

  private canPlay(): boolean {
    return !this.volume.silent && this.manager?.context.state === 'running';
  }

  private applyMusic(actions: ReturnType<MusicMixer['tick']>): void {
    if (actions.length > 0) this.player?.apply(actions, this.canPlay());
  }

  private unlock(): void {
    const context = this.manager?.context;
    if (!context) return;
    if (context.state !== 'running' && !this.resuming) {
      this.resuming = true;
      const done = (): void => {
        this.resuming = false;
        this.player?.kick(this.canPlay());
      };
      context.resume().then(done, done);
    }
    this.player?.kick(this.canPlay());
  }

  private applySilence(silent: boolean): void {
    const manager = this.manager;
    if (!manager) return;
    manager.mute = silent;
    this.musicMaster?.gain.setTargetAtTime(silent ? 0 : 1, manager.context.currentTime, MUTE_SMOOTH_SEC);
    if (silent) for (const voice of this.voices.drain()) this.stopVoice(voice);
    this.player?.tick(this.canPlay());
  }

  /** Эффекты грузятся фоном в одном формате (≈0,13 МБ) и декодируются менеджером Phaser; до готовности слот молчит. */
  private async loadSfx(manager: SoundManager, format: SfxFormat): Promise<void> {
    await Promise.all(
      SOUND_SLOTS.map(async (slot) => {
        const urls = this.deps.sfxUrls.get(slot);
        const url = urls?.[format] ?? urls?.mp3;
        if (url === undefined) return;
        try {
          const response = await fetch(url);
          if (!response.ok) return;
          const data = await response.arrayBuffer();
          const onDecoded = (key: string): void => {
            if (key !== slot) return;
            manager.off('decoded', onDecoded);
            this.loaded.add(slot);
          };
          manager.on('decoded', onDecoded);
          manager.decodeAudio(slot, data);
        } catch {
          // файл не загрузился — слот молчит, игра продолжается
        }
      }),
    );
  }

  /** Кусок файла (audio.hyperjump): затухание fadeOutMs к концу и остановка. */
  private cutSlice(voice: Voice, volume: number, slice: Config['audio']['hyperjump']): void {
    const manager = this.manager;
    if (!manager) return;
    const now = manager.context.currentTime;
    const end = now + slice.durationSec;
    const gain = voice.sound.volumeNode.gain;
    gain.setValueAtTime(volume, Math.max(now, end - slice.fadeOutMs / 1000));
    gain.linearRampToValueAtTime(0, end);
    voice.timer = window.setTimeout(() => this.stopVoice(voice), slice.durationSec * 1000);
  }

  private endVoice(voice: Voice): void {
    this.voices.remove(voice);
    this.dispose(voice);
  }

  private stopVoice(voice: Voice): void {
    this.voices.remove(voice);
    if (voice.sound.isPlaying) voice.sound.stop();
    this.dispose(voice);
  }

  private dispose(voice: Voice): void {
    if (voice.timer !== null) window.clearTimeout(voice.timer);
    voice.timer = null;
    if (!voice.sound.pendingRemove) voice.sound.destroy();
  }
}
