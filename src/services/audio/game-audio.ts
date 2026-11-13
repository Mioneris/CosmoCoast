// Адаптер звука игры (docs/architecture.md, «Порты»; spec «Звук», «Музыка»). Эффекты — буферы CC0-файлов
// через Phaser WebAudio (громкость, высота через playbackRate, кусок файла); синтеза нет: ни осцилляторов,
// ни генерации. Музыка — стрим (music-player.ts) в том же AudioContext. Тишина — только через
// VolumeController: любая причина глушит эффекты (mute менеджера) и музыку (узел + пауза элементов).
import type Phaser from 'phaser';
import type { Config, MusicTrack } from '../../data/types';
import { NOTE_SLOTS, SOUND_SLOTS, sourceOfSlot, type AudioPort, type PlayOptions, type PreviewStatus, type SilenceReason, type SoundSlot, type SoundSource } from '../ports';
import { buildAudioGraph, describeGraph, type AudioGraph, type AudioGraphDebug } from './audio-graph';
import { MusicMixer } from './music-mixer';
import { MusicPlayer } from './music-player';
import { pickSfxFormat, slotVolume, type SfxFormat } from './sfx-format';
import { FADE_STOP_MARGIN_MS, beginRetire, retirePlan, type VoiceState } from './voice-fade';
import { VoicePool } from './voice-pool';
import { VolumeController, type MuteCause } from './volume-controller';

const CENTS_PER_SEMITONE = 100;
/** Сглаживание включения и выключения музыки, с (без щелчка). */
const MUTE_SMOOTH_SEC = 0.02;

type Sound = Phaser.Sound.WebAudioSound;
type SoundManager = Phaser.Sound.WebAudioSoundManager;

interface Voice {
  readonly sound: Sound;
  readonly slot: SoundSlot;
  /** Когда голос зазвучит по часам AudioContext, с (время вызова плюс delay). */
  readonly startSec: number;
  timer: number | null;
  state: VoiceState;
}

/** Почему голос снимается: вытеснен лимитом, тишина, конец куска файла (гиперпрыжок). */
export type RetireReason = 'evict' | 'silence' | 'end';

export interface RetireLogEntry {
  readonly slot: string;
  readonly reason: RetireReason;
  /** fade — громкость шла к 0 за fadeMs; stop — сразу (голос ещё не звучал или fadeMs = 0). */
  readonly kind: 'fade' | 'stop';
  readonly fadeMs: number;
  /** Громкость голоса в момент снятия (линейная). */
  readonly fromGain: number;
}

/** Dev-лаборатория (Ф23): решает, играть ли вызов, и может подменить громкость; узнаёт о каждом звуке и снятии. */
export interface AudioLabHook {
  beforePlay(slot: SoundSlot, source: SoundSource): { readonly play: boolean; readonly gainDb?: number };
  played(slot: SoundSlot, source: SoundSource, gainDb: number | null, delayMs: number): void;
  retired(entry: RetireLogEntry): void;
}

/** Доступ лаборатории к узлам (только dev, labAccess()). */
export interface AudioLabAccess {
  readonly context: AudioContext;
  readonly graph: AudioGraph;
  readonly manager: SoundManager;
  setHook(hook: AudioLabHook | null): void;
  setMaxVoices(max: number): void;
  setFadeMs(ms: number): void;
  readonly limits: () => { readonly maxVoices: number; readonly fadeMs: number; readonly evictions: number; readonly voices: number };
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
  readonly source: SoundSource;
}

const LOG_LIMIT = 64;
const RETIRE_LOG_LIMIT = 32;

export interface AudioDebug {
  readonly context: string;
  readonly silent: boolean;
  readonly causes: readonly string[];
  readonly format: SfxFormat | null;
  readonly sfxLoaded: number;
  readonly voices: number;
  readonly played: number;
  /** Вытеснено лимитом голосов с начала сессии. */
  readonly evictions: number;
  readonly maxVoices: number;
  /** Затухание при снятии голоса, мс (audio.evictFadeMs или значение лаборатории). */
  readonly fadeMs: number;
  /** Последние снятия голосов (до RETIRE_LOG_LIMIT): как снят, с какой громкости. */
  readonly retired: readonly RetireLogEntry[];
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
  private readonly retireLog: RetireLogEntry[] = [];
  private evictions = 0;
  private fadeMs: number;
  private muteTimer: number | null = null;
  private labHook: AudioLabHook | null = null;
  /** Усиление слотов, дБ: ноты тапа — audio.melody.gainDb, поверх audio.slotGainDb. */
  private readonly gainDb: Readonly<Record<string, number>>;
  private pendingTrack: string | null = null;
  private resuming = false;

  constructor(private readonly deps: GameAudioDeps) {
    const { config, tracks } = deps;
    this.voices = new VoicePool<Voice>(config.maxVoices);
    this.fadeMs = config.evictFadeMs;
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
    const source = opts.source ?? sourceOfSlot(slot);
    const lab = this.labHook?.beforePlay(slot, source);
    if (lab && !lab.play) return;
    const gainDb = lab?.gainDb ?? opts.gainDb;
    const delayMs = opts.delayMs ?? 0;
    const sound = manager.add(slot) as Sound;
    const voice: Voice = { sound, slot, startSec: manager.context.currentTime + delayMs / 1000, timer: null, state: 'playing' };
    const slice = slot === 'hyperjump' ? config.hyperjump : null;
    const gain = gainDb === undefined ? this.gainDb : { ...this.gainDb, [slot]: gainDb };
    const volume = slotVolume(slot, gain, config.sfxGain);
    sound.once('complete', () => this.endVoice(voice));
    for (const old of this.voices.add(voice)) this.retire(old, 'evict');
    sound.play({
      volume,
      detune: (opts.semitones ?? 0) * CENTS_PER_SEMITONE,
      delay: delayMs / 1000,
      ...(slice ? { seek: slice.startSec } : {}),
    });
    this.played += 1;
    this.log.push({ slot, startMs: manager.context.currentTime * 1000 + delayMs, gainDb: gainDb ?? null, source });
    if (this.log.length > LOG_LIMIT) this.log.shift();
    this.labHook?.played(slot, source, gainDb ?? null, delayMs);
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
      evictions: this.evictions,
      maxVoices: this.voices.limit,
      fadeMs: this.fadeMs,
      retired: [...this.retireLog],
      lastNote: this.lastNote,
      log: [...this.log],
      graph: this.graph ? describeGraph(this.graph) : null,
      elements: this.player?.elementCount ?? 0,
      current: this.mixer.currentTrack,
      preview: this.previewStatus(),
      decks: this.player?.debug() ?? [],
    };
  }

  /**
   * Dev-лаборатория (Ф23): узлы графа, контекст и менеджер, перепараметры голосов. Вне dev-сборки и без Web Audio — null.
   */
  labAccess(): AudioLabAccess | null {
    const manager = this.manager;
    const graph = this.graph;
    if (!import.meta.env.DEV || !manager || !graph) return null;
    return {
      context: manager.context,
      graph,
      manager,
      setHook: (hook) => {
        this.labHook = hook;
      },
      setMaxVoices: (max) => {
        for (const old of this.voices.setMax(max)) this.retire(old, 'evict');
      },
      setFadeMs: (ms) => {
        this.fadeMs = Math.max(0, ms);
      },
      limits: () => ({ maxVoices: this.voices.limit, fadeMs: this.fadeMs, evictions: this.evictions, voices: this.voices.size }),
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
    this.musicMaster?.gain.setTargetAtTime(silent ? 0 : 1, manager.context.currentTime, MUTE_SMOOTH_SEC);
    if (this.muteTimer !== null) window.clearTimeout(this.muteTimer);
    this.muteTimer = null;
    if (silent) {
      // голоса затухают за fadeMs; mute менеджера (мгновенный) ставится после, когда звучать уже нечему
      for (const voice of this.voices.drain()) this.retire(voice, 'silence');
      if (this.fadeMs <= 0) manager.mute = true;
      else
        this.muteTimer = window.setTimeout(() => {
          this.muteTimer = null;
          if (this.volume.silent) manager.mute = true;
        }, this.fadeMs + FADE_STOP_MARGIN_MS);
    } else manager.mute = false;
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
    voice.timer = window.setTimeout(() => this.retire(voice, 'end'), slice.durationSec * 1000);
  }

  private endVoice(voice: Voice): void {
    voice.state = 'done';
    this.voices.remove(voice);
    this.dispose(voice);
  }

  /**
   * Снять голос одним путём для вытеснения, тишины и конца куска файла: громкость к 0 за fadeMs, затем stop и
   * освобождение (voice-fade.ts). Голос, который уже затухает или снят, второй раз не снимается.
   */
  private retire(voice: Voice, reason: RetireReason): void {
    const manager = this.manager;
    if (!manager || !beginRetire(voice)) return;
    this.voices.remove(voice);
    if (reason === 'evict') this.evictions += 1;
    const now = manager.context.currentTime;
    const plan = retirePlan(now, voice.startSec, this.fadeMs);
    const gain = voice.sound.volumeNode.gain;
    const fromGain = gain.value;
    this.noteRetire({ slot: voice.slot, reason, kind: plan.kind, fadeMs: plan.kind === 'fade' ? this.fadeMs : 0, fromGain });
    if (voice.timer !== null) window.clearTimeout(voice.timer);
    voice.timer = null;
    if (plan.kind === 'stop') {
      this.finish(voice);
      return;
    }
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(fromGain, now);
    gain.linearRampToValueAtTime(0, plan.endSec);
    voice.timer = window.setTimeout(() => this.finish(voice), plan.stopAfterMs);
  }

  private noteRetire(entry: RetireLogEntry): void {
    this.retireLog.push(entry);
    if (this.retireLog.length > RETIRE_LOG_LIMIT) this.retireLog.shift();
    this.labHook?.retired(entry);
  }

  private finish(voice: Voice): void {
    voice.state = 'done';
    if (voice.sound.isPlaying) voice.sound.stop();
    this.dispose(voice);
  }

  private dispose(voice: Voice): void {
    if (voice.timer !== null) window.clearTimeout(voice.timer);
    voice.timer = null;
    if (!voice.sound.pendingRemove) voice.sound.destroy();
  }
}
