// Рисованные кодом элементы HUD (STYLE «Список ассетов»: кнопки, панели, кольцо заряда, полоска — кодом)
// и плейсхолдеры иконок до Ф7 (pause, sound, atlas, themes, supernova, dust-gem, hand, check, эмблема).
// Иконки — простые фигуры в стиле STYLE «Язык форм»: обводка, round caps, залитые акценты.
import type Phaser from 'phaser';
import { hexToInt } from '../model/color';
import { UI_COLOR, UI_SURFACE } from '../style';

type G = Phaser.GameObjects.Graphics;

const WHITE = 0xffffff;

/** Поверхность UI: заливка #161B3F α .85 и обводка 3 px белая α .25. */
export function surfaceRoundRect(g: G, x: number, y: number, w: number, h: number, r: number, fill: string = UI_COLOR.surface): void {
  g.fillStyle(hexToInt(fill), UI_SURFACE.alpha).fillRoundedRect(x, y, w, h, r);
  g.lineStyle(UI_SURFACE.strokePx, WHITE, UI_SURFACE.strokeAlpha).strokeRoundedRect(x, y, w, h, r);
}

export function surfaceCircle(g: G, cx: number, cy: number, r: number, fill: string = UI_COLOR.surface): void {
  g.fillStyle(hexToInt(fill), UI_SURFACE.alpha).fillCircle(cx, cy, r);
  g.lineStyle(UI_SURFACE.strokePx, WHITE, UI_SURFACE.strokeAlpha).strokeCircle(cx, cy, r);
}

/** Индикатор-точка: круг 22 #FF5A5A с обводкой 4 цвета фона. */
export function dot(g: G, cx: number, cy: number, size: number, stroke: number): void {
  g.fillStyle(hexToInt(UI_COLOR.shade), 1).fillCircle(cx, cy, size / 2 + stroke);
  g.fillStyle(hexToInt(UI_COLOR.dot), 1).fillCircle(cx, cy, size / 2);
}

/** Иконка в квадрате size с центром (cx, cy); толщина обводки — 8 из 100. */
const stroke = (size: number): number => Math.max(2, (size * 8) / 100);

export function iconPause(g: G, cx: number, cy: number, size: number): void {
  const w = size * 0.22;
  const h = size * 0.7;
  g.fillStyle(hexToInt(UI_COLOR.text), 1);
  g.fillRoundedRect(cx - size * 0.28, cy - h / 2, w, h, w / 2);
  g.fillRoundedRect(cx + size * 0.06, cy - h / 2, w, h, w / 2);
}

export function iconPlay(g: G, cx: number, cy: number, size: number, color: string = UI_COLOR.text): void {
  g.fillStyle(hexToInt(color), 1).fillTriangle(cx - size * 0.28, cy - size * 0.36, cx - size * 0.28, cy + size * 0.36, cx + size * 0.38, cy);
}

export function iconSound(g: G, cx: number, cy: number, size: number, on: boolean): void {
  const c = hexToInt(UI_COLOR.text);
  const s = size / 100;
  g.fillStyle(c, 1);
  g.fillPoints(
    [
      { x: cx - 40 * s, y: cy - 14 * s },
      { x: cx - 18 * s, y: cy - 14 * s },
      { x: cx + 6 * s, y: cy - 36 * s },
      { x: cx + 6 * s, y: cy + 36 * s },
      { x: cx - 18 * s, y: cy + 14 * s },
      { x: cx - 40 * s, y: cy + 14 * s },
    ],
    true,
  );
  g.lineStyle(stroke(size), c, 1);
  if (on) {
    g.beginPath().arc(cx + 8 * s, cy, 20 * s, -0.9, 0.9).strokePath();
    g.beginPath().arc(cx + 8 * s, cy, 36 * s, -0.9, 0.9).strokePath();
  } else {
    g.lineBetween(cx + 18 * s, cy - 16 * s, cx + 42 * s, cy + 16 * s);
    g.lineBetween(cx + 42 * s, cy - 16 * s, cx + 18 * s, cy + 16 * s);
  }
}

export function iconAtlas(g: G, cx: number, cy: number, size: number): void {
  const s = size / 100;
  g.lineStyle(stroke(size), hexToInt(UI_COLOR.text), 1);
  g.strokeRoundedRect(cx - 34 * s, cy - 40 * s, 68 * s, 80 * s, 10 * s);
  g.lineBetween(cx - 18 * s, cy - 40 * s, cx - 18 * s, cy + 40 * s);
  g.fillStyle(hexToInt(UI_COLOR.accent), 1).fillCircle(cx + 9 * s, cy - 6 * s, 12 * s);
}

export function iconThemes(g: G, cx: number, cy: number, size: number): void {
  const s = size / 100;
  g.lineStyle(stroke(size), hexToInt(UI_COLOR.text), 1).strokeCircle(cx, cy, 40 * s);
  const dots: [number, number, string][] = [
    [-16, -18, UI_COLOR.accent],
    [14, -20, UI_COLOR.rare],
    [22, 8, UI_COLOR.dust],
    [-20, 12, UI_COLOR.success],
  ];
  for (const [dx, dy, color] of dots) g.fillStyle(hexToInt(color), 1).fillCircle(cx + dx * s, cy + dy * s, 9 * s);
}

export function iconSupernova(g: G, cx: number, cy: number, size: number, color: string): void {
  const points: { x: number; y: number }[] = [];
  const rays = 8;
  for (let i = 0; i < rays * 2; i++) {
    const a = (i / (rays * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = (i % 2 === 0 ? 0.48 : 0.2) * size;
    points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  g.fillStyle(hexToInt(color), 1).fillPoints(points, true);
}

/** Плейсхолдер dust-gem: гранёный алмаз #FFD36B. */
export function iconDustGem(g: G, cx: number, cy: number, size: number): void {
  const h = size / 2;
  g.fillStyle(hexToInt(UI_COLOR.dust), 1).fillPoints(
    [
      { x: cx, y: cy - h },
      { x: cx + h * 0.8, y: cy - h * 0.2 },
      { x: cx, y: cy + h },
      { x: cx - h * 0.8, y: cy - h * 0.2 },
    ],
    true,
  );
  g.fillStyle(WHITE, 0.45).fillTriangle(cx, cy - h, cx - h * 0.8, cy - h * 0.2, cx, cy - h * 0.2);
}

export function iconCheck(g: G, cx: number, cy: number, size: number, color: string): void {
  const s = size / 100;
  g.lineStyle(Math.max(2, 14 * s), hexToInt(color), 1);
  g.beginPath();
  g.moveTo(cx - 34 * s, cy + 2 * s);
  g.lineTo(cx - 8 * s, cy + 28 * s);
  g.lineTo(cx + 36 * s, cy - 26 * s);
  g.strokePath();
}

/** Плейсхолдер эмблемы сектора: диск цвета туманности сектора (у сектора 1 — акцент) и кольцо. */
export function emblemPlaceholder(g: G, cx: number, cy: number, size: number, color: string): void {
  g.fillStyle(hexToInt(color), 1).fillCircle(cx, cy, size * 0.32);
  g.lineStyle(Math.max(1.5, size * 0.08), WHITE, 0.7).strokeEllipse(cx, cy, size, size * 0.4);
}

/** Плейсхолдер руки-подсказки: ладонь и указательный палец вверх; кончик пальца — (tipX, tipY). */
export function iconHand(g: G, size: number, tipX: number, tipY: number): void {
  const s = size / 100;
  const palm = { x: tipX - 4 * s, y: tipY + 32 * s, w: 52 * s, h: 56 * s, r: 18 * s };
  const finger = { x: tipX - 10 * s, y: tipY, w: 20 * s, h: 54 * s, r: 10 * s };
  g.fillStyle(hexToInt(UI_COLOR.text), 1);
  g.fillRoundedRect(palm.x, palm.y, palm.w, palm.h, palm.r);
  g.fillRoundedRect(finger.x, finger.y, finger.w, finger.h, finger.r);
  g.lineStyle(stroke(size) * 0.6, hexToInt(UI_COLOR.shade), 0.6);
  g.strokeRoundedRect(palm.x, palm.y, palm.w, palm.h, palm.r);
  g.strokeRoundedRect(finger.x, finger.y, finger.w, finger.h, finger.r);
}

// ---------- иконки экранов «Атлас» и «Темы» (плейсхолдеры до Ф7) ----------

export function iconClose(g: G, cx: number, cy: number, size: number): void {
  const s = size / 100;
  g.lineStyle(Math.max(2, 12 * s), hexToInt(UI_COLOR.text), 1);
  g.lineBetween(cx - 30 * s, cy - 30 * s, cx + 30 * s, cy + 30 * s);
  g.lineBetween(cx + 30 * s, cy - 30 * s, cx - 30 * s, cy + 30 * s);
}

export function iconLock(g: G, cx: number, cy: number, size: number, color: string = UI_COLOR.text): void {
  const s = size / 100;
  g.lineStyle(Math.max(2, 9 * s), hexToInt(color), 1);
  g.beginPath().arc(cx, cy - 14 * s, 20 * s, Math.PI, 0).strokePath();
  g.fillStyle(hexToInt(color), 1).fillRoundedRect(cx - 28 * s, cy - 14 * s, 56 * s, 46 * s, 10 * s);
  g.fillStyle(hexToInt(UI_COLOR.shade), 1).fillCircle(cx, cy + 8 * s, 6 * s);
}

/** Звезда редкости (star-rare): пятилучевая. */
export function iconStarRare(g: G, cx: number, cy: number, size: number, color: string): void {
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = (i % 2 === 0 ? 0.5 : 0.22) * size;
    points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  g.fillStyle(hexToInt(color), 1).fillPoints(points, true);
}

/** Значок rewarded: треугольник-плей `#FFD36B` в скруглённом квадрате (STYLE «UI»). */
export function iconRewardedBadge(g: G, cx: number, cy: number, size: number): void {
  const half = size / 2;
  g.lineStyle(Math.max(2, size * 0.09), hexToInt(UI_COLOR.dust), 1).strokeRoundedRect(cx - half, cy - half, size, size, size * 0.28);
  g.fillStyle(hexToInt(UI_COLOR.dust), 1).fillTriangle(cx - size * 0.14, cy - size * 0.24, cx - size * 0.14, cy + size * 0.24, cx + size * 0.26, cy);
}

export function iconMusicNote(g: G, cx: number, cy: number, size: number, color: string): void {
  const s = size / 100;
  g.lineStyle(Math.max(2, 8 * s), hexToInt(color), 1);
  g.lineBetween(cx + 12 * s, cy - 34 * s, cx + 12 * s, cy + 20 * s);
  g.lineBetween(cx + 12 * s, cy - 34 * s, cx + 34 * s, cy - 24 * s);
  g.fillStyle(hexToInt(color), 1).fillCircle(cx - 2 * s, cy + 24 * s, 14 * s);
}

/** Иконка типа тела для чипов и карточек (плейсхолдер type-*). */
export function iconKind(g: G, kind: string, cx: number, cy: number, size: number, color: string = UI_COLOR.text): void {
  const s = size / 100;
  const c = hexToInt(color);
  g.fillStyle(c, 1).lineStyle(Math.max(2, 8 * s), c, 1);
  switch (kind) {
    case 'comet':
      g.fillCircle(cx + 12 * s, cy + 12 * s, 18 * s);
      g.lineBetween(cx - 4 * s, cy - 4 * s, cx - 38 * s, cy - 38 * s);
      g.lineBetween(cx + 8 * s, cy - 14 * s, cx - 20 * s, cy - 40 * s);
      break;
    case 'star': {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = (i % 2 === 0 ? 40 : 15) * s;
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
      g.fillPoints(pts, true);
      break;
    }
    case 'planet':
      g.fillCircle(cx, cy, 24 * s);
      g.lineStyle(Math.max(2, 7 * s), c, 1).strokeEllipse(cx, cy, 90 * s, 28 * s);
      break;
    case 'asteroid':
      g.fillPoints(
        [
          { x: cx - 30 * s, y: cy - 8 * s },
          { x: cx - 10 * s, y: cy - 32 * s },
          { x: cx + 22 * s, y: cy - 26 * s },
          { x: cx + 34 * s, y: cy + 6 * s },
          { x: cx + 12 * s, y: cy + 32 * s },
          { x: cx - 22 * s, y: cy + 26 * s },
        ],
        true,
      );
      break;
    case 'meteor':
      g.fillCircle(cx + 14 * s, cy + 14 * s, 20 * s);
      g.lineBetween(cx - 2 * s, cy - 2 * s, cx - 38 * s, cy - 38 * s);
      break;
    case 'junk':
      g.fillRoundedRect(cx - 14 * s, cy - 14 * s, 28 * s, 28 * s, 6 * s);
      g.fillRect(cx - 42 * s, cy - 6 * s, 24 * s, 12 * s);
      g.fillRect(cx + 18 * s, cy - 6 * s, 24 * s, 12 * s);
      break;
    case 'anomaly':
      g.beginPath().arc(cx, cy, 36 * s, 0, Math.PI * 1.6).strokePath();
      g.beginPath().arc(cx, cy, 20 * s, Math.PI, Math.PI * 2.6).strokePath();
      g.fillCircle(cx, cy, 6 * s);
      break;
    case 'ship':
      g.fillEllipse(cx, cy + 6 * s, 84 * s, 30 * s);
      g.fillEllipse(cx, cy - 8 * s, 40 * s, 30 * s);
      break;
    default:
      g.fillCircle(cx, cy, 30 * s);
  }
}
