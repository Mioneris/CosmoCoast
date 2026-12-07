// Геометрия для release-audit: зона 540×960 по центру окна и коробки HUD в координатах зоны.
// Числа повторяют src/game/layout.ts (ZONE, HUD_LAYOUT); совпадение проверяет tests/release-audit.test.ts.
export const ZONE = { width: 540, height: 960 };

/** Элементы HUD, которые должны быть видны в полёте у игрока с одной карточкой (без рекламы). */
export const HUD_BOXES = {
  pause: { x: 30, y: 24, width: 64, height: 64 },
  dust: { x: 175, y: 28, width: 190, height: 56 },
  sound: { x: 446, y: 24, width: 64, height: 64 },
  sectorChip: { x: 24, y: 146, width: 152, height: 36 },
  atlas: { x: 44, y: 794, width: 112, height: 112 },
  themes: { x: 384, y: 794, width: 112, height: 112 },
};

/** Точки нажатия в координатах зоны. */
export const TAP = {
  firstBody: { x: 270, y: 480 },
  pause: { x: 62, y: 56 },
  sound: { x: 478, y: 56 },
  /** «×» экранов атласа и «Тем» стоит на месте кнопки звука. */
  close: { x: 478, y: 56 },
  atlas: { x: 100, y: 850 },
  discovery: { x: 270, y: 850 },
  /** «Продолжить» на экране паузы. */
  resume: { x: 270, y: 480 },
};

/** Ландшафт (Ф26): высота зоны 540, ширина зажата в [702, 1260] (config.json → orientation.landscape). */
export const LANDSCAPE = { height: 540, minWidth: 702, maxWidth: 1260, landscapeFromAspect: 1.3 };

/** Раскладка окна проверки: окна аудита далеки от порогов гистерезиса, хватает одного порога. */
export function orientationOf(width, height) {
  return width / height >= LANDSCAPE.landscapeFromAspect ? 'landscape' : 'portrait';
}

/** Зона в CSS px окна: портрет — масштаб по меньшей стороне, ландшафт — по высоте (но не уже 702), по центру (game/view/viewport.ts). */
export function zoneInWindow(width, height) {
  if (orientationOf(width, height) === 'portrait') {
    const scale = Math.min(width / ZONE.width, height / ZONE.height);
    return { scale, left: (width - ZONE.width * scale) / 2, top: (height - ZONE.height * scale) / 2 };
  }
  const scale = Math.min(height / LANDSCAPE.height, width / LANDSCAPE.minWidth);
  const zoneWidth = Math.min(LANDSCAPE.maxWidth, Math.max(LANDSCAPE.minWidth, width / scale));
  return { scale, left: (width - zoneWidth * scale) / 2, top: (height - LANDSCAPE.height * scale) / 2, zoneWidth };
}

/** Ширина зоны (в логических px) для окна. */
export function zoneWidthOf(width, height) {
  return zoneInWindow(width, height).zoneWidth ?? ZONE.width;
}

/** Коробки HUD в координатах зоны для окна проверки. */
export function hudBoxesFor(width, height) {
  if (orientationOf(width, height) === 'portrait') return HUD_BOXES;
  const W = zoneWidthOf(width, height);
  // Ф26в, «две боковые рейки»: тап-зоны кнопок 64; числа повторяют LANDSCAPE_RAIL в src/game/layout.ts
  return {
    pause: { x: 24, y: 24, width: 64, height: 64 },
    dust: { x: W / 2 - 75, y: 34, width: 150, height: 44 },
    sound: { x: W - 88, y: 24, width: 64, height: 64 },
    sectorChip: { x: 24, y: 102, width: 120, height: 32 },
    atlas: { x: 24, y: 444, width: 72, height: 72 },
    themes: { x: W - 96, y: 444, width: 72, height: 72 },
  };
}

/** Точки нажатия в координатах зоны для окна проверки. «×» атласа в ландшафте — в портретной колонке, см. closePointInWindow. */
export function tapPointsFor(width, height) {
  if (orientationOf(width, height) === 'portrait') return TAP;
  const W = zoneWidthOf(width, height);
  return {
    firstBody: { x: W / 2, y: 255 },
    pause: { x: 56, y: 56 },
    sound: { x: W - 56, y: 56 },
    atlas: { x: 60, y: 480 },
    discovery: { x: W / 2, y: 474 },
    resume: { x: W / 2, y: 270 },
  };
}

/** «×» атласа и «Тем» в CSS px окна: в ландшафте экран — портретная колонка высотой в окно, по центру. */
export function closePointInWindow(width, height) {
  if (orientationOf(width, height) === 'portrait') return toWindow(TAP.close, width, height);
  const k = height / ZONE.height;
  return { x: width / 2 + (TAP.close.x - ZONE.width / 2) * k, y: TAP.close.y * k };
}

/** Точка зоны → CSS px окна. */
export function toWindow(point, width, height) {
  const z = zoneInWindow(width, height);
  return { x: z.left + point.x * z.scale, y: z.top + point.y * z.scale };
}

/** Коробка зоны → CSS px окна. */
export function boxInWindow(box, width, height) {
  const z = zoneInWindow(width, height);
  return { x: z.left + box.x * z.scale, y: z.top + box.y * z.scale, width: box.width * z.scale, height: box.height * z.scale };
}

/** Коробка целиком внутри окна (HUD не обрезан). */
export function insideWindow(box, width, height, slack = 0.5) {
  return box.x >= -slack && box.y >= -slack && box.x + box.width <= width + slack && box.y + box.height <= height + slack;
}

/** Окна проверки (гайд Playgama «Responsive layout» и решение 09.11): CSS px и плотность пикселей скриншота. */
export const WINDOWS = [
  { width: 360, height: 640, dpr: 2 },
  { width: 412, height: 915, dpr: 2 },
  { width: 640, height: 640, dpr: 2 },
  { width: 1280, height: 720, dpr: 1 },
  { width: 1920, height: 1080, dpr: 1 },
  { width: 2560, height: 1080, dpr: 1 },
];
