// «Запечённая» фигура HUD: команды Graphics один раз рисуются в canvas-текстуру в пикселях холста
// и показываются картинкой. В WebGL Graphics раскладывает фигуры заново каждый кадр (замер Ф4: HUD на
// Graphics стоил ≈3 мс CPU на кадр), а картинка — один квад. Перерисовка — только при изменении (redraw)
// и на resize (bake). Угол привязан к целому пикселю холста, поэтому края резкие.
// Canvas-путь (generateTexture), а не DynamicTexture: в Phaser 3.90 Graphics в DynamicTexture теряет
// масштаб и не рисует скруглённые фигуры (проверено в Ф4).
import type Phaser from 'phaser';
import type { Box } from '../layout';
import { snapToPixel, type ViewRect } from './viewport';

export type DrawFn = (g: Phaser.GameObjects.Graphics) => void;

/** Запас вокруг коробки (логические px): обводка 3 px и сглаживание не обрезаются. */
const PAD = 4;

let serial = 0;

export class Baked {
  readonly image: Phaser.GameObjects.Image;
  private readonly key: string;
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly g: Phaser.GameObjects.Graphics;
  private view: ViewRect;

  constructor(
    private readonly scene: Phaser.Scene,
    private box: Box,
    private draw: DrawFn,
    view: ViewRect,
  ) {
    serial += 1;
    this.key = `baked:${scene.sys.settings.key}:${serial}`;
    const texture = scene.textures.createCanvas(this.key, 1, 1);
    if (!texture) throw new Error(`Не удалось создать текстуру ${this.key}`);
    this.texture = texture;
    this.g = scene.make.graphics({}, false);
    this.image = scene.add.image(0, 0, this.key).setOrigin(0, 0);
    this.view = view;
    this.bake(view);
    this.onShutdown = () => this.destroy();
    scene.events.once('shutdown', this.onShutdown);
  }

  private readonly onShutdown: () => void;
  private destroyed = false;

  /** Новая коробка (смена раскладки, Ф26): текстура перерисовывается под неё. */
  setBox(box: Box): void {
    this.box = box;
    this.bake(this.view);
  }

  /** Новый масштаб холста: перерисовать в его пикселях. */
  bake(view: ViewRect): void {
    this.view = view;
    const s = view.scale;
    const left = snapToPixel(this.box.x - PAD, view.x, s);
    const top = snapToPixel(this.box.y - PAD, view.y, s);
    const w = Math.max(1, Math.ceil((this.box.width + PAD * 2) * s) + 1);
    const h = Math.max(1, Math.ceil((this.box.height + PAD * 2) * s) + 1);
    this.texture.setSize(w, h);
    this.texture.clear();
    this.g.clear();
    this.g.scaleCanvas(s, s);
    this.g.translateCanvas(-left, -top);
    this.draw(this.g);
    this.g.generateTexture(this.key, w, h);
    this.texture.refresh();
    this.image.setTexture(this.key).setPosition(left, top).setScale(1 / s);
  }

  /** Новый рисунок (состояние изменилось). */
  redraw(draw?: DrawFn): void {
    if (draw) this.draw = draw;
    this.bake(this.view);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.events.off('shutdown', this.onShutdown);
    this.image.destroy();
    this.g.destroy();
    if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
  }
}
