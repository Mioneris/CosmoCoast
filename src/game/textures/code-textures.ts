// Текстуры, нарисованные кодом до Ф7 (STYLE «Список ассетов»: FX и фон — SVG; пока плейсхолдеры).
// Canvas-текстуры, а не RenderTexture: мягким пятнам (glow, туманность, виньетка) нужен радиальный
// градиент, которого нет у Graphics. Рисуются белыми и красятся tint'ом. Создаются один раз на игру.
import type Phaser from 'phaser';

export const TEX = {
  glow: 'fx-glow',
  spark: 'fx-spark',
  streak: 'fx-streak',
  chunk: 'fx-chunk',
  dust: 'fx-dust',
  dot: 'fx-dot',
  sparkle4: 'fx-sparkle4',
  nebula: 'bg-nebula-blob',
  vignette: 'fx-vignette',
  moon: 'body-moon',
} as const;

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function canvasTexture(textures: Phaser.Textures.TextureManager, key: string, w: number, h: number, draw: Draw): void {
  if (textures.exists(key)) return;
  const texture = textures.createCanvas(key, w, h);
  if (!texture) throw new Error(`Не удалось создать текстуру ${key}`);
  draw(texture.getContext(), w, h);
  texture.refresh();
}

function radial(ctx: CanvasRenderingContext2D, w: number, h: number, stops: readonly [number, number][]): void {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.min(w, h) / 2);
  for (const [at, alpha] of stops) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function diamond(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w, h / 2);
  ctx.lineTo(w / 2, h);
  ctx.lineTo(0, h / 2);
  ctx.closePath();
  ctx.fill();
}

export function createCodeTextures(textures: Phaser.Textures.TextureManager): void {
  canvasTexture(textures, TEX.glow, 128, 128, (ctx, w, h) => radial(ctx, w, h, [[0, 1], [0.35, 0.55], [1, 0]]));
  canvasTexture(textures, TEX.spark, 32, 32, diamond);
  canvasTexture(textures, TEX.dust, 32, 32, diamond);
  canvasTexture(textures, TEX.streak, 16, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w, h - w / 2);
    ctx.arc(w / 2, h - w / 2, w / 2, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
  });
  canvasTexture(textures, TEX.chunk, 48, 48, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    const pts = [[8, 14], [26, 4], [44, 16], [40, 38], [20, 44], [4, 30]] as const;
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
  });
  canvasTexture(textures, TEX.dot, 16, 16, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(8, 8, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  canvasTexture(textures, TEX.sparkle4, 128, 128, (ctx, w, h) => {
    radial(ctx, w, h, [[0, 0.9], [0.18, 0.25], [0.4, 0]]);
    ctx.fillStyle = '#fff';
    const c = w / 2;
    for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      ctx.beginPath();
      ctx.moveTo(c - dx * c, c - dy * c);
      ctx.lineTo(c + dy * 6, c + dx * 6);
      ctx.lineTo(c + dx * c, c + dy * c);
      ctx.lineTo(c - dy * 6, c - dx * 6);
      ctx.closePath();
      ctx.fill();
    }
  });
  canvasTexture(textures, TEX.nebula, 256, 256, (ctx, w, h) => radial(ctx, w, h, [[0, 1], [0.45, 0.45], [1, 0]]));
  canvasTexture(textures, TEX.vignette, 255, 255, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.72);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  canvasTexture(textures, TEX.moon, 64, 64, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(32, 32, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(11,16,38,0.3)';
    ctx.beginPath();
    ctx.arc(32, 32, 28, 0, Math.PI * 2);
    ctx.arc(24, 24, 28, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
  });
}
