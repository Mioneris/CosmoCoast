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

/**
 * Сжатие HUD ландшафта на больших окнах (повторяет hudFitFor в src/game/layout.ts): экранный масштаб = высота окна / 540
 * (CSS px на логический px), потолок 1, шаг 0,05, не ниже 0,4. Совпадение проверяет tests/release-audit.test.ts.
 */
export function hudFitOf(width, height) {
  const css = zoneInWindow(width, height).scale;
  if (css <= 1) return 1;
  return Math.max(0.4, Math.min(1, Number((Math.round(1 / css / 0.05) * 0.05).toFixed(2))));
}

/** Числа ландшафта (LANDSCAPE_RAIL, Ф26в) в логических px при сжатии fit; тап-зона кнопки не меньше 64. */
function railOf(width, height) {
  const fit = hudFitOf(width, height);
  const s = (n) => Math.max(1, Math.round(n * fit));
  const edge = (size) => Math.max(32, 24 + size / 2);
  const round = s(48);
  const corner = s(72);
  const disc = s(84);
  return { s, round, corner, disc, topCy: edge(round), railCx: edge(round), cornerCx: edge(corner), cornerCy: LANDSCAPE.height - edge(corner), discCy: LANDSCAPE.height - edge(disc) };
}

/** Коробки HUD в координатах зоны для окна проверки. */
export function hudBoxesFor(width, height) {
  if (orientationOf(width, height) === 'portrait') return HUD_BOXES;
  const W = zoneWidthOf(width, height);
  const r = railOf(width, height);
  const zone = (cx, cy, size) => ({ x: cx - Math.max(size, 64) / 2, y: cy - Math.max(size, 64) / 2, width: Math.max(size, 64), height: Math.max(size, 64) });
  const chipH = r.s(32);
  const rowCy = Math.max(r.topCy + r.round / 2 + r.s(22) + Math.max(chipH, r.s(40)) / 2, r.topCy + 32 + 24);
  return {
    pause: zone(r.railCx, r.topCy, r.round),
    dust: { x: W / 2 - r.s(150) / 2, y: r.topCy - r.s(44) / 2, width: r.s(150), height: r.s(44) },
    sound: zone(W - r.railCx, r.topCy, r.round),
    sectorChip: { x: 24, y: rowCy - chipH / 2, width: r.s(120), height: chipH },
    atlas: zone(r.cornerCx, r.cornerCy, r.corner),
    themes: zone(W - r.cornerCx, r.cornerCy, r.corner),
  };
}

/** Точки нажатия в координатах зоны для окна проверки. */
export function tapPointsFor(width, height) {
  if (orientationOf(width, height) === 'portrait') return TAP;
  const W = zoneWidthOf(width, height);
  const r = railOf(width, height);
  return {
    firstBody: { x: W / 2, y: 255 },
    pause: { x: r.railCx, y: r.topCy },
    sound: { x: W - r.railCx, y: r.topCy },
    atlas: { x: r.cornerCx, y: r.cornerCy },
    discovery: { x: W / 2, y: r.discCy },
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
