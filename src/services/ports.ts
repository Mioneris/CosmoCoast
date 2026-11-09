// Порты сервисов (docs/architecture.md, «Порты»). Ф2 — платформа, Ф3 — хранилище;
// Ads, Audio, Analytics добавляют Ф6–Ф9.

/** Сведения от платформы (Playgama Bridge в Ф9). */
export interface PlatformPort {
  /** Код языка платформы (platform.language), читается один раз после инициализации. */
  language(): string;
}

/** Хранилище сейва (docs/architecture.md, «Порты»): одна JSON-запись; null — новый игрок. */
export interface StoragePort {
  load(): Promise<string | null>;
  save(json: string): Promise<void>;
}
