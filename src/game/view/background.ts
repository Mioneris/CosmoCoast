// Фон темы: вертикальный градиент top → bottom (themes.json) на всю видимую область окна.
// Градиент — маленькая canvas-текстура, растянутая на окно: одинаково в WebGL и Canvas, дёшево на resize.
import type Phaser from 'phaser';
import type { Theme } from '../../data/types';
import { DEPTH } from '../layout';
import { Fade } from '../model/fade';
import type { ViewRect } from './viewport';

// Размер намеренно не степень двойки: такие текстуры Phaser (WebGL) заворачивает CLAMP_TO_EDGE,
// а степени двойки — REPEAT, и билинейный фильтр подмешивает низ градиента в верхнюю строку окна.
const GRADIENT_TEXTURE_SIZE = { width: 3, height: 255 } as const;
/** Запас за край видимой области (логические px): размер холста при EXPAND дробный, край не должен просвечивать. */
const EDGE_BLEED_PX = 2;

export class ThemeBackground {
  private readonly image: Phaser.GameObjects.Image;
  /** Слой новой темы: проявляется поверх старого на время кроссфейда. */
  private readonly incoming: Phaser.GameObjects.Image;
  private readonly fade = new Fade();
  private pendingKey: string | null = null;
  private currentId: string;

  constructor(
    private readonly scene: Phaser.Scene,
    theme: Theme,
  ) {
    this.currentId = theme.id;
    const key = ensureGradient(scene, theme);
    this.image = scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(DEPTH.background);
    this.incoming = scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(DEPTH.background + 1).setVisible(false);
  }

  fit(view: ViewRect): void {
    for (const img of [this.image, this.incoming]) {
      img
        .setPosition(view.x - EDGE_BLEED_PX, view.y - EDGE_BLEED_PX)
        .setDisplaySize(view.width + 2 * EDGE_BLEED_PX, view.height + 2 * EDGE_BLEED_PX);
    }
  }

  /** Кроссфейд к теме за crossfadeMs (themes.json); без перезапуска сцены. */
  crossfadeTo(theme: Theme, durationMs: number): void {
    if (theme.id === this.currentId) return;
    this.finish();
    this.currentId = theme.id;
    this.pendingKey = ensureGradient(this.scene, theme);
    this.incoming.setTexture(this.pendingKey).setAlpha(0).setVisible(true);
    this.fade.start(durationMs);
    if (!this.fade.active) this.finish();
  }

  /** dt — время игры: на паузе кроссфейд стоит и доигрывается после неё. */
  update(dtMs: number): void {
    if (this.pendingKey === null) return;
    this.fade.tick(dtMs);
    this.incoming.setAlpha(this.fade.progress);
    if (!this.fade.active) this.finish();
  }

  private finish(): void {
    if (this.pendingKey === null) return;
    this.image.setTexture(this.pendingKey);
    this.incoming.setVisible(false);
    this.pendingKey = null;
  }
}

function ensureGradient(scene: Phaser.Scene, theme: Theme): string {
  const key = `bg-gradient:${theme.id}`;
  if (!scene.textures.exists(key)) createGradientTexture(scene.textures, key, theme);
  return key;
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
