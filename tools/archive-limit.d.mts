// Типы для tools/archive-limit.mjs (используются в tests/archive-limit.test.ts).
export function readArchiveLimit(configPath: string): number;
export function archiveLimitError(bytes: number, limit: number): string | null;
