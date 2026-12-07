// Раскладка экранов «Атлас», «Темы» и карты галактики как данные (Ф27, docs/STYLE.md «Экраны в ландшафте (Ф27)»,
// docs/architecture.md «Экран и ориентация»). Портретный набор собран из прежних констант (SCREEN_LAYOUT, ATLAS_LAYOUT,
// THEMES_LAYOUT, GALAXY_MAP) и побайтно равен им (тест); ландшафтный — по числам STYLE: логическая высота 540, ширина W = HUD-зона
// (702..1260), рейка вкладок и чипов слева, область содержимого справа. Без Phaser.
import { ATLAS_LAYOUT, GALAXY_MAP, SCREEN_LAYOUT, THEMES_LAYOUT, ZONE, type Box, type GridLayout } from './layout';
import { FILTER_ROWS, type FilterId } from './model/atlas-model';
import type { Orientation } from './model/orientation';
import { centeredLeft, contentWidth, gridColumns, LANDSCAPE_CONTENT_LEFT, musicColumns, musicRowWidth, themeColumns } from './model/screen-columns';
import { FONT_SIZE } from './style';

export interface HeaderLayout {
  readonly title: { readonly x: number; readonly y: number; readonly fontSize: number };
  /** «N/M» правее заголовка на `gap` px; y — от центра заголовка. */
  readonly counter: { readonly gap: number; readonly fontSize: number; readonly dy: number };
  /** Строка цели / подпись `soon`: в портрете под заголовком, в ландшафте правее счётчика (до 2 строк, не дальше `maxRight`). */
  readonly goal: { readonly x: number; readonly y: number; readonly fontSize: number; readonly afterCounter: boolean; readonly gap: number; readonly maxRight: number };
  readonly close: { readonly cx: number; readonly cy: number; readonly size: number; readonly iconPx: number };
}

export interface ChipsLayout {
  readonly boxes: Readonly<Record<FilterId, Box>>;
  readonly iconPx: number;
  readonly iconX: number;
  readonly textGap: number;
  readonly dotSize: number;
  readonly fontSize: number;
}

export interface ThemesTileLayout {
  readonly columns: number;
  /** Левый край первой колонки. */
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly gap: number;
  readonly radius: number;
  readonly bodyPx: number;
  readonly bodyCy: number;
  /** Верх замка (центр — +22). */
  readonly lockY: number;
  readonly footerHeight: number;
  readonly rewarded: { readonly y: number; readonly height: number; readonly margin: number };
  readonly nameSize: number;
  /** Центр названия — от верха подвала. */
  readonly nameDy: number;
  readonly statusSize: number;
  /** Центр цены или «Выбрано» — от низа плитки вверх. */
  readonly statusDy: number;
}

export interface ScreenLayout {
  readonly orientation: Orientation;
  readonly zoneWidth: number;
  readonly zoneHeight: number;
  readonly header: HeaderLayout;
  readonly tabs: { readonly boxes: readonly Box[]; readonly dotSize: number; readonly fontSize: number };
  readonly chips: ChipsLayout;
  /** Область карточек и сетка (columns, marginX — в координатах зоны). */
  readonly cards: { readonly area: Box; readonly grid: GridLayout };
  /** Строки музыки: columns × (rowWidth, зазор gap), первая колонка начинается с left. */
  readonly music: { readonly area: Box; readonly columns: number; readonly rowWidth: number; readonly left: number; readonly gap: number };
  /**
   * Карта: область со скроллом (в портрете прокручивать нечего), левый край карты 540 px, плашка региона
   * (коробка в координатах зоны, topInArea — её верх от верха области) и высота карты.
   */
  readonly sectors: { readonly area: Box; readonly mapLeft: number; readonly mapHeight: number; readonly plate: Box; readonly plateTopInArea: number };
  readonly themes: { readonly area: Box; readonly tile: ThemesTileLayout };
  /** Тост экрана: центр по x у атласа и у «Тем», y — обычный и при открытой плашке. */
  readonly toast: { readonly atlasCx: number; readonly themesCx: number; readonly cy: number; readonly cyPlate: number };
}

const A = ATLAS_LAYOUT;
const T = THEMES_LAYOUT;
const SL = SCREEN_LAYOUT;
const M = GALAXY_MAP;

/** Портретные коробки чипов: два ряда, «Все» 192, остальные 92, зазор 8, поля 24. */
function portraitChips(): Readonly<Record<FilterId, Box>> {
  const c = A.chips;
  const boxes = {} as Record<FilterId, Box>;
  FILTER_ROWS.forEach((row, r) => {
    let x = c.marginX;
    for (const id of row) {
      const width = id === 'all' ? c.widthAll : c.width;
      boxes[id] = { x, y: c.rowsY[r] ?? 0, width, height: c.height };
      x += width + c.gap;
    }
  });
  return boxes;
}

const PORTRAIT: ScreenLayout = {
  orientation: 'portrait',
  zoneWidth: ZONE.width,
  zoneHeight: ZONE.height,
  header: {
    title: SL.title,
    counter: { gap: SL.counter.gap, fontSize: SL.counter.fontSize, dy: 6 },
    goal: { x: SL.goal.x, y: SL.goal.y, fontSize: SL.goal.fontSize, afterCounter: false, gap: 0, maxRight: ZONE.width },
    close: SL.close,
  },
  tabs: { boxes: SL.tabs.lefts.map((x) => ({ x, y: SL.tabs.y, width: SL.tabs.width, height: SL.tabs.height })), dotSize: SL.tabs.dotSize, fontSize: SL.tabs.fontSize },
  chips: { boxes: portraitChips(), iconPx: A.chips.iconPx, iconX: A.chips.iconX, textGap: A.chips.textGap, dotSize: A.chips.dotSize, fontSize: A.chips.fontSize },
  cards: { area: A.cardsArea, grid: A.grid },
  music: { area: A.musicArea, columns: 1, rowWidth: T.track.width, left: T.track.marginX, gap: T.track.gap },
  sectors: {
    area: A.sectorsArea,
    mapLeft: 0,
    mapHeight: M.height,
    plate: { x: M.plate.x, y: M.plate.y, width: M.plate.width, height: M.plate.height },
    plateTopInArea: M.plate.y - M.top,
  },
  themes: {
    area: T.area,
    tile: {
      columns: T.tile.columns,
      left: T.tile.marginX,
      width: T.tile.width,
      height: T.tile.height,
      gap: T.tile.gap,
      radius: T.tile.radius,
      bodyPx: T.tile.bodyPx,
      bodyCy: T.tile.bodyCy,
      lockY: T.tile.lockY,
      footerHeight: T.tile.footerHeight,
      rewarded: T.tile.rewarded,
      nameSize: 30,
      nameDy: 28,
      statusSize: 24,
      statusDy: 28,
    },
  },
  toast: { atlasCx: ZONE.centerX, themesCx: ZONE.centerX, cy: 258, cyPlate: 258 },
};

// ---------- ландшафт (STYLE «Экраны в ландшафте (Ф27)») ----------

const LAND = {
  zoneHeight: 540,
  headerHeight: 76,
  title: { x: 24, y: 40 },
  closeCx: 56,
  /** Подпись цели не дальше W − 104. */
  goalRightGap: 104,
  rail: { x: 24, width: 152 },
  tab: { width: 152, height: 50, gap: 6, top: 84 },
  chip: { allY: 258, allHeight: 44, width: 73, gap: 6, rowsY: [308, 358, 408, 458] as const, iconPx: 20, iconX: 5, fontSize: 16 },
  areaLeft: 176,
  areaTop: 84,
  areaHeight: 432,
  mapHeight: M.height,
  plate: { maxWidth: 496, sideMargins: 208, height: 132, bottomGap: 12 },
  tile: { width: 240, height: 208, gap: 12, bodyPx: 72, bodyCy: 42, lockY: 28, footerHeight: 76, rewarded: { y: 84, height: 48, margin: 16 }, nameSize: 26, nameDy: 22, statusSize: 22, statusDy: 24 },
  toast: { cy: 486, cyPlate: 352 },
} as const;

/** Тип в рейке: «Все» и 8 типов по 2 в ряд (комета, звезда / планета, астероид / метеор, мусор / аномалия, корабль). */
const LANDSCAPE_TYPE_ORDER: readonly FilterId[] = ['comet', 'star', 'planet', 'asteroid', 'meteor', 'junk', 'anomaly', 'ship'];

function landscapeChips(): Readonly<Record<FilterId, Box>> {
  const c = LAND.chip;
  const boxes = { all: { x: LAND.rail.x, y: c.allY, width: LAND.rail.width, height: c.allHeight } } as Record<FilterId, Box>;
  LANDSCAPE_TYPE_ORDER.forEach((id, i) => {
    boxes[id] = { x: LAND.rail.x + (i % 2) * (c.width + c.gap), y: c.rowsY[Math.floor(i / 2)] ?? 0, width: c.width, height: c.allHeight };
  });
  return boxes;
}

function landscapeSet(zoneWidth: number): ScreenLayout {
  const W = zoneWidth;
  const areaWidth = W - LAND.areaLeft;
  const areaCx = LAND.areaLeft + areaWidth / 2;
  const area = (): Box => ({ x: LAND.areaLeft, y: LAND.areaTop, width: areaWidth, height: LAND.areaHeight });
  const avail = contentWidth(W);
  const cols = gridColumns(W);
  const gridTotal = cols * 156 + (cols - 1) * 12;
  const musicCols = musicColumns(W);
  const rowWidth = musicRowWidth(W);
  const musicTotal = musicCols * rowWidth + (musicCols - 1) * 12;
  const tileCols = themeColumns(W);
  const tileTotal = tileCols * LAND.tile.width + (tileCols - 1) * LAND.tile.gap;
  const plateWidth = Math.min(LAND.plate.maxWidth, W - LAND.plate.sideMargins);
  const plateY = LAND.areaTop + LAND.areaHeight - LAND.plate.bottomGap - LAND.plate.height;
  const tabs: Box[] = [0, 1, 2].map((i) => ({ x: LAND.rail.x, y: LAND.tab.top + i * (LAND.tab.height + LAND.tab.gap), width: LAND.tab.width, height: LAND.tab.height }));
  const base = PORTRAIT;
  return {
    orientation: 'landscape',
    zoneWidth: W,
    zoneHeight: LAND.zoneHeight,
    header: {
      title: { x: LAND.title.x, y: LAND.title.y, fontSize: SL.title.fontSize },
      counter: { gap: SL.counter.gap, fontSize: SL.counter.fontSize, dy: 4 },
      goal: { x: 0, y: LAND.title.y, fontSize: FONT_SIZE.S, afterCounter: true, gap: 16, maxRight: W - LAND.goalRightGap },
      close: { cx: W - LAND.closeCx, cy: LAND.title.y, size: SL.close.size, iconPx: SL.close.iconPx },
    },
    tabs: { boxes: tabs, dotSize: SL.tabs.dotSize, fontSize: SL.tabs.fontSize },
    chips: { boxes: landscapeChips(), iconPx: LAND.chip.iconPx, iconX: LAND.chip.iconX, textGap: base.chips.textGap, dotSize: base.chips.dotSize, fontSize: LAND.chip.fontSize },
    cards: {
      area: area(),
      grid: { columns: cols, cellWidth: 156, cellHeight: 168, gap: 12, marginX: centeredLeft(LANDSCAPE_CONTENT_LEFT, avail, gridTotal) },
    },
    music: { area: area(), columns: musicCols, rowWidth, left: centeredLeft(LANDSCAPE_CONTENT_LEFT, avail, musicTotal), gap: 12 },
    sectors: {
      area: area(),
      mapLeft: Math.floor(areaCx - ZONE.width / 2),
      mapHeight: LAND.mapHeight,
      plate: { x: Math.floor(areaCx - plateWidth / 2), y: plateY, width: plateWidth, height: LAND.plate.height },
      plateTopInArea: plateY - LAND.areaTop,
    },
    themes: {
      area: { x: 0, y: LAND.areaTop, width: W, height: LAND.areaHeight },
      tile: {
        columns: tileCols,
        left: Math.floor((W - tileTotal) / 2),
        width: LAND.tile.width,
        height: LAND.tile.height,
        gap: LAND.tile.gap,
        radius: base.themes.tile.radius,
        bodyPx: LAND.tile.bodyPx,
        bodyCy: LAND.tile.bodyCy,
        lockY: LAND.tile.lockY,
        footerHeight: LAND.tile.footerHeight,
        rewarded: LAND.tile.rewarded,
        nameSize: LAND.tile.nameSize,
        nameDy: LAND.tile.nameDy,
        statusSize: LAND.tile.statusSize,
        statusDy: LAND.tile.statusDy,
      },
    },
    toast: { atlasCx: areaCx, themesCx: W / 2, cy: LAND.toast.cy, cyPlate: LAND.toast.cyPlate },
  };
}

/** Раскладка экранов по ориентации; zoneWidth нужна ландшафту (HUD-зона 702..1260). Портрет — прежние константы. */
export function screenLayoutFor(orientation: Orientation, zoneWidth: number = ZONE.width): ScreenLayout {
  return orientation === 'landscape' ? landscapeSet(zoneWidth) : PORTRAIT;
}

/** Высота содержимого сетки плиток «Тем» (число плиток n). */
export function themeTilesHeight(n: number, tile: ThemesTileLayout): number {
  const rows = Math.ceil(n / tile.columns);
  return rows <= 0 ? 0 : rows * tile.height + (rows - 1) * tile.gap;
}

/** Левый верхний угол плитки i в координатах содержимого. */
export function themeTilePos(index: number, tile: ThemesTileLayout): { readonly x: number; readonly y: number } {
  return { x: tile.left + (index % tile.columns) * (tile.width + tile.gap), y: Math.floor(index / tile.columns) * (tile.height + tile.gap) };
}

/** Коробки, которые не должны пересекаться в ландшафте: шапка (заголовок и «×»), рейка (вкладки, чипы) и область. */
export function landscapeBoxes(layout: ScreenLayout): Readonly<Record<string, Box>> {
  const h = layout.header;
  const boxes: Record<string, Box> = {
    close: { x: h.close.cx - h.close.size / 2, y: h.close.cy - h.close.size / 2, width: h.close.size, height: h.close.size },
    area: layout.cards.area,
  };
  layout.tabs.boxes.forEach((b, i) => (boxes[`tab${i}`] = b));
  for (const [id, b] of Object.entries(layout.chips.boxes)) boxes[`chip:${id}`] = b;
  return boxes;
}
