// Рисунки экранов «Атлас» и «Темы» (плейсхолдеры до Ф7): рамки карточек с тирами, таблетки, кнопки.
// Формы и цвета — docs/STYLE.md, «Атлас» (тиры ★ и ★★ видны и на закрытой карточке).
import type Phaser from 'phaser';
import type { Tier } from '../../data/types';
import { ATLAS_LAYOUT } from '../layout';
import { hexToInt } from '../model/color';
import { CARD_STROKE_PX, SCREEN_COLOR, UI_COLOR, UI_SURFACE } from '../style';
import { iconStarRare } from './hud-widgets';

type G = Phaser.GameObjects.Graphics;

const WHITE = 0xffffff;

/** Прерывистая обводка скруглённого прямоугольника (закрытая ★): штрихи по прямым сторонам, углы сплошные. */
function dashedRoundRect(g: G, x: number, y: number, w: number, h: number, r: number, color: number, width: number): void {
  const dash = 10;
  const gap = 7;
  g.lineStyle(width, color, 1);
  const edge = (x1: number, y1: number, x2: number, y2: number): void => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    for (let d = 0; d < len; d += dash + gap) {
      const e = Math.min(d + dash, len);
      g.lineBetween(x1 + ux * d, y1 + uy * d, x1 + ux * e, y1 + uy * e);
    }
  };
  edge(x + r, y, x + w - r, y);
  edge(x + w, y + r, x + w, y + h - r);
  edge(x + w - r, y + h, x + r, y + h);
  edge(x, y + h - r, x, y + r);
  for (const [cx, cy, a] of [
    [x + r, y + r, Math.PI],
    [x + w - r, y + r, Math.PI * 1.5],
    [x + w - r, y + h - r, 0],
    [x + r, y + h - r, Math.PI / 2],
  ] as const) {
    g.beginPath().arc(cx, cy, r, a, a + Math.PI / 2).strokePath();
  }
}

/** Рамка карточки: поверхность, обводка по тиру, метка ★ / ★★ справа сверху. */
export function drawCardFrame(g: G, tier: Tier, opened: boolean): void {
  const { cellWidth: w, cellHeight: h } = ATLAS_LAYOUT.grid;
  const { radius, tierMark, tierGap } = ATLAS_LAYOUT.card;
  const fill = opened ? UI_COLOR.surface : SCREEN_COLOR.cardClosed;
  g.fillStyle(hexToInt(fill), opened ? UI_SURFACE.alpha : 1).fillRoundedRect(0, 0, w, h, radius);
  const sw = CARD_STROKE_PX;
  if (tier === 'common') {
    g.lineStyle(sw, WHITE, UI_SURFACE.strokeAlpha).strokeRoundedRect(sw / 2, sw / 2, w - sw, h - sw, radius);
    return;
  }
  const rare = hexToInt(UI_COLOR.rare);
  if (tier === 'rare') {
    if (opened) g.lineStyle(sw, rare, 1).strokeRoundedRect(sw / 2, sw / 2, w - sw, h - sw, radius);
    else dashedRoundRect(g, sw / 2, sw / 2, w - sw, h - sw, radius, rare, sw);
    iconStarRare(g, w - tierMark.right - tierMark.size / 2, tierMark.top + tierMark.size / 2, tierMark.size, UI_COLOR.rare);
    return;
  }
  // ★★: внешняя обводка золотом, зазор, внутренняя розовая
  const gold = hexToInt(UI_COLOR.dust);
  g.lineStyle(sw, gold, 1).strokeRoundedRect(sw / 2, sw / 2, w - sw, h - sw, radius);
  const inset = sw + tierGap;
  g.lineStyle(sw, rare, 1).strokeRoundedRect(inset + sw / 2, inset + sw / 2, w - 2 * inset - sw, h - 2 * inset - sw, Math.max(4, radius - inset));
  const size = tierMark.size - 4;
  iconStarRare(g, w - tierMark.right - size * 1.4 - 2, tierMark.top + 4 + size / 2, size, UI_COLOR.dust);
  iconStarRare(g, w - tierMark.right - size / 2 - 2, tierMark.top + 4 + size / 2, size, UI_COLOR.dust);
}

export function drawPill(g: G, width: number, height: number, fill: string, alpha = 1): void {
  g.fillStyle(hexToInt(fill), alpha).fillRoundedRect(0, 0, width, height, height / 2);
}

/** Кнопка-таблетка: акцентная заливка (или поверхность) с обводкой UI. */
export function drawButton(g: G, width: number, height: number, accent: boolean): void {
  g.fillStyle(hexToInt(accent ? UI_COLOR.accent : UI_COLOR.surface2), 1).fillRoundedRect(0, 0, width, height, height / 2);
  g.lineStyle(UI_SURFACE.strokePx, WHITE, UI_SURFACE.strokeAlpha).strokeRoundedRect(0, 0, width, height, height / 2);
}

/** Строка (сектор, трек): поверхность `#0E1230` / `#161B3F`, радиус 24, опциональная обводка 4 px акцентом. */
export function drawRow(g: G, width: number, height: number, radius: number, fill: string, outlined: boolean): void {
  g.fillStyle(hexToInt(fill), 1).fillRoundedRect(0, 0, width, height, radius);
  if (outlined) g.lineStyle(4, hexToInt(UI_COLOR.accent), 1).strokeRoundedRect(2, 2, width - 4, height - 4, radius - 2);
  else g.lineStyle(UI_SURFACE.strokePx, WHITE, UI_SURFACE.strokeAlpha).strokeRoundedRect(1.5, 1.5, width - 3, height - 3, radius);
}
