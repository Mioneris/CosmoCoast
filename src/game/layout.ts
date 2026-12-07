// Геометрия сцен в логических px игровой зоны (docs/architecture.md: раскладка — геометрия сцены,
// а не баланс, поэтому живёт здесь, а не в config.json). Размер зоны — из config.json → canvas.
// Позиции и размеры HUD — docs/STYLE.md, «UI».
import { config } from '../data';
import { CALM, FONT_SIZE, HYPERJUMP } from './style';
import type { Orientation } from './model/orientation';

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

/** Минимальная высота тап-зоны таблетки «×2» (в портрете она 56, в ландшафте таблетка тоньше). */
const DOUBLE_MIN_HIT_PX = 48;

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
  jumpBar: { cx: ZONE.centerX, cy: 124, width: 340, height: 14, radius: 7, trackAlpha: 0.15, hitHeight: 40, soonMaxWidth: 340, soonHeight: 36, soonPadding: 20, soonFontSize: FONT_SIZE.S, soonFill: '#1B1F4A', soonStrokePx: 2, soonStrokeAlpha: 0.35 },
  sectorChip: { x: 24, y: 146, width: 152, height: 36, emblemPx: 24, checkPx: 20, padding: 10, fontSize: FONT_SIZE.S },
  /**
   * «×2»: правый край 516, y 162..218 (STYLE, «UI»). Ширина 208 (x 308..516), а не 176: группа «значок + Реклама + пыль + ×2»
   * в RU = 28+85+28+24 + 3 зазора = 183 px при полях 12 > 152 (живой Nunito 800, замер Ф17); одна ширина для обоих состояний.
   */
  double: { cx: 412, cy: 190, width: 208, height: 56, badgePx: 28, padding: 12, fontSize: FONT_SIZE.S, gemPx: 28, gemGap: 6 },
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

/** Значок rewarded на кнопке «Новый вид»: в портрете (круг 150) 28 px, отступ 17, подложка 19; в ландшафте ≈ четверть круга, не меньше 14. */
export function discoveryBadgeSpec(size: number): { readonly px: number; readonly inset: number; readonly under: number } {
  // портрет (круг 150): 28; ландшафт: ≈ четверть круга, не меньше 14 (значок сжимается вместе с кнопкой)
  const px = size >= 120 ? 28 : Math.max(14, 0.26 * size);
  return { px, inset: (px * 17) / 28, under: (px * 19) / 28 };
}

/** Коробки интерактивных кнопок HUD (без чипа сектора: он не интерактивный). */
export function hudButtonBoxes(h: HudLayout = HUD_LAYOUT): Readonly<Record<'pause' | 'sound' | 'atlas' | 'discovery' | 'themes' | 'jumpBar' | 'double', Box>> {
  // тап-зона не меньше MIN_BUTTON_PX, даже если кнопка нарисована мельче (ландшафт, Ф26в); в портрете размеры и так ≥ 64
  const zone = (b: { readonly cx: number; readonly cy: number; readonly size: number }): Box => centered(b.cx, b.cy, Math.max(b.size, MIN_BUTTON_PX), Math.max(b.size, MIN_BUTTON_PX));
  return {
    pause: zone(h.pause),
    sound: zone(h.sound),
    atlas: zone(h.atlas),
    discovery: zone(h.discovery),
    themes: zone(h.themes),
    jumpBar: centered(h.jumpBar.cx, h.jumpBar.cy, h.jumpBar.width, h.jumpBar.hitHeight),
    double: centered(h.double.cx, h.double.cy, h.double.width, Math.max(h.double.height, DOUBLE_MIN_HIT_PX)),
  };
}

/** Центр иконки dust-gem в таблетке пыли: сюда летят пылинки лопания (STYLE, «Лопание (FX)»). */
export function dustGemCenter(hud: HudLayout = HUD_LAYOUT): { readonly x: number; readonly y: number } {
  const d = hud.dust;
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
  /** Вкладки атласа: три таблетки 156×56, зазор 12 (STYLE «Атлас»); красная точка вкладки — 12 px. */
  tabs: { y: 116, width: 156, height: 56, lefts: [24, 192, 360] as readonly number[], dotSize: 12, fontSize: 26 },
  /** Область содержимого «Тем» без вкладок: сразу под шапкой. */
  contentTop: 116,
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
  /** Вкладка «Музыка»: область y 188..936, как у «Сектора». */
  musicArea: { x: 0, y: 188, width: ZONE.width, height: 748 },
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
  /** С Ф14 вкладок нет: плитки сразу под шапкой, y 116..936 (STYLE «Экран «Темы»»). */
  area: { x: 0, y: 116, width: ZONE.width, height: 820 },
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
    rewardedButton: { width: 56, height: 56 },
    /** Зазор между левым краем самого левого элемента справа и текстом (STYLE, гейт Ф14), px. */
    textGap: 12,
    /** Зазор между кнопкой rewarded и ценой / «Выбрать», px. */
    rewardedGap: 8,
    /** Эквалайзер играющего трека: столбики, шаг центров, зазор до подписи «Играет» (STYLE). */
    eq: { bars: 3, barWidth: 6, step: 10, labelGap: 8 },
    /** Бегущая строка «Играет», если группа не влезает в слот кнопки: пауза на краях и скорость, px/с. */
    marquee: { pauseMs: 1000, speedPxPerSec: 40 },
  },
} as const;

/**
 * Карта галактики на вкладке «Сектора» (docs/STYLE.md, «Атлас → Карта галактики»). Координаты — холст 540×960;
 * вид переводит их в координаты содержимого вычитанием `top`. Допущение STYLE: зона r 64 и расстояния проверить пальцем.
 */
export const GALAXY_MAP = {
  /** Область вкладки: y 188..936. */
  top: 188,
  height: 748,
  sceneSize: 160,
  hitRadius: 64,
  /** Центр области, сторона подписи (справа — текст слева от точки привязки), цвета сцены. */
  regions: [
    { id: 1, x: 185, y: 722, labelSide: 'right', main: '#C98B5E', second: '#E6E9FF' },
    { id: 2, x: 345, y: 604, labelSide: 'left', main: '#7A5CFF', second: '#2FD6C4' },
    { id: 3, x: 200, y: 486, labelSide: 'right', main: '#FF8A4D', second: '#FFC46B' },
    { id: 4, x: 355, y: 368, labelSide: 'left', main: '#FF4D8D', second: '#FF9A3D' },
    { id: 5, x: 245, y: 250, labelSide: 'right', main: '#4D6BFF', second: '#E8F0FF' },
  ] as const,
  label: { dx: 84, nameSize: FONT_SIZE.S, progressDy: 24, progressSize: 18, gemPx: 22, gemGap: 6, activeAlpha: 1, restAlpha: 0.8 },
  /** Подсветка текущей: 3 круга вокруг центра, «дыхание» множителем α. */
  current: { radii: [104, 91, 78], alphas: [0.14, 0.2, 0.23], breathMin: 0.55, breathMax: 0.85, periodMs: 4000 },
  /** Свечение закрытых: круги, ядро и пятно второго цвета; next ярче в 1,8 раза. */
  glow: { radii: [92, 72, 52], alphas: [0.07, 0.1, 0.13], coreRadius: 18, coreAlpha: 0.14, spotRadius: 30, spotDx: 14, spotDy: -10, spotAlpha: 0.1, flickerMin: 0.85, periodMs: 6000, nextBoost: 1.8 },
  fog: {
    color: '#1A1F3D',
    /** edge = y центра максимального открытого − edgeOffset. */
    edgeOffset: 70,
    fillAbove: 50,
    edgeTextureBelow: 30,
    edgeTextureHeight: 160,
    depthColor: '#20264C',
    depthAlpha: 0.7,
    depthCount: 5,
    stars: 26,
    sparks: 3,
    sparkPx: 8,
    driftEdge: { px: 6, periodMs: 12000 },
    driftDepth: { px: 4, periodMs: 9000 },
  },
  ring: { radius: 86, strokePx: 3, dash: 2, gap: 10, alpha: 0.5 },
  plate: { x: 22, y: 800, width: 496, height: 132, radius: 28, emblem: { x: 20, y: 22, size: 88 }, name: { x: 124, y: 42, size: 26 }, species: { x: 124, y: 78 }, progress: { x: 124, y: 106 }, button: { x: 328, y: 38, width: 150, height: 56 }, gemPx: 26, slideMs: 200, hideMs: 150, crossfadeMs: 120 },
  /** Покупка: туман отступает, свечение гаснет, сцена проявляется. */
  purchase: { fogMs: 1200, glowFadeMs: 600, sceneFadeMs: 800 },
  /** Сколько ниже верха области лежит край, когда купили всё: туман ушёл за верх. */
  edgeGone: 160,
} as const;

// ---------- раскладки по ориентации (Ф26, docs/STYLE.md «Ландшафт (Ф26)») ----------

type Widen<T> = T extends number ? number : T extends string ? string : T extends readonly (infer U)[] ? readonly Widen<U>[] : T extends object ? { readonly [K in keyof T]: Widen<T[K]> } : T;

/** Подпись «Нового вида» сбоку от круга (ландшафт): левый край, ширина переноса; в портрете её нет — подпись под кругом. */
interface DiscoverySide {
  readonly labelDx?: number;
  readonly labelWrap?: number;
}
export type HudLayout = Widen<typeof HUD_LAYOUT> & { readonly discovery: DiscoverySide };
type JumpPart = { readonly cx?: number };
export type JumpLayout = Omit<Widen<typeof JUMP_LAYOUT>, 'emblem' | 'title' | 'need'> & {
  readonly emblem: Widen<typeof JUMP_LAYOUT.emblem> & JumpPart;
  readonly title: Widen<typeof JUMP_LAYOUT.title> & JumpPart;
  readonly need: Widen<typeof JUMP_LAYOUT.need> & JumpPart;
};
export type PauseLayout = Widen<typeof PAUSE_LAYOUT>;
export type BootLayout = Widen<typeof BOOT_LAYOUT>;

/** Всё, что зависит от раскладки: геометрия экранов этой фазы и вертикальные позиции фраз. */
export interface LayoutSet {
  readonly orientation: Orientation;
  /** Ширина и высота HUD-зоны, логические px (x от её левого края, y от верха). */
  readonly zoneWidth: number;
  readonly zoneHeight: number;
  readonly hud: HudLayout;
  readonly jump: JumpLayout;
  readonly pause: PauseLayout;
  readonly boot: BootLayout;
  /** Спокойные фразы (STYLE «Спокойная фраза»): центр по x — центр зоны; y — по экранам. */
  readonly calm: { readonly flightY: number; readonly pauseY: number; readonly bootY: number };
  /** Надпись прибытия гиперпрыжка: y центра. */
  readonly arrivalY: number;
}

const PORTRAIT_SET: LayoutSet = {
  orientation: 'portrait',
  zoneWidth: ZONE.width,
  zoneHeight: ZONE.height,
  hud: HUD_LAYOUT,
  jump: JUMP_LAYOUT,
  pause: PAUSE_LAYOUT,
  boot: BOOT_LAYOUT,
  calm: { flightY: CALM.flightY, pauseY: CALM.pauseY, bootY: CALM.boot.y },
  arrivalY: HYPERJUMP.labelY,
};

/** Подпись «Нового вида» не уже этого (две строки не короче), px. */
const LABEL_GAP_PX = 10;

/**
 * HUD ландшафта — «две боковые рейки» (Ф26в, решено Ильясом 07.12; числа — допущение до телефона, штаб перенесёт в STYLE).
 * Слева сверху вниз: пауза, чип сектора, «Атлас»; справа: звук, «×2», «Темы». Сверху по центру пыль и тонкая полоска,
 * снизу по центру «Новый вид» — это же место отведено под будущую кнопку «Новое тело» (размер того же порядка).
 * Иконки заметно мельче портретных; тап-зоны не меньше MIN_BUTTON_PX (см. hudButtonBoxes).
 */
export const LANDSCAPE_RAIL = {
  /** Нижний край нижних кнопок отстоит от низа зоны на margin; верх верхних — на margin. */
  round: { size: 48, iconPx: 32, cy: 56 },
  dust: { width: 150, height: 44, gemPx: 30, gap: 8, fontSize: 26, cy: 56 },
  jumpBar: { cy: 100, width: 240, height: 10, radius: 5, soonMaxWidth: 240, soonHeight: 30, soonPadding: 16, soonFontSize: 18 },
  sectorChip: { cy: 118, width: 120, height: 32, emblemPx: 22, checkPx: 18, padding: 8, fontSize: 18 },
  double: { cy: 118, width: 180, height: 40, badgePx: 22, padding: 10, fontSize: 18, gemPx: 22, gemGap: 5 },
  corner: { size: 72, radius: 20, atlasIconPx: 34, themesIconPx: 36, fontSize: 18 },
  discovery: { size: 84, ringPx: 7, discPx: 66, iconPx: 32, labelFontSize: 18 },
  dot: { size: 18, strokePx: 3 },
} as const;

/**
 * Потолок экранного масштаба HUD ландшафта (Ф26в, допущение): CSS px на 1 логический px, больше которого HUD не растёт.
 * На телефоне (390 px высоты) масштаб 0,72 — HUD как есть; на ноутбуке и мониторе (1,33…2,0) он сжимается в логических px,
 * чтобы на экране иконки оставались размером ≈ с телефонными, а поле полёта — свободным. Тап-зоны (MIN_BUTTON_PX) не сжимаются.
 */
export const HUD_SCREEN_CAP = 1;
/** Нижняя граница коэффициента сжатия и шаг его округления (шаг нужен, чтобы HUD не перекладывался на каждый пиксель ресайза). */
const HUD_FIT_MIN = 0.4;
const HUD_FIT_STEP = 0.05;

/** Коэффициент сжатия HUD ландшафта по экранному масштабу (CSS px на логический px): 1 на телефоне, меньше на больших окнах. */
export function hudFitFor(cssScale: number): number {
  if (!Number.isFinite(cssScale) || cssScale <= HUD_SCREEN_CAP) return 1;
  const fit = Math.round((HUD_SCREEN_CAP / cssScale) / HUD_FIT_STEP) * HUD_FIT_STEP;
  return Math.max(HUD_FIT_MIN, Math.min(1, Number(fit.toFixed(2))));
}

function landscapeSet(zoneWidth: number, fit: number): LayoutSet {
  const { margin, height } = config.orientation.landscape;
  const W = zoneWidth;
  const cx = W / 2;
  const right = W - margin;
  const h = HUD_LAYOUT;
  const R = LANDSCAPE_RAIL;
  /** Размер в логических px с учётом сжатия (целые px: чёткие края). */
  const s = (n: number): number => Math.max(1, Math.round(n * fit));
  // центр кнопки: отступ margin до её видимого края, но тап-зона MIN_BUTTON_PX целиком в окне
  const edgeCenter = (size: number): number => Math.max(MIN_BUTTON_PX / 2, margin + size / 2);
  const gap = s(22);
  const roundSize = s(R.round.size);
  const topCy = edgeCenter(roundSize);
  const railCx = edgeCenter(roundSize);
  const dustH = s(R.dust.height);
  const barCy = topCy + dustH / 2 + gap;
  const chipH = s(R.sectorChip.height);
  const doubleH = s(R.double.height);
  const doubleW = s(R.double.width);
  // ряд чипа и «×2» под кнопками паузы и звука; тап-зона «×2» не заходит на тап-зону звука
  const rowCy = Math.max(topCy + roundSize / 2 + gap + Math.max(chipH, doubleH) / 2, topCy + MIN_BUTTON_PX / 2 + DOUBLE_MIN_HIT_PX / 2);
  const chipCy = rowCy;
  const doubleCy = rowCy;
  const cornerSize = s(R.corner.size);
  const cornerCx = edgeCenter(cornerSize);
  const cornerCy = height - edgeCenter(cornerSize);
  const discoverySize = s(R.discovery.size);
  const discoveryCy = height - edgeCenter(discoverySize);
  const labelGap = s(LABEL_GAP_PX);
  const labelDx = discoverySize / 2 + labelGap;
  const themesLeft = W - cornerCx - cornerSize / 2;
  const hud: HudLayout = {
    ...h,
    dust: { ...h.dust, cx, cy: topCy, width: s(R.dust.width), height: dustH, gemPx: s(R.dust.gemPx), gap: s(R.dust.gap), fontSize: s(R.dust.fontSize) },
    pause: { ...h.pause, size: roundSize, iconPx: s(R.round.iconPx), cx: railCx, cy: topCy },
    sound: { ...h.sound, size: roundSize, iconPx: s(R.round.iconPx), cx: W - railCx, cy: topCy },
    jumpBar: {
      ...h.jumpBar,
      cx,
      cy: barCy,
      width: s(R.jumpBar.width),
      height: Math.max(6, s(R.jumpBar.height)),
      radius: Math.max(3, s(R.jumpBar.radius)),
      soonMaxWidth: s(R.jumpBar.soonMaxWidth),
      soonHeight: s(R.jumpBar.soonHeight),
      soonPadding: s(R.jumpBar.soonPadding),
      soonFontSize: s(R.jumpBar.soonFontSize),
    },
    sectorChip: {
      ...h.sectorChip,
      x: margin,
      y: chipCy - chipH / 2,
      width: s(R.sectorChip.width),
      height: chipH,
      emblemPx: s(R.sectorChip.emblemPx),
      checkPx: s(R.sectorChip.checkPx),
      padding: s(R.sectorChip.padding),
      fontSize: s(R.sectorChip.fontSize),
    },
    double: {
      ...h.double,
      cx: right - doubleW / 2,
      cy: doubleCy,
      width: doubleW,
      height: doubleH,
      badgePx: s(R.double.badgePx),
      padding: s(R.double.padding),
      fontSize: s(R.double.fontSize),
      gemPx: s(R.double.gemPx),
      gemGap: s(R.double.gemGap),
    },
    atlas: { ...h.atlas, size: cornerSize, radius: s(R.corner.radius), iconPx: s(R.corner.atlasIconPx), fontSize: s(R.corner.fontSize), cx: cornerCx, cy: cornerCy },
    discovery: {
      ...h.discovery,
      size: discoverySize,
      ringPx: Math.max(3, s(R.discovery.ringPx)),
      discPx: s(R.discovery.discPx),
      iconPx: s(R.discovery.iconPx),
      labelFontSize: s(R.discovery.labelFontSize),
      cx,
      cy: discoveryCy,
      labelDy: 0,
      labelDx,
      labelWrap: Math.min(s(150), themesLeft - (cx + labelDx) - labelGap),
    },
    themes: { ...h.themes, size: cornerSize, radius: s(R.corner.radius), iconPx: s(R.corner.themesIconPx), cx: W - cornerCx, cy: cornerCy },
    dot: { size: Math.max(10, s(R.dot.size)), strokePx: Math.max(2, s(R.dot.strokePx)) },
    toast: { ...h.toast, cx, cy: 258, height: s(h.toast.height), paddingX: s(h.toast.paddingX), fontSize: s(h.toast.fontSize) },
    tapHint: { ...h.tapHint, wordDy: -92 },
    devFps: { ...h.devFps, x: 148, y: height - 10 },
  };
  const cardWidth = Math.min(720, W - 48);
  const cardLeft = cx - cardWidth / 2;
  const cardRight = cx + cardWidth / 2;
  const colWidth = Math.min(300, (cardWidth - 80 - 24) / 2);
  const leftCx = cardLeft + 40 + colWidth / 2;
  const rightCx = cardRight - 40 - colWidth / 2;
  const j = JUMP_LAYOUT;
  const cardCy = 270;
  const cardHeight = 380;
  const jump: JumpLayout = {
    ...j,
    card: { cx, cy: cardCy, width: cardWidth, height: cardHeight, radius: 36 },
    textMaxWidth: colWidth,
    emblem: { cx: leftCx, cy: 170, size: 96 },
    title: { ...j.title, cx: leftCx, cy: 270, cyTwoLines: 258, maxWidth: colWidth },
    need: { ...j.need, cx: leftCx, cy: 345 },
    go: { ...j.go, cx: rightCx, cy: 250, width: colWidth },
    rare: { ...j.rare, cx: rightCx, cy: 350, width: colWidth },
    close: { ...j.close, cx: cardRight - j.close.zone / 2, cy: cardCy - cardHeight / 2 + j.close.zone / 2 },
  };
  const p = PAUSE_LAYOUT;
  const pause: PauseLayout = {
    title: { ...p.title, cx, cy: 150 },
    resume: { ...p.resume, cx, cy: 270 },
    sound: { ...p.sound, cx, cy: 370 },
  };
  const b = BOOT_LAYOUT;
  const boot: BootLayout = {
    tagline: { ...b.tagline, x: cx, y: 230 },
    loading: { ...b.loading, x: cx, y: 340 },
    bar: { ...b.bar, cx, cy: 386 },
  };
  return { orientation: 'landscape', zoneWidth: W, zoneHeight: height, hud, jump, pause, boot, calm: { flightY: 330, pauseY: 470, bootY: 450 }, arrivalY: 230 };
}

/** Раскладка по ориентации; zoneWidth и hudFit (сжатие HUD на больших окнах, hudFitFor) нужны только ландшафту. Портретный набор — константы выше. */
export function layoutFor(orientation: Orientation, zoneWidth: number = ZONE.width, hudFit = 1): LayoutSet {
  return orientation === 'portrait' ? PORTRAIT_SET : landscapeSet(zoneWidth, hudFit);
}

/** Коробка подписи «Нового вида» (для проверки пересечений): под кругом в портрете, сбоку в ландшафте. */
export function discoveryLabelBox(hud: HudLayout, labelWidth: number, labelHeight: number): Box {
  const d = hud.discovery;
  if (d.labelDx === undefined) return centered(d.cx, d.cy + d.labelDy, labelWidth, labelHeight);
  return { x: d.cx + d.labelDx, y: d.cy - labelHeight / 2, width: labelWidth, height: labelHeight };
}
