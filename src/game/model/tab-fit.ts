// Подпись вкладки: размер M, а если не влезает в таблетку с полями — S (STYLE «Атлас», вкладки). Без Phaser:
// ширину строки измеряет вызывающий (живой шрифт в сцене, подмена в тестах).
import { FONT_SIZE } from '../style';

/** Поле таблетки с каждой стороны, px (STYLE: подпись M, если влезает в 156 − 2×12). */
export const TAB_PADDING = 12;

/** Ширина строки при размере `sizePx`; для размера, отличного от измеренного, пересчитывается линейно. */
export type MeasureText = (content: string, sizePx: number) => number;

export function tabFontSize(measure: MeasureText, content: string, tabWidth: number): number {
  return measure(content, FONT_SIZE.M) <= tabWidth - 2 * TAB_PADDING ? FONT_SIZE.M : FONT_SIZE.S;
}

/** Подпись влезает в таблетку при выбранном размере (после перехода на S проверка всё равно нужна: длинные слова). */
export function tabLabelFits(measure: MeasureText, content: string, tabWidth: number): boolean {
  return measure(content, tabFontSize(measure, content, tabWidth)) <= tabWidth - 2 * TAB_PADDING;
}
