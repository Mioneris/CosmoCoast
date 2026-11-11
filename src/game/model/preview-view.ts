// Вид превью трека на строке (STYLE «Вкладка «Музыка»», «Превью видно»): отсчёт целыми секундами вверх и доля дуги.
// Чистая функция: время подаёт вызывающий (игровые часы вида), старт — момент, когда звук превью реально пошёл.

export interface PreviewView {
  readonly active: boolean;
  /** Секунды до конца, целые вверх (15 → 1). У неактивного 0. */
  readonly secondsLeft: number;
  /** Доля оставшейся дуги: 1 в начале, 0 в конце. */
  readonly arc: number;
}

export const PREVIEW_IDLE: PreviewView = { active: false, secondsLeft: 0, arc: 0 };

/** startedAtMs — null, пока звук не пошёл (буферизация): отсчёта нет. */
export function previewView(startedAtMs: number | null, nowMs: number, previewMs: number): PreviewView {
  if (startedAtMs === null || previewMs <= 0) return PREVIEW_IDLE;
  const left = previewMs - Math.max(0, nowMs - startedAtMs);
  if (left <= 0) return PREVIEW_IDLE;
  return { active: true, secondsLeft: Math.ceil(left / 1000), arc: left / previewMs };
}
