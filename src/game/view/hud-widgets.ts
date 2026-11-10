// Рисованные кодом элементы HUD (STYLE «Список ассетов»: кнопки, панели, кольцо заряда, полоска — кодом).
// Иконки и эмблемы — SVG-спрайты (view/icons.ts).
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
