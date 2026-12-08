// Общие «запечённые» текстуры экранов: одна canvas-текстура на вид элемента (рамка карточки, кнопка, чип),
// а не по одной на каждый экземпляр. Рисуются Graphics в пикселях холста и перерисовываются на resize.
// Нужны, чтобы все карточки атласа (73) делили 6–8 текстур (см. Baked: по одной на экземпляр, для HUD).
import Phaser from 'phaser';

export type DrawFn = (g: Phaser.GameObjects.Graphics) => void;

/** Запас вокруг рисунка (логические px): обводка и сглаживание не обрезаются. */
export const TEXTURE_PAD = 4;

interface Entry {
  readonly key: string;
  width: number;
  height: number;
  draw: DrawFn;
  readonly texture: Phaser.Textures.CanvasTexture;
}

let serial = 0;

export class UiTextures {
  private readonly entries = new Map<string, Entry>();
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly prefix: string;
  private scale: number;

  constructor(
    private readonly scene: Phaser.Scene,
    scale: number,
  ) {
    serial += 1;
    this.prefix = `ui:${scene.sys.settings.key}:${serial}:`;
    this.scale = scale;
    this.g = scene.make.graphics({}, false);
    scene.events.once('shutdown', () => this.destroy());
  }

  /** Ключ текстуры для рисунка width×height (логические px, начало — левый верхний угол); создаётся при первом запросе. */
  ensure(name: string, width: number, height: number, draw: DrawFn): string {
    const key = this.prefix + name;
    if (this.entries.has(key)) return key;
    const texture = this.scene.textures.createCanvas(key, 1, 1);
    if (!texture) throw new Error(`Не удалось создать текстуру ${key}`);
    const entry: Entry = { key, width, height, draw, texture };
    this.entries.set(key, entry);
    this.bake(entry);
    return key;
  }

  /**
   * Рисунок name стал другого размера (смена раскладки: строка трека шире или уже): та же текстура перепекается,
   * новых не создаётся. Картинки, которые её показывают, получают новый displaySize от вызывающего.
   */
  resize(name: string, width: number, height: number, draw: DrawFn): void {
    const entry = this.entries.get(this.prefix + name);
    if (!entry || (entry.width === width && entry.height === height)) return;
    entry.width = width;
    entry.height = height;
    entry.draw = draw;
    this.bake(entry);
  }

  /** Картинка с этой текстурой в точке (x, y) — левый верхний угол рисунка. */
  image(name: string, width: number, height: number, draw: DrawFn, x = 0, y = 0): Phaser.GameObjects.Image {
    const key = this.ensure(name, width, height, draw);
    return this.scene.add
      .image(x - TEXTURE_PAD, y - TEXTURE_PAD, key)
      .setOrigin(0, 0)
      .setDisplaySize(width + TEXTURE_PAD * 2, height + TEXTURE_PAD * 2);
  }

  /** Новый масштаб холста: все текстуры перерисовываются в его пикселях. */
  setScale(scale: number): void {
    if (scale === this.scale) return;
    this.scale = scale;
    for (const entry of this.entries.values()) this.bake(entry);
  }

  /**
   * Показывающие картинки после перепекания: setSize у CanvasTexture меняет размер кадра, а масштаб картинки остаётся
   * прежним, поэтому рамка вырастала бы в отношении нового размера текстуры к старому (баг после смены масштаба холста,
   * например вход и выход из полного экрана). Кадр перечитывается, отображаемый размер возвращается к логическому.
   */
  refit(objects: Iterable<Phaser.GameObjects.GameObject>): void {
    for (const object of objects) {
      if (!(object instanceof Phaser.GameObjects.Image)) continue;
      const entry = this.entries.get(object.texture.key);
      if (!entry) continue;
      object.setTexture(entry.key).setDisplaySize(entry.width + TEXTURE_PAD * 2, entry.height + TEXTURE_PAD * 2);
    }
  }

  private bake(entry: Entry): void {
    const s = this.scale;
    const w = Math.max(1, Math.ceil((entry.width + TEXTURE_PAD * 2) * s));
    const h = Math.max(1, Math.ceil((entry.height + TEXTURE_PAD * 2) * s));
    entry.texture.setSize(w, h);
    entry.texture.clear();
    this.g.clear();
    this.g.scaleCanvas(s, s);
    this.g.translateCanvas(TEXTURE_PAD, TEXTURE_PAD);
    entry.draw(this.g);
    this.g.generateTexture(entry.key, w, h);
    entry.texture.refresh();
  }

  private destroy(): void {
    this.g.destroy();
    for (const key of this.entries.keys()) if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    this.entries.clear();
  }
}
