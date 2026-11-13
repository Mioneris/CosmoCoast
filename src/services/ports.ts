// Порты сервисов (docs/architecture.md, «Порты»). Ф2 — платформа, Ф3 — хранилище,
// Ф4 — реклама и звук (интерфейсы и заглушки), Ф8 — адаптер звука services/audio,
// Ф9 — адаптеры Playgama Bridge (services/playgama) и порт аналитики.

/** Отступы безопасной области (device.safeArea), CSS px. */
export interface Insets {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

export const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };

/** Сведения от платформы (Playgama Bridge, services/playgama/bridge-platform.ts). */
export interface PlatformPort {
  /** Код языка платформы (platform.language), читается один раз после инициализации. */
  language(): string;
  /** Первый играбельный кадр после загрузки (SDK `game_ready`); платформе уходит ровно один раз. */
  gameReady(): void;
  /** Подгрузка после game_ready началась или кончилась (in_game_loading_started / in_game_loading_stopped). */
  setInGameLoading(active: boolean): void;
  /** Игра стартует на паузе платформы (пауза уже стоит). */
  isPaused(): boolean;
  /** Окно рекламы открыто сейчас (interstitial или rewarded, наш показ или чужой): состояния рекламы, а не события паузы. */
  isAdOpen(): boolean;
  /** Безопасная область экрана; нули — сдвигать нечего. */
  safeArea(): Insets;
  /** Звук платформы на старте (platform.isAudioEnabled), читается до первого звука. */
  isAudioEnabled(): boolean;
  /** Платформа включила или выключила звук (AUDIO_STATE_CHANGED). */
  onAudioStateChanged(listener: (enabled: boolean) => void): void;
  /** Платформа поставила игру на паузу или сняла её (PAUSE_STATE_CHANGED). */
  onPauseStateChanged(listener: (paused: boolean) => void): void;
  /** Окно рекламы открылось (opened) или закрылось (closed / failed): тишина и пауза цикла, даже без PAUSE/AUDIO. */
  onAdOpenChanged(listener: (open: boolean) => void): void;
}

/** Хранилище сейва (docs/architecture.md, «Порты»): одна JSON-запись; null — новый игрок. */
export interface StoragePort {
  load(): Promise<string | null>;
  save(json: string): Promise<void>;
}

/** Исход показа рекламы: любой, кроме watched, ничего не отнимает. */
export type AdResult = 'watched' | 'closed' | 'unavailable' | 'error';
export type RewardedResult = AdResult;

/** Реклама (Playgama Bridge, services/playgama/bridge-ads.ts). Когда interstitial реально показывается, решает Bridge. */
export interface AdsPort {
  isRewardedAvailable(): boolean;
  /** placement — место показа (config.ads.interstitialPlacements), для журнала и аналитики. */
  showInterstitial(placement?: string): Promise<AdResult>;
  /** placement — вид награды (discovery, doubleDust, rareFind, theme, track), для журнала и аналитики. */
  showRewarded(placement?: string): Promise<RewardedResult>;
}

/** Значения события аналитики: плоский объект из строк, чисел и логических (spec «Аналитика»). */
export type AnalyticsData = Readonly<Record<string, string | number | boolean>>;

/** Аналитика (только bridge.analytics.send; сбой отправки игру не трогает). */
export interface AnalyticsPort {
  send(name: string, data?: AnalyticsData): void;
}

/** Ноты тапа C4…C6 (midi 60..84), диез в имени — `s`: pop-note-Cs4. */
export const NOTE_SLOTS = [
  'pop-note-C4',
  'pop-note-Cs4',
  'pop-note-D4',
  'pop-note-Ds4',
  'pop-note-E4',
  'pop-note-F4',
  'pop-note-Fs4',
  'pop-note-G4',
  'pop-note-Gs4',
  'pop-note-A4',
  'pop-note-As4',
  'pop-note-B4',
  'pop-note-C5',
  'pop-note-Cs5',
  'pop-note-D5',
  'pop-note-Ds5',
  'pop-note-E5',
  'pop-note-F5',
  'pop-note-Fs5',
  'pop-note-G5',
  'pop-note-Gs5',
  'pop-note-A5',
  'pop-note-As5',
  'pop-note-B5',
  'pop-note-C6',
] as const;
export type NoteSlot = (typeof NOTE_SLOTS)[number];
export const NOTE_MIDI_MIN = 60;
export const NOTE_MIDI_MAX = 84;

/** Слот ноты по midi-номеру (60..84). */
export const noteSlot = (midi: number): NoteSlot => {
  const slot = NOTE_SLOTS[midi - NOTE_MIDI_MIN];
  if (slot === undefined) throw new RangeError(`нота вне набора C4…C6: ${midi}`);
  return slot;
};

/** Слоты эффектов (docs/requests/to-audio.md): файлы assets/audio/sfx/<slot>.ogg|mp3. Ноты тапа — NOTE_SLOTS; файла pop-legend нет (арпеджио — ноты пентатоники). */
export const SOUND_SLOTS = [
  ...NOTE_SLOTS,
  'pop-rare',
  'pop-rare-spark',
  'pop-legend-spark',
  'ui-tap',
  'ui-buy',
  'hyperjump',
] as const;
export type SoundSlot = (typeof SOUND_SLOTS)[number];

/**
 * Причина тишины, которую ставит и снимает вызывающий: реклама, пауза платформы, скрытая вкладка,
 * экран паузы игры. Ещё две причины приходят своими методами: игрок (setMuted) и звук платформы (setPlatformAudio).
 */
export type SilenceReason = 'ad' | 'adOpen' | 'platform' | 'hidden' | 'pause';

/**
 * Откуда звук (Ф23, dev-лаборатория разделяет группы): нота тапа, мотив открытия (те же слоты нот), искра ★,
 * арпеджио ★★, гиперпрыжок, кнопка интерфейса. Без признака — по слоту (sourceOfSlot).
 */
export type SoundSource = 'tap' | 'motif' | 'spark' | 'arp' | 'hyperjump' | 'ui';

export interface PlayOptions {
  /** Сдвиг высоты в полутонах (playbackRate записи, не синтез). */
  readonly semitones?: number;
  readonly delayMs?: number;
  /** Громкость, дБ: заменяет усиление слота (audio.slotGainDb / audio.melody.gainDb) на этот вызов. */
  readonly gainDb?: number;
  readonly source?: SoundSource;
}

/** Источник по слоту, если вызов его не указал: ноты — тап, искры — искра, ui-* — интерфейс. */
export function sourceOfSlot(slot: SoundSlot): SoundSource {
  if (slot === 'hyperjump') return 'hyperjump';
  if (slot.startsWith('ui-')) return 'ui';
  if (slot.endsWith('-spark') || slot === 'pop-rare') return 'spark';
  return 'tap';
}

/** Превью трека на вкладке «Музыка»: loading — файл буферизуется (дуга на строке), playing — звучит. */
export interface PreviewStatus {
  readonly trackId: string | null;
  readonly state: 'idle' | 'loading' | 'playing';
  /** Сколько превью реально сыграно, мс (по времени аудиоэлемента, а не по игровым кадрам); вне playing — 0. */
  readonly elapsedMs: number;
}

/** Звук (Ф8 — CC0-файлы, единый VolumeController в адаптере services/audio). */
export interface AudioPort {
  play(slot: SoundSlot, opts?: PlayOptions): void;
  /** Фоновый трек — состояние, а не событие: смена идёт кроссфейдом audio.musicCrossfadeMs. */
  setMusic(trackId: string | null): void;
  /** Превью audio.musicPreviewMs с места previewStartSec, затем возврат к текущему треку. */
  previewMusic(trackId: string): void;
  stopPreview(): void;
  previewStatus(): PreviewStatus;
  setMuted(muted: boolean): void;
  setPlatformAudio(enabled: boolean): void;
  pauseAll(reason: SilenceReason): void;
  resumeAll(reason: SilenceReason): void;
}
