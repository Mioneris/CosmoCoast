// Порты сервисов (docs/architecture.md, «Порты»). Ф2 — платформа, Ф3 — хранилище,
// Ф4 — реклама и звук (интерфейсы и заглушки), Ф8 — адаптер звука services/audio; Bridge и Analytics — Ф9.

/** Сведения от платформы (Playgama Bridge в Ф9). */
export interface PlatformPort {
  /** Код языка платформы (platform.language), читается один раз после инициализации. */
  language(): string;
  /** Первый играбельный кадр после загрузки (SDK `game_ready`); вызывается ровно один раз. Ф9 — Bridge. */
  gameReady(): void;
  /** Звук платформы на старте (platform.isAudioEnabled), читается до первого звука. */
  isAudioEnabled(): boolean;
  /** Платформа включила или выключила звук (AUDIO_STATE_CHANGED). */
  onAudioStateChanged(listener: (enabled: boolean) => void): void;
  /** Платформа поставила игру на паузу или сняла её (PAUSE_STATE_CHANGED). */
  onPauseStateChanged(listener: (paused: boolean) => void): void;
}

/** Хранилище сейва (docs/architecture.md, «Порты»): одна JSON-запись; null — новый игрок. */
export interface StoragePort {
  load(): Promise<string | null>;
  save(json: string): Promise<void>;
}

/** Исход показа рекламы: любой, кроме watched, ничего не отнимает. */
export type AdResult = 'watched' | 'closed' | 'unavailable' | 'error';
export type RewardedResult = AdResult;

/** Реклама (Ф9 — Playgama Bridge). Когда interstitial реально показывается, решает Bridge. */
export interface AdsPort {
  isRewardedAvailable(): boolean;
  /** placement — место показа (config.ads.interstitialPlacements), для журнала. */
  showInterstitial(placement?: string): Promise<AdResult>;
  showRewarded(): Promise<RewardedResult>;
}

/** Слоты эффектов (docs/requests/to-audio.md): файлы assets/audio/sfx/<slot>.ogg|mp3. Файла pop-legend нет (арпеджио — из pop-rare). */
export const SOUND_SLOTS = [
  'pop-comet',
  'pop-star',
  'pop-planet',
  'pop-asteroid',
  'pop-meteor',
  'pop-junk',
  'pop-anomaly',
  'pop-rare',
  'pop-rare-spark',
  'pop-legend-spark',
  'ui-tap',
  'ui-buy',
  'ui-new-card',
  'hyperjump',
] as const;
export type SoundSlot = (typeof SOUND_SLOTS)[number];

/**
 * Причина тишины, которую ставит и снимает вызывающий: реклама, пауза платформы, скрытая вкладка,
 * экран паузы игры. Ещё две причины приходят своими методами: игрок (setMuted) и звук платформы (setPlatformAudio).
 */
export type SilenceReason = 'ad' | 'platform' | 'hidden' | 'pause';

export interface PlayOptions {
  /** Сдвиг высоты в полутонах (playbackRate записи, не синтез). */
  readonly semitones?: number;
  readonly delayMs?: number;
}

/** Превью трека на вкладке «Музыка»: loading — файл буферизуется (дуга на строке), playing — звучит. */
export interface PreviewStatus {
  readonly trackId: string | null;
  readonly state: 'idle' | 'loading' | 'playing';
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
