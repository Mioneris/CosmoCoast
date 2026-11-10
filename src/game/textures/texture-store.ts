// Хранилище текстур из SVG: подставляет палитру, растеризует в canvas-текстуру Phaser и кеширует по ключу
// («вид:палитра», fx:…, icon:…). Декодирование SVG асинхронное, регистрация текстур — pump(max) в кадре
// (model/raster-queue.ts). Выгрузки нет: максимум 90 пар × 256×256 ≈ 23,6 МБ (spec, допущение).
import type Phaser from 'phaser';
import { RasterQueue } from '../model/raster-queue';
import { applyPalette, svgDataUrl, textureBytes, type TextureRequest } from '../model/texture-plan';
import { svgSource } from './svg-sources';

export const PRIORITY = { visible: 0, warmup: 1, background: 2 } as const;

export interface TextureStats {
  readonly count: number;
  readonly bytes: number;
}

async function decodeSvg(request: TextureRequest): Promise<HTMLImageElement> {
  const svg = request.palette ? applyPalette(svgSource(request.group, request.name), request.palette) : svgSource(request.group, request.name);
  const image = new Image();
  image.src = svgDataUrl(svg, request.width, request.height);
  await image.decode();
  return image;
}

export class TextureStore {
  private readonly queue: RasterQueue<TextureRequest, HTMLImageElement>;
  private bytes = 0;
  private readonly sizes = new Map<string, number>();
  private registered = 0;

  /** Бюджет регистрации за кадр: spec «не больше 4 за кадр», фоновых — вдвое меньше. */
  private budget = { perFrame: 4, background: 2 };

  /** getTextures — менеджер текстур Phaser (появляется после создания игры). */
  constructor(private readonly getTextures: () => Phaser.Textures.TextureManager) {
    this.queue = new RasterQueue(decodeSvg, (key, request, image) => this.register(key, request, image));
  }

  /** Текстура собрана и лежит в менеджере Phaser. */
  ready(key: string): boolean {
    return this.queue.isReady(key) && this.getTextures().exists(key);
  }

  /** Поставить в очередь (повтор не дублирует); true — уже готова. */
  request(request: TextureRequest, priority: number): boolean {
    this.queue.enqueue(request.key, request, priority);
    return this.ready(request.key);
  }

  requestAll(requests: readonly TextureRequest[], priority: number): void {
    for (const r of requests) this.queue.enqueue(r.key, r, priority);
  }

  has(key: string): boolean {
    return this.queue.has(key);
  }

  /** Зарегистрировать до max готовых текстур (фоновых — до backgroundMax). Возвращает, сколько собрано. */
  pump(max: number, backgroundMax: number = max): number {
    return this.queue.pump(max, backgroundMax);
  }

  get pending(): number {
    return this.queue.pending;
  }

  /** Сколько всего ключей поставлено (для доли прогресса). */
  get requested(): number {
    return this.queue.size;
  }

  setBudget(perFrame: number, background: number = Math.max(1, Math.floor(perFrame / 2))): void {
    this.budget = { perFrame, background };
  }

  /** Шаг кадра: собрать готовые текстуры в пределах бюджета. */
  tick(): number {
    return this.queue.pump(this.budget.perFrame, this.budget.background);
  }

  /**
   * Выгрузить текстуры по ключам (карта галактики освобождается при закрытии атласа). Не-собранные задачи
   * отменяются. Тексты спрайтов, всё ещё показывающих их, должен убрать вызывающий до выгрузки.
   */
  release(keys: readonly string[]): void {
    const textures = this.getTextures();
    for (const key of keys) {
      if (textures.exists(key)) textures.remove(key);
      this.queue.forget(key);
      const size = this.sizes.get(key);
      if (size !== undefined) {
        this.bytes -= size;
        this.registered -= 1;
        this.sizes.delete(key);
      }
    }
  }

  /** Число и оценка памяти текстур, собранных из SVG. */
  stats(): TextureStats {
    return { count: this.registered, bytes: this.bytes };
  }

  private register(key: string, request: TextureRequest, image: HTMLImageElement | null): void {
    const textures = this.getTextures();
    if (textures.exists(key)) return;
    const texture = textures.createCanvas(key, request.width, request.height);
    if (!texture) throw new Error(`Не удалось создать текстуру ${key}`);
    if (image) {
      const ctx = texture.getContext();
      if (request.flipY) {
        ctx.translate(0, request.height);
        ctx.scale(1, -1);
      }
      ctx.drawImage(image, 0, 0, request.width, request.height);
    }
    texture.refresh();
    this.registered += 1;
    const size = textureBytes(request.width, request.height);
    this.sizes.set(key, size);
    this.bytes += size;
  }
}
