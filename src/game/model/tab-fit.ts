// Подпись вкладки атласа: один размер на всех трёх (STYLE «Атлас», вкладки, с Ф15 — 26). Без Phaser:
// ширину строки измеряет вызывающий (живой шрифт в сцене, подмена в тестах).
import { SCREEN_LAYOUT } from '../layout';

/** Поле таблетки с каждой стороны, px. */
export const TAB_PADDING = 12;

/** Размер подписи вкладок, px. */
export const TAB_FONT_SIZE = SCREEN_LAYOUT.tabs.fontSize;

/** Ширина строки при размере `sizePx`. */
export type MeasureText = (content: string, sizePx: number) => number;

/** Подпись влезает в таблетку с полями при размере вкладок. */
export function tabLabelFits(measure: MeasureText, content: string, tabWidth: number): boolean {
  return measure(content, TAB_FONT_SIZE) <= tabWidth - 2 * TAB_PADDING;
}
