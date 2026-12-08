// Содержимое скролл-области экрана: слой, который не рисует основная камера (его рисует камера области),
// тексты в координатах контента и общие текстуры. Позиции — целые логические px контента: камера области
// сдвигается на кратное пикселю холста (ScrollArea), поэтому текст остаётся резким.
import type Phaser from 'phaser';
import { CrispText, type CrispTextSpec } from './crisp-text';
import { addEmblem, addIcon, type IconPaint } from './icons';
import { UiTextures, type DrawFn } from './ui-textures';
import type { ViewRect } from './viewport';

/** Вид для текстов контента: начало в (0, 0), масштаб холста — пиксельная сетка контента совпадает с экранной. */
export const contentView = (screen: ViewRect, height: number): ViewRect => ({ x: 0, y: 0, width: screen.width, height, scale: screen.scale, orientation: screen.orientation, zoneWidth: screen.zoneWidth, zoneHeight: screen.zoneHeight, hudFit: screen.hudFit });

export class ContentKit {
  readonly layer: Phaser.GameObjects.Layer;
  readonly textures: UiTextures;
  private readonly texts: CrispText[] = [];
  private view: ViewRect;

  constructor(
    private readonly scene: Phaser.Scene,
    screen: ViewRect,
    private readonly height: number,
  ) {
    this.view = contentView(screen, height);
    this.layer = scene.add.layer();
    scene.cameras.main.ignore(this.layer);
    this.textures = new UiTextures(scene, screen.scale);
  }

  text(content: string, spec: CrispTextSpec): CrispText {
    const c = new CrispText(this.scene, content, spec, this.view);
    this.layer.add(c.object);
    this.texts.push(c);
    return c;
  }

  image(name: string, width: number, height: number, draw: DrawFn, x = 0, y = 0): Phaser.GameObjects.Image {
    const img = this.textures.image(name, width, height, draw, x, y);
    this.layer.add(img);
    return img;
  }

  /** Спрайт по ключу текстуры (центр в начале координат), в слое содержимого. */
  sprite(textureKey: string): Phaser.GameObjects.Image {
    return this.add(this.scene.add.image(0, 0, textureKey).setOrigin(0.5, 0.5));
  }

  /** Иконка SVG по центру (cx, cy) в координатах контента. */
  icon(name: string, cx: number, cy: number, size: number, paint: IconPaint = {}): Phaser.GameObjects.Image {
    const img = addIcon(this.scene, name, cx, cy, size, paint);
    this.layer.add(img);
    return img;
  }

  emblem(emblem: string, cx: number, cy: number, size: number): Phaser.GameObjects.Image {
    const img = addEmblem(this.scene, emblem, cx, cy, size);
    this.layer.add(img);
    return img;
  }

  add<T extends Phaser.GameObjects.GameObject>(object: T): T {
    this.layer.add(object);
    return object;
  }

  get contentView(): ViewRect {
    return this.view;
  }

  /** Resize: новый масштаб — текстуры и тексты перерисовываются. */
  layout(screen: ViewRect): void {
    this.view = contentView(screen, this.height);
    this.textures.setScale(screen.scale);
    this.textures.refit(this.layer.list);
    for (const t of this.texts) t.layout(this.view);
  }
}
