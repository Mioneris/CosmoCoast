// Геометрия сцен в логических px игровой зоны (docs/architecture.md: раскладка — геометрия сцены,
// а не баланс, поэтому живёт здесь, а не в config.json). Размер зоны — из config.json → canvas.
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

/** Глубины слоёв отрисовки. */
export const DEPTH = {
  background: -1000,
  ui: 100,
} as const;
