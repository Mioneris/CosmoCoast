// Палитра UI по ролям и шрифт (docs/STYLE.md, «Палитра по ролям», «Шрифт»). Не зависит от темы.

export const UI_COLOR = {
  text: '#F4F6FF',
  textMuted: '#A9B1E0',
} as const;

export const FONT_FAMILY = 'Nunito';
export const FONT_WEIGHT = 800;

/** Размеры шрифта в логических px холста 540×960: S — подписи, M — кнопки и названия, L — заголовки. */
export const FONT_SIZE = { S: 20, M: 30, L: 44 } as const;

/** CSS-строка шрифта для document.fonts.load и стиля текста Phaser. */
export function fontSpec(sizePx: number): string {
  return `${FONT_WEIGHT} ${sizePx}px ${FONT_FAMILY}`;
}
