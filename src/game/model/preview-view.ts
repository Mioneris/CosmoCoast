// Вид превью трека на строке (STYLE «Вкладка «Музыка»», «Превью видно»): отсчёт целыми секундами вверх и доля дуги.
// Чистая функция: сыгранное время подаёт аудио-сервис по часам звука (currentTime элемента), а не игровые кадры —
// на медленной машине кадры длиннее обрезанного dt, и игровой счёт отстаёт от звука (Ф17б).

export interface PreviewView {
  readonly active: boolean;
  /** Секунды до конца, целые вверх (15 → 1). У неактивного 0. */
  readonly secondsLeft: number;
  /** Доля оставшейся дуги: 1 в начале, 0 в конце. */
  readonly arc: number;
}

export const PREVIEW_IDLE: PreviewView = { active: false, secondsLeft: 0, arc: 0 };

/** playedMs — сколько превью сыграно; null — звук не пошёл (буферизация): отсчёта нет. */
export function previewView(playedMs: number | null, previewMs: number): PreviewView {
  if (playedMs === null || previewMs <= 0) return PREVIEW_IDLE;
  const left = previewMs - Math.max(0, playedMs);
  if (left <= 0) return PREVIEW_IDLE;
  return { active: true, secondsLeft: Math.ceil(left / 1000), arc: left / previewMs };
}
