// Порты сервисов (docs/architecture.md, «Порты»). В Ф2 только платформа;
// Storage, Ads, Audio, Analytics добавляют Ф3–Ф9.

/** Сведения от платформы (Playgama Bridge в Ф9). */
export interface PlatformPort {
  /** Код языка платформы (platform.language), читается один раз после инициализации. */
  language(): string;
}
