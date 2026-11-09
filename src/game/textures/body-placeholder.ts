// Плейсхолдер тела до Ф7 (SVG): бокс 100×100 → текстура 256×256, ключ `ph:<id>:<палитра>`, создаётся лениво
// при первом спавне. Диск palettes[i].base с ободком light, свечение двумя кругами, серп у не-звёзд,
// хвост у комет и метеоров (смотрит вверх-влево, голова в hx,hy), кольцо у кольцевых планет.
// Радиус диска — STYLE «Радиус диска»: 20–30 ед. по hit_r, исключения из style.ts, головы комет 13–19.
import type Phaser from 'phaser';
import type { Config, Species } from '../../data/types';
import { BODY_LOOK, UI_COLOR } from '../style';

const TEXTURE_PX = 256;
const BOX = 100;

export function bodyTextureKey(speciesId: string, paletteIndex: number): string {
  return `ph:${speciesId}:${paletteIndex}`;
}

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

export function discRadius(species: Species): number {
  const fixed = BODY_LOOK.discRadiusById[species.id];
  if (fixed !== undefined) return fixed;
  if (species.hx !== null) return clamp(species.hit_r, BODY_LOOK.cometHead.min, BODY_LOOK.cometHead.max);
  return clamp(species.hit_r, BODY_LOOK.discRadius.min, BODY_LOOK.discRadius.max);
}

/** Детерминированный «шум» по id: форма астероида одинакова от спавна к спавну. */
function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function ensureBodyTexture(
  textures: Phaser.Textures.TextureManager,
  species: Species,
  paletteIndex: number,
  satellites: Config['flight']['satellites'],
): string {
  const key = bodyTextureKey(species.id, paletteIndex);
  if (textures.exists(key)) return key;
  const texture = textures.createCanvas(key, TEXTURE_PX, TEXTURE_PX);
  if (!texture) throw new Error(`Не удалось создать текстуру ${key}`);
  const ctx = texture.getContext();
  ctx.scale(TEXTURE_PX / BOX, TEXTURE_PX / BOX);
  drawBody(ctx, species, paletteIndex, satellites.ringIds.includes(species.id));
  texture.refresh();
  return key;
}

function drawBody(ctx: CanvasRenderingContext2D, species: Species, paletteIndex: number, ringed: boolean): void {
  const palette = species.palettes[paletteIndex] ?? species.palettes[0];
  if (!palette) return;
  const cx = species.hx ?? BOX / 2;
  const cy = species.hy ?? BOX / 2;
  const r = discRadius(species);
  const isStar = species.kind === 'star';

  // свечение: r×1.6 α .12 и r×1.3 α .20 цвета тела
  circle(ctx, cx, cy, r * BODY_LOOK.glowOuter.radius, palette.glow, BODY_LOOK.glowOuter.alpha);
  circle(ctx, cx, cy, r * BODY_LOOK.glowInner.radius, palette.glow, BODY_LOOK.glowInner.alpha);

  if (species.hx !== null) drawTail(ctx, cx, cy, r, palette.base, palette.light);
  if (ringed) ringEllipse(ctx, cx, cy, r, palette.light, true);

  shapePath(ctx, species, cx, cy, r);
  ctx.fillStyle = palette.base;
  ctx.fill();
  if (isStar) circle(ctx, cx, cy, r * 0.55, palette.light, 1);
  if (species.kind === 'anomaly') ring(ctx, cx, cy, r * 0.55, palette.dark, 3);

  if (!isStar) {
    // тень-серп: свет сверху-слева
    ctx.save();
    shapePath(ctx, species, cx, cy, r);
    ctx.clip();
    ctx.fillStyle = hexAlpha(UI_COLOR.shade, BODY_LOOK.shadeAlpha);
    ctx.beginPath();
    ctx.rect(cx - r * 2, cy - r * 2, r * 4, r * 4);
    ctx.arc(cx - r * 0.3, cy - r * 0.3, r, 0, Math.PI * 2);
    ctx.fill('evenodd');
    ctx.restore();
  }

  // ободок light
  shapePath(ctx, species, cx, cy, r);
  ctx.strokeStyle = palette.light;
  ctx.lineWidth = BODY_LOOK.rimWidth;
  ctx.stroke();

  if (ringed) ringEllipse(ctx, cx, cy, r, palette.light, false);
  // пятно-блик
  circle(ctx, cx - r * 0.4, cy - r * 0.4, Math.max(1.5, r * 0.18), '#FFFFFF', BODY_LOOK.spotAlpha);
}

function shapePath(ctx: CanvasRenderingContext2D, species: Species, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  switch (species.kind) {
    case 'asteroid': {
      const h = hash(species.id);
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = 0.78 + (((h >> (i * 3)) & 7) / 7) * 0.22;
        const x = cx + Math.cos(a) * r * k;
        const y = cy + Math.sin(a) * r * k;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      return;
    }
    case 'junk':
      ctx.roundRect(cx - r * 0.85, cy - r * 0.6, r * 1.7, r * 1.2, r * 0.25);
      return;
    case 'ship':
      ctx.ellipse(cx, cy, r, r * 0.55, 0, 0, Math.PI * 2);
      return;
    default:
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
}

function drawTail(ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number, base: string, light: string): void {
  // хвост к углу (0,0): вверх-влево, 225° в текстуре
  const len = Math.hypot(hx, hy) * 0.95;
  const ux = -Math.SQRT1_2;
  const uy = -Math.SQRT1_2;
  const tx = hx + ux * len;
  const ty = hy + uy * len;
  const px = -uy;
  const py = ux;
  for (const [width, color, alpha] of [[1, light, 0.45], [0.6, base, 0.75]] as const) {
    ctx.beginPath();
    ctx.moveTo(hx + px * r * width, hy + py * r * width);
    ctx.lineTo(tx, ty);
    ctx.lineTo(hx - px * r * width, hy - py * r * width);
    ctx.closePath();
    ctx.fillStyle = hexAlpha(color, alpha);
    ctx.fill();
  }
}

function ringEllipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, back: boolean): void {
  // кольца до 42 ед.: задняя половина под диском, передняя — поверх
  const outer = BODY_LOOK.ringOuter;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.35);
  ctx.beginPath();
  ctx.ellipse(0, 0, (outer + r) / 2, ((outer + r) / 2) * 0.32, 0, back ? Math.PI : 0, back ? Math.PI * 2 : Math.PI);
  ctx.strokeStyle = color;
  ctx.lineWidth = outer - r - 6;
  ctx.globalAlpha = 0.85;
  ctx.stroke();
  ctx.restore();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = hexAlpha(color, alpha);
  ctx.fill();
}

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, width: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function hexAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const n = Number.parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
