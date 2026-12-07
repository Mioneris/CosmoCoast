// Геометрия строки трека (STYLE «Вкладка «Музыка»», абзац «по гейту Ф14»): ширина названия и метки настроения —
// от x текста до левого края самого левого элемента справа минус зазор; название в 2 строки, метка в одну с «…»;
// «Играет» с эквалайзером не выходит за слот кнопки, а если не влезает — бежит строкой. Без Phaser: ширину строки
// измеряет вызывающий.
import { THEMES_LAYOUT } from '../layout';

const R = THEMES_LAYOUT.track;

export type MeasureText = (content: string, sizePx: number) => number;

/** Что видно в строке справа (из TrackRowView). */
export interface TrackRowFlags {
  readonly showPlaying: boolean;
  readonly showRewarded: boolean;
}

export interface PlayingLayout {
  /** Левый край эквалайзера (столбики от него). */
  readonly eqLeft: number;
  readonly labelLeft: number;
  /** Ширина окна подписи: меньше ширины подписи — подпись бежит. */
  readonly labelWindow: number;
  readonly labelWidth: number;
}

export interface TrackRowGeometry {
  readonly textX: number;
  /** Ширина названия и метки. */
  readonly textWidth: number;
  /** Левый край самого левого элемента справа. */
  readonly rightLimit: number;
  readonly playing: PlayingLayout | null;
}

/** Левый край строки по умолчанию — портретный; ширина строки — портретная (в ландшафте её даёт раскладка, Ф27). */
export const trackTextX = (left: number = R.marginX): number => left + 20 + R.circle + 16;
export const trackButtonX = (left: number = R.marginX, width: number = R.width): number => left + width - R.button.right - R.button.width;
const eqWidth = (): number => (R.eq.bars - 1) * R.eq.step + R.eq.barWidth;

/** labelWidth — ширина подписи «Играет» (измеряет вызывающий). */
export function trackRowGeometry(flags: TrackRowFlags, labelWidth: number, left: number = R.marginX, width: number = R.width): TrackRowGeometry {
  const bx = trackButtonX(left, width);
  const textX = trackTextX(left);
  let rightLimit = bx;
  let playing: PlayingLayout | null = null;
  if (flags.showPlaying) {
    const group = eqWidth() + R.eq.labelGap + labelWidth;
    const fits = group <= R.button.width;
    const eqLeft = fits ? bx + (R.button.width - group) / 2 : bx;
    const labelLeft = eqLeft + eqWidth() + R.eq.labelGap;
    const labelWindow = fits ? labelWidth : bx + R.button.width - labelLeft;
    playing = { eqLeft, labelLeft, labelWindow, labelWidth };
    rightLimit = eqLeft;
  } else if (flags.showRewarded) {
    rightLimit = bx - R.rewardedGap - R.rewardedButton.width;
  }
  return { textX, textWidth: rightLimit - R.textGap - textX, rightLimit, playing };
}

/** Центр столбика эквалайзера k. */
export const eqBarCenter = (eqLeft: number, k: number): number => eqLeft + R.eq.barWidth / 2 + k * R.eq.step;

const ELLIPSIS = '…';

/** Строка, обрезанная с «…» до ширины maxWidth (целиком, если влезает). */
export function ellipsize(content: string, maxWidth: number, sizePx: number, measure: MeasureText): string {
  if (measure(content, sizePx) <= maxWidth) return content;
  let end = content.length;
  while (end > 0 && measure(content.slice(0, end).trimEnd() + ELLIPSIS, sizePx) > maxWidth) end -= 1;
  return content.slice(0, end).trimEnd() + ELLIPSIS;
}

/** Перенос по словам в maxLines строк; остаток, не влезший в последнюю строку, обрезается с «…». */
export function fitLines(content: string, maxWidth: number, maxLines: number, sizePx: number, measure: MeasureText): string[] {
  const lines: string[] = [];
  for (const word of content.split(/\s+/).filter((w) => w.length > 0)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && measure(`${last} ${word}`, sizePx) <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  if (lines.length <= maxLines) return lines.map((l) => ellipsize(l, maxWidth, sizePx, measure));
  const head = lines.slice(0, maxLines - 1);
  const tail = lines.slice(maxLines - 1).join(' ');
  return [...head, ellipsize(tail, maxWidth, sizePx, measure)];
}

/**
 * Сдвиг бегущей строки в момент t: пауза, ход вправо-влево на `overflow` px, пауза. Период замкнут (возврат плавный).
 */
export function marqueeOffset(overflow: number, tMs: number): number {
  if (overflow <= 0) return 0;
  const { pauseMs, speedPxPerSec } = R.marquee;
  const travel = (overflow / speedPxPerSec) * 1000;
  const period = 2 * (pauseMs + travel);
  const t = ((tMs % period) + period) % period;
  if (t < pauseMs) return 0;
  if (t < pauseMs + travel) return ((t - pauseMs) / travel) * overflow;
  if (t < 2 * pauseMs + travel) return overflow;
  return overflow - ((t - 2 * pauseMs - travel) / travel) * overflow;
}
