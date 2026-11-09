// Сетка карточек атласа: геометрия рядов и ленивая отрисовка — какие ряды видны при данной прокрутке
// (docs/STYLE.md, «Атлас»: 3 в ряд, карточка 156×168, зазор 12, поля 24). Без Phaser.

export interface GridSpec {
  readonly columns: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly gap: number;
  /** Отступ слева (поля области). */
  readonly marginX: number;
}

export function rowCount(items: number, columns: number): number {
  return items <= 0 ? 0 : Math.ceil(items / columns);
}

/** Высота контента сетки в px. */
export function gridContentHeight(items: number, grid: GridSpec): number {
  const rows = rowCount(items, grid.columns);
  return rows === 0 ? 0 : rows * grid.cellHeight + (rows - 1) * grid.gap;
}

export const rowTop = (row: number, grid: GridSpec): number => row * (grid.cellHeight + grid.gap);

export interface CellPos {
  readonly x: number;
  readonly y: number;
}

/** Левый верхний угол ячейки i в координатах контента. */
export function cellPos(index: number, grid: GridSpec): CellPos {
  const row = Math.floor(index / grid.columns);
  const col = index % grid.columns;
  return { x: grid.marginX + col * (grid.cellWidth + grid.gap), y: rowTop(row, grid) };
}

/** Видимые ряды [first, last] (включительно) в окне высотой viewportPx при прокрутке offset; пустой диапазон — null. */
export function visibleRows(offset: number, viewportPx: number, items: number, grid: GridSpec): { first: number; last: number } | null {
  const rows = rowCount(items, grid.columns);
  if (rows === 0) return null;
  const step = grid.cellHeight + grid.gap;
  const first = Math.max(0, Math.floor((offset - grid.cellHeight) / step) + 1);
  const last = Math.min(rows - 1, Math.floor((offset + viewportPx) / step));
  return first > last ? null : { first, last };
}

/** Индексы ячеек видимых рядов. */
export function visibleIndices(offset: number, viewportPx: number, items: number, grid: GridSpec): number[] {
  const range = visibleRows(offset, viewportPx, items, grid);
  if (!range) return [];
  const from = range.first * grid.columns;
  const to = Math.min(items, (range.last + 1) * grid.columns);
  return Array.from({ length: to - from }, (_, i) => from + i);
}
