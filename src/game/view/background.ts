// Фон темы: вертикальный градиент top → bottom (themes.json) на всю видимую область окна.
// Градиент — маленькая canvas-текстура, растянутая на окно: одинаково в WebGL и Canvas, дёшево на resize.
import type Phaser from 'phaser';
import type { Theme } from '../../data/types';
import { DEPTH } from '../layout';
import type { ViewRect } from './viewport';

// Размер намеренно не степень двойки: такие текстуры Phaser (WebGL) заворачивает CLAMP_TO_EDGE,
// а степени двойки — REPEAT, и билинейный фильтр подмешивает низ градиента в верхнюю строку окна.
const GRADIENT_TEXTURE_SIZE = { width: 3, height: 255 } as const;
/** Запас за край видимой области (логические px): размер холста при EXPAND дробный, край не должен просвечивать. */
const EDGE_BLEED_PX = 2;

export class ThemeBackground {
  private readonly image: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, theme: Theme) {
    const key = `bg-gradient:${theme.id}`;
    if (!scene.textures.exists(key)) createGradientTexture(scene.textures, key, theme);
    this.image = scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(DEPTH.background);
  }

  fit(view: ViewRect): void {
    this.image
      .setPosition(view.x - EDGE_BLEED_PX, view.y - EDGE_BLEED_PX)
      .setDisplaySize(view.width + 2 * EDGE_BLEED_PX, view.height + 2 * EDGE_BLEED_PX);
  }
}

function createGradientTexture(textures: Phaser.Textures.TextureManager, key: string, theme: Theme): void {
  const { width, height } = GRADIENT_TEXTURE_SIZE;
  const texture = textures.createCanvas(key, width, height);
  if (!texture) throw new Error(`Не удалось создать текстуру ${key}`);
  const ctx = texture.getContext();
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, theme.top);
  gradient.addColorStop(1, theme.bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  texture.refresh();
}
