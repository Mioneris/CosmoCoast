// Виньетка (STYLE «Список ассетов»: градиент темы и виньетка генерируются кодом, не SVG): белая радиальная
// маска 255×255, цвет и α задаёт tint/alpha. Создаётся один раз.
import type Phaser from 'phaser';
import { TEX } from '../model/texture-plan';

export function ensureVignette(textures: Phaser.Textures.TextureManager): void {
  if (textures.exists(TEX.vignette)) return;
  const texture = textures.createCanvas(TEX.vignette, 255, 255);
  if (!texture) throw new Error(`Не удалось создать текстуру ${TEX.vignette}`);
  const ctx = texture.getContext();
  const g = ctx.createRadialGradient(127.5, 127.5, 255 * 0.3, 127.5, 127.5, 255 * 0.72);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 255, 255);
  texture.refresh();
}
