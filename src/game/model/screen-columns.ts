// Колонки экранов «Атлас» и «Темы» в ландшафте (docs/STYLE.md, «Экраны в ландшафте (Ф27)»): чистые функции от ширины
// игровой зоны W (702..1260). Без Phaser. В портрете колонки фиксированы (3, 1, 2) и берутся из прежних констант.

/** Рейка слева и поля области в ландшафте: содержимое лежит в x 188..W − 16, то есть ширина W − 204. */
export const LANDSCAPE_CONTENT_LEFT = 188;
export const LANDSCAPE_CONTENT_RIGHT_MARGIN = 16;
export const contentWidth = (zoneWidth: number): number => zoneWidth - LANDSCAPE_CONTENT_LEFT - LANDSCAPE_CONTENT_RIGHT_MARGIN;

const CARD_WIDTH = 156;
const CARD_GAP = 12;
/** Строка музыки: ширина зажата 420..560, две колонки — когда доступная ширина не меньше 852. */
export const MUSIC_ROW_MIN = 420;
export const MUSIC_ROW_MAX = 560;
const MUSIC_GAP = 12;
const MUSIC_TWO_COLUMNS_FROM = 852;
const TILE_WIDTH = 240;
const TILE_GAP = 12;
/** Поля сетки «Тем» с обеих сторон вместе (STYLE: n = max(2, floor((W − 36) / 252))). */
const TILE_SIDES = 36;

/** Колонки карточек: n = max(3, floor((avail + 12) / 168)), avail = W − 204. */
export function gridColumns(zoneWidth: number): number {
  return Math.max(3, Math.floor((contentWidth(zoneWidth) + CARD_GAP) / (CARD_WIDTH + CARD_GAP)));
}

/** Колонки музыки: 2 при avail ≥ 852 (W ≥ 1056), иначе 1. */
export const musicColumns = (zoneWidth: number): number => (contentWidth(zoneWidth) >= MUSIC_TWO_COLUMNS_FROM ? 2 : 1);

/** Ширина строки трека: (avail − 12 (n − 1)) / n, зажатая в 420..560. */
export function musicRowWidth(zoneWidth: number): number {
  const n = musicColumns(zoneWidth);
  const raw = (contentWidth(zoneWidth) - MUSIC_GAP * (n - 1)) / n;
  return Math.max(MUSIC_ROW_MIN, Math.min(MUSIC_ROW_MAX, raw));
}

/** Колонки плиток «Тем»: n = max(2, floor((W − 36) / 252)). */
export const themeColumns = (zoneWidth: number): number => Math.max(2, Math.floor((zoneWidth - TILE_SIDES) / (TILE_WIDTH + TILE_GAP)));

/** Левый край группы шириной `total`, по центру ширины [from, from + width]; целые px. */
export const centeredLeft = (from: number, width: number, total: number): number => from + Math.floor((width - total) / 2);
