// Порты сервисов (docs/architecture.md, «Порты»). Ф2 — платформа, Ф3 — хранилище,
// Ф4 — реклама и звук (интерфейсы и заглушки; адаптеры — Ф8 и Ф9), Analytics — Ф9.

/** Сведения от платформы (Playgama Bridge в Ф9). */
export interface PlatformPort {
  /** Код языка платформы (platform.language), читается один раз после инициализации. */
  language(): string;
  /** Первый играбельный кадр после загрузки (SDK `game_ready`); вызывается ровно один раз. Ф9 — Bridge. */
  gameReady(): void;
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

/** Слот звука эффекта (docs/requests/to-audio.md): pop-*, ui-*, hyperjump. */
export type SoundSlot = string;
export type SilenceReason = 'ad' | 'platform' | 'hidden';

/** Звук (Ф8 — CC0-файлы, VolumeController). */
export interface AudioPort {
  play(slot: SoundSlot, opts?: { readonly detune?: number; readonly delayMs?: number }): void;
  setMusic(trackId: string | null, opts?: { readonly fadeMs?: number }): void;
  previewMusic(trackId: string): void;
  stopPreview(): void;
  setMuted(muted: boolean): void;
  setPlatformAudio(enabled: boolean): void;
  pauseAll(reason: SilenceReason): void;
  resumeAll(reason: SilenceReason): void;
}
