// Лимит размера архива (docs/spec.md, «Музыка»: один архив для всех площадок ≤ 30 МБ — стартовая сборка
// YouTube Playables и TikTok). Порог — config.json → release.maxArchiveBytes; проверяет npm run pack.
import { readFileSync } from 'node:fs';

/** Порог из config.json; ошибка, если ключа нет или он не положительное целое. */
export function readArchiveLimit(configPath) {
  const limit = JSON.parse(readFileSync(configPath, 'utf8'))?.release?.maxArchiveBytes;
  if (!Number.isInteger(limit) || limit <= 0) throw new Error('config.json → release.maxArchiveBytes не задан или не положительное целое');
  return limit;
}

const mb = (bytes) => (bytes / 1_000_000).toFixed(2).replace('.', ',');

/** null — архив в пределах лимита; иначе понятное сообщение для pack. */
export function archiveLimitError(bytes, limit) {
  if (bytes <= limit) return null;
  return `архив ${bytes} байт (${mb(bytes)} МБ) больше лимита ${limit} байт (${mb(limit)} МБ) из config.json → release.maxArchiveBytes: превышение ${bytes - limit} байт. Уменьшить музыку (assets/audio/music) или поднять лимит решением штаба.`;
}
