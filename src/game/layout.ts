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
  pause: { cx: 62, cy: 56, size: 64, iconPx: 30 },
  sound: { cx: 478, cy: 56, size: 64, iconPx: 30 },
  jumpBar: { cx: ZONE.centerX, cy: 124, width: 340, height: 14, radius: 7, trackAlpha: 0.15, hitHeight: 40 },
  sectorChip: { x: 24, y: 146, width: 152, height: 36, emblemPx: 24, checkPx: 20, padding: 10, fontSize: FONT_SIZE.S },
  atlas: { cx: 100, cy: 850, size: 112, radius: 28, iconPx: 48, fontSize: FONT_SIZE.S },
  supernova: { cx: ZONE.centerX, cy: 850, size: 150, ringPx: 12, discPx: 120, iconPx: 56 },
  themes: { cx: 440, cy: 850, size: 112, radius: 28, iconPx: 52 },
  /** Индикатор-точка: круг 22 + обводка 4 в правом верхнем углу кнопки. */
  dot: { size: 22, strokePx: 4 },
  /** Тост: центр y=258 (230..286), ширина по тексту, не больше 492. */
  toast: { cx: ZONE.centerX, cy: 258, height: 56, maxWidth: 492, paddingX: 28, fontSize: FONT_SIZE.M },
  /** Подсказка-палец: рука 96 под телом справа-снизу, слово ui.hint.tap над телом. Допущение (Ф4). */
  tapHint: { handDx: 18, handDy: 30, wordDy: -110, wordHeight: 52, wordPaddingX: 24, fontSize: FONT_SIZE.M },
  /** Dev-счётчик fps (?fps=1): левый нижний угол зоны, под кнопкой «Атлас». */
  devFps: { x: 12, y: ZONE.height - 10, fontSize: FONT_SIZE.S },
} as const;

/** Пауза (STYLE, «UI»): затемнение + «Продолжить» и «Звук» 360×80. Вертикальные позиции — допущение (Ф4). */
export const PAUSE_LAYOUT = {
  title: { cx: ZONE.centerX, cy: 360, fontSize: FONT_SIZE.L },
  resume: { cx: ZONE.centerX, cy: 480, width: 360, height: 80, fontSize: FONT_SIZE.M },
  sound: { cx: ZONE.centerX, cy: 580, width: 360, height: 80, fontSize: FONT_SIZE.M },
} as const;

/** Коробки интерактивных кнопок HUD (без чипа сектора: он не интерактивный). */
export function hudButtonBoxes(): Readonly<Record<'pause' | 'sound' | 'atlas' | 'supernova' | 'themes' | 'jumpBar', Box>> {
  const h = HUD_LAYOUT;
  return {
    pause: centered(h.pause.cx, h.pause.cy, h.pause.size, h.pause.size),
    sound: centered(h.sound.cx, h.sound.cy, h.sound.size, h.sound.size),
    atlas: centered(h.atlas.cx, h.atlas.cy, h.atlas.size, h.atlas.size),
    supernova: centered(h.supernova.cx, h.supernova.cy, h.supernova.size, h.supernova.size),
    themes: centered(h.themes.cx, h.themes.cy, h.themes.size, h.themes.size),
    jumpBar: centered(h.jumpBar.cx, h.jumpBar.cy, h.jumpBar.width, h.jumpBar.hitHeight),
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
} as const;
