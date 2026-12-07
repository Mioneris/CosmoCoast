// Рисунки плиток тем: градиент темы в скруглённой плитке, 9 точек-частиц и нижняя полоса `#0B1026` α .6
// (STYLE, «Меню тем»). Canvas-текстура фиксированного разрешения (×2), создаётся один раз на тему.
import type Phaser from 'phaser';
import type { Theme } from '../../data/types';
import { UI_COLOR } from '../style';

const SUPERSAMPLE = 2;
/** Положения 9 точек-частиц в долях плитки (детерминированно, без случайности). */
const DOTS: readonly (readonly [number, number, number])[] = [
  [0.14, 0.12, 3],
  [0.78, 0.1, 4],
  [0.44, 0.2, 2.5],
  [0.9, 0.34, 3],
  [0.08, 0.42, 2.5],
  [0.64, 0.46, 3.5],
  [0.26, 0.6, 3],
  [0.84, 0.58, 2.5],
  [0.5, 0.05, 2],
];

/** Размеры плитки: портретная 240×300 и ландшафтная 240×208 — разные текстуры (по пять на раскладку, создаются лениво). */
export interface TileSize {
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly footerHeight: number;
}

export function themeTileKey(themeId: string, size: TileSize): string {
  return `theme-tile:${themeId}:${size.width}x${size.height}`;
}

export function ensureThemeTile(textures: Phaser.Textures.TextureManager, theme: Theme, size: TileSize): string {
  const key = themeTileKey(theme.id, size);
  if (textures.exists(key)) return key;
  const { width, height, radius, footerHeight } = size;
  const texture = textures.createCanvas(key, width * SUPERSAMPLE, height * SUPERSAMPLE);
  if (!texture) throw new Error(`Не удалось создать текстуру ${key}`);
  const ctx = texture.getContext();
  ctx.scale(SUPERSAMPLE, SUPERSAMPLE);
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, radius);
  ctx.save();
  ctx.clip();
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, theme.top);
  gradient.addColorStop(1, theme.bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = theme.particles;
  for (const [fx, fy, r] of DOTS) {
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(fx * width, fy * (height - footerHeight), r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = UI_COLOR.shade;
  ctx.fillRect(0, height - footerHeight, width, footerHeight);
  ctx.restore();
  texture.refresh();
  return key;
}
