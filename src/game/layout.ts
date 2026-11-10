// Геометрия сцен в логических px игровой зоны (docs/architecture.md: раскладка — геометрия сцены,
// а не баланс, поэтому живёт здесь, а не в config.json). Размер зоны — из config.json → canvas.
// Позиции и размеры HUD — docs/STYLE.md, «UI».
import { config } from '../data';
import { FONT_SIZE } from './style';

const { width, height } = config.canvas;

/** Игровая зона (безопасный прямоугольник) 540×960; за её пределами продолжается только фон. */
export const ZONE = {
  width,
  height,
  centerX: width / 2,
  centerY: height / 2,
} as const;

/** Загрузочный экран: посылка игры (M) и под ней строка загрузки (S, приглушённая). */
export const BOOT_LAYOUT = {
  tagline: { x: ZONE.centerX, y: 440, fontSize: FONT_SIZE.M, wrapWidth: 440, lineSpacing: 8 },
  loading: { x: ZONE.centerX, y: 560, fontSize: FONT_SIZE.S },
  /** Полоса прогресса под строкой загрузки: размеры как у полоски «до прыжка». */
  bar: { cx: ZONE.centerX, cy: 606, width: 340, height: 14, radius: 7, trackAlpha: 0.15, minFill: 14 },
} as const;

/** Минимальный размер кнопки (STYLE, «UI»: кнопка не меньше 64). */
export const MIN_BUTTON_PX = 64;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Прямоугольник по центру и размеру. */
export const centered = (cx: number, cy: number, w: number, h: number): Box => ({ x: cx - w / 2, y: cy - h / 2, width: w, height: h });

/** HUD (STYLE, «UI»). Центры, размеры; коробки — для проверки пересечений и зон нажатия. */
export const HUD_LAYOUT = {
  dust: { cx: ZONE.centerX, cy: 56, width: 190, height: 56, gemPx: 36, gap: 10, fontSize: FONT_SIZE.M },
  pause: { cx: 62, cy: 56, size: 64, iconPx: 44 },
  sound: { cx: 478, cy: 56, size: 64, iconPx: 44 },
  jumpBar: { cx: ZONE.centerX, cy: 124, width: 340, height: 14, radius: 7, trackAlpha: 0.15, hitHeight: 40 },
  sectorChip: { x: 24, y: 146, width: 152, height: 36, emblemPx: 24, checkPx: 20, padding: 10, fontSize: FONT_SIZE.S },
  /** «×2»: x 340..516, y 162..218 (STYLE, «UI»). */
  double: { cx: 428, cy: 190, width: 176, height: 56, badgePx: 28, padding: 14, fontSize: FONT_SIZE.S },
  atlas: { cx: 100, cy: 850, size: 112, radius: 28, iconPx: 48, fontSize: FONT_SIZE.S },
  /** «Новый вид»: круг заряда с иконкой question; подпись rewarded под кругом при полном заряде. */
  discovery: { cx: ZONE.centerX, cy: 850, size: 150, ringPx: 12, discPx: 120, iconPx: 56, labelDy: 90, labelFontSize: FONT_SIZE.S },
  themes: { cx: 440, cy: 850, size: 112, radius: 28, iconPx: 52 },
  /** Индикатор-точка: круг 22 + обводка 4 в правом верхнем углу кнопки. */
  dot: { size: 22, strokePx: 4 },
  /** Тост: центр y=258 (230..286), ширина по тексту, не больше 492. */
  toast: { cx: ZONE.centerX, cy: 258, height: 56, maxWidth: 492, paddingX: 28, fontSize: FONT_SIZE.M },
  /** Подсказка-палец: рука 96 под телом справа-снизу, слово ui.hint.tap над телом. Допущение (Ф4). */
  tapHint: { handDx: 18, handDy: 30, handSizePx: 96, handTipX: 40, handTipY: 10, wordDy: -110, wordHeight: 52, wordPaddingX: 24, fontSize: FONT_SIZE.M },
  /** Dev-счётчик fps (?fps=1): левый нижний угол зоны, под кнопкой «Атлас». */
  devFps: { x: 12, y: ZONE.height - 10, fontSize: FONT_SIZE.S },
} as const;

/** Оверлей прыжка (STYLE, «UI → Оверлей прыжка»): карточка 440×540 по центру зоны; вертикальные позиции внутри — допущение (Ф6). */
export const JUMP_LAYOUT = {
  card: { cx: ZONE.centerX, cy: 480, width: 440, height: 540, radius: 36 },
  /** Максимальная ширина строк внутри карточки: 440 минус отступы 40 с каждой стороны. */
  textMaxWidth: 360,
  emblem: { cy: 298, size: 120 },
  /** Заголовок: ширина ≤ 392, до 2 строк (межстрочный 1,1), иначе размер M; название сектора внутри заголовка. */
  title: { cy: 440, cyTwoLines: 418, fontSize: FONT_SIZE.L, fallbackFontSize: FONT_SIZE.M, maxWidth: 392, maxLines: 2, lineSpacing: 0.1 },
  /** Строка «До … ещё N» под названием: иконка dust-gem 28, текст S. */
  need: { cy: 497, fontSize: FONT_SIZE.S, gemPx: 28, gap: 6 },
  /** «Купить и лететь»: подпись + dust-gem 36 + цена (M) одной группой по центру кнопки. */
  buy: { gemPx: 36, gap: 14, gemGap: 6, padX: 28 },
  go: { cx: ZONE.centerX, cy: 574, width: 360, height: 88, fontSize: FONT_SIZE.M },
  rare: { cx: ZONE.centerX, cy: 670, width: 360, height: 72, fontSize: 26, badgePx: 28, strokePx: 3, padX: 24 },
  /** «×»: показ 48, зона 88×88, отступ 16 от угла карточки (центр зоны внутри карточки). */
  close: { cx: 446, cy: 254, size: 48, zone: 88, iconPx: 34 },
} as const;

/** Пауза (STYLE, «UI»): затемнение + «Продолжить» и «Звук» 360×80. Вертикальные позиции — допущение (Ф4). */
export const PAUSE_LAYOUT = {
  title: { cx: ZONE.centerX, cy: 360, fontSize: FONT_SIZE.L },
  resume: { cx: ZONE.centerX, cy: 480, width: 360, height: 80, fontSize: FONT_SIZE.M },
  sound: { cx: ZONE.centerX, cy: 580, width: 360, height: 80, fontSize: FONT_SIZE.M },
} as const;

/** Коробки интерактивных кнопок HUD (без чипа сектора: он не интерактивный). */
export function hudButtonBoxes(): Readonly<Record<'pause' | 'sound' | 'atlas' | 'discovery' | 'themes' | 'jumpBar' | 'double', Box>> {
  const h = HUD_LAYOUT;
  return {
    pause: centered(h.pause.cx, h.pause.cy, h.pause.size, h.pause.size),
    sound: centered(h.sound.cx, h.sound.cy, h.sound.size, h.sound.size),
    atlas: centered(h.atlas.cx, h.atlas.cy, h.atlas.size, h.atlas.size),
    discovery: centered(h.discovery.cx, h.discovery.cy, h.discovery.size, h.discovery.size),
    themes: centered(h.themes.cx, h.themes.cy, h.themes.size, h.themes.size),
    jumpBar: centered(h.jumpBar.cx, h.jumpBar.cy, h.jumpBar.width, h.jumpBar.hitHeight),
    double: centered(h.double.cx, h.double.cy, h.double.width, h.double.height),
  };
}

/** Центр иконки dust-gem в таблетке пыли: сюда летят пылинки лопания (STYLE, «Лопание (FX)»). */
export function dustGemCenter(): { readonly x: number; readonly y: number } {
  const d = HUD_LAYOUT.dust;
  return { x: d.cx - d.width / 2 + d.height / 2, y: d.cy };
}

export const boxesOverlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Глубины слоёв отрисовки внутри сцены. */
export const DEPTH = {
  background: -1000,
  glowSpot: -950,
  nebula: -900,
  stars: -800,
  bodies: 0,
  fx: 500,
  vignette: 900,
  ui: 100,
  hint: 200,
  toast: 300,
  dev: 1000,
  /** Зоны ввода экранов лежат выше слоя с затемнением, иначе его интерактивный прямоугольник перехватывает тапы. */
  screenInput: 2000,
} as const;

/** Шапка и вкладки экранов «Атлас» и «Темы» (STYLE, «Атлас», «Экран «Темы»»). */
export const SCREEN_LAYOUT = {
  title: { x: 32, y: 56, fontSize: FONT_SIZE.L },
  /** «N/M» рядом с заголовком атласа. */
  counter: { gap: 16, fontSize: FONT_SIZE.M },
  goal: { x: 32, y: 96, fontSize: FONT_SIZE.S },
  close: { cx: 478, cy: 56, size: 64, iconPx: 44 },
  tabs: { y: 116, width: 240, height: 56, lefts: [24, 276] as readonly number[] },
} as const;

export interface GridLayout {
  readonly columns: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly gap: number;
  readonly marginX: number;
}

/** Атлас (STYLE, «Атлас»). */
export const ATLAS_LAYOUT = {
  chips: {
    rowsY: [188, 248] as readonly number[],
    height: 52,
    gap: 8,
    marginX: 24,
    widthAll: 192,
    width: 92,
    iconPx: 24,
    iconX: 7,
    textGap: 4,
    dotSize: 12,
    /** S (20) не вмещает «10/15» рядом с иконкой в чипе 92 px: чуть меньше (допущение Ф5). */
    fontSize: 18,
  },
  cardsArea: { x: 0, y: 316, width: ZONE.width, height: 620 },
  sectorsArea: { x: 0, y: 188, width: ZONE.width, height: 748 },
  grid: { columns: 3, cellWidth: 156, cellHeight: 168, gap: 12, marginX: 24 } satisfies GridLayout,
  card: {
    radius: 16,
    art: { cx: 78, cy: 60, size: 100 },
    name: { cx: 78, cy: 136, wrapWidth: 140, fontSize: FONT_SIZE.S, lineSpacing: 0 },
    kindIcon: { x: 8, y: 8, size: 28 },
    tierMark: { right: 10, top: 10, size: 22 },
    count: { right: 10, y: 80, width: 56, height: 28, fontSize: FONT_SIZE.S },
    newBadge: { x: 8, y: 8, width: 60, height: 26, fontSize: FONT_SIZE.S },
    question: { cx: 78, cy: 60, fontSize: FONT_SIZE.L },
    tierGap: 3,
  },
  sectorRow: {
    width: 496,
    height: 132,
    gap: 12,
    marginX: 22,
    radius: 24,
    emblem: { x: 22, size: 88 },
    text: { x: 126, nameY: 36, speciesY: 70, progressY: 98, nameSize: 26, smallSize: FONT_SIZE.S },
    button: { width: 150, height: 56, right: 20 },
    gemPx: 28,
  },
} as const;

/** Экран «Темы» (STYLE, «Темы», «Экран «Темы»», «Вкладка «Музыка»»). */
export const THEMES_LAYOUT = {
  area: { x: 0, y: 188, width: ZONE.width, height: 748 },
  tile: { width: 240, height: 300, gap: 12, marginX: 24, columns: 2, radius: 24, dots: 9, bodyPx: 100, footerHeight: 96, bodyCy: 62, lockY: 40, rewarded: { y: 124, height: 56, margin: 16 } },
  track: {
    width: 496,
    height: 120,
    gap: 12,
    marginX: 22,
    radius: 24,
    circle: 72,
    nameSize: 24,
    moodSize: 22,
    button: { width: 116, height: 56, right: 20 },
    nameWrap: 192,
    rewardedButton: { width: 56, height: 56 },
  },
} as const;
