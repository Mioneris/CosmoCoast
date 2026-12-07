// Общий скролл-контейнер экранов (STYLE, «Атлас → Прокрутка»): клип по прямоугольнику, перетаскивание
// с инерцией, колесо мыши, порог «тап или перетаскивание» 12 px, индикатор 4 px. Вся математика — в
// model/scroll-model.ts; здесь только Phaser.
// Клип — вторая камера с вьюпортом на прямоугольник (scissor): быстрее и надёжнее маски при дробном зуме.
// Содержимое лежит в мировых координатах «контента» (y от 0 до высоты контента) и рисуется только этой камерой;
// интерактивных объектов внутри нет: тап приходит как точка в координатах контента (onTap), попадание по
// кнопкам проверяет экран по своему списку областей.
import Phaser from 'phaser';
import type { Box } from '../layout';
import { DEPTH } from '../layout';
import { SCROLL, ScrollModel } from '../model/scroll-model';
import { UI_COLOR } from '../style';
import { hexToInt } from '../model/color';
import type { ViewRect } from './viewport';

export interface ScrollAreaDeps {
  /** Прямоугольник области в координатах зоны (портрет 540×960, ландшафт — HUD-зона). Содержимое лежит в тех же координатах x. */
  readonly rect: Box;
  readonly nowMs: () => number;
  /** Тап по области (не перетаскивание): точка в координатах контента. */
  readonly onTap: (x: number, y: number) => void;
  /** Нажатие в области началось: экран может отменить кнопки вне области. */
  readonly onScroll?: (offset: number) => void;
}

/** Доля оставшегося пути, проходимая за кадр 60 fps при плавной подъезде (glideTo). */
const GLIDE_PER_FRAME = 0.18;
const GLIDE_STOP_PX = 0.5;

export class ScrollArea {
  readonly model: ScrollModel;
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private readonly hitZone: Phaser.GameObjects.Zone;
  private readonly indicator: Phaser.GameObjects.Rectangle;
  private view: ViewRect;
  private shown = false;
  private pointerDown = false;
  private lastOffset = Number.NaN;
  private enabled = true;
  /** Мышь над полосой захвата (только мышь: на касании наведения нет). */
  private hover = false;
  /** Цель плавного подъезда (glideTo); null — не едем. */
  private glide: number | null = null;
  private rect: Box;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: ScrollAreaDeps,
    contentHeight: number,
    view: ViewRect,
  ) {
    this.view = view;
    const { rect } = deps;
    this.rect = rect;
    this.model = new ScrollModel(rect.height, contentHeight, { top: rect.y, gripLeft: rect.x + rect.width - SCROLL.gripWidthPx });
    this.camera = scene.cameras.add(0, 0, 1, 1).setName(`scroll:${scene.sys.settings.key}`);
    this.camera.transparent = true;
    // Зоны ввода (кнопки, чипы) живут в координатах основной камеры. Камера области пересчитывает точку указателя
    // в координаты содержимого и иначе «нашла» бы под пальцем чужую зону, перехватив нажатие у прокрутки.
    const ignoreZone = (o: Phaser.GameObjects.GameObject): void => {
      if (o instanceof Phaser.GameObjects.Zone) this.camera.ignore(o);
    };
    scene.children.list.forEach(ignoreZone);
    const onAdded = (o: Phaser.GameObjects.GameObject): void => ignoreZone(o);
    scene.sys.events.on(Phaser.GameObjects.Events.ADDED_TO_SCENE, onAdded);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.sys.events.off(Phaser.GameObjects.Events.ADDED_TO_SCENE, onAdded));
    this.hitZone = scene.add.zone(rect.x, rect.y, rect.width, rect.height).setOrigin(0, 0).setDepth(DEPTH.screenInput).setInteractive();
    this.indicator = scene.add
      .rectangle(0, 0, SCROLL.indicatorWidthPx, 1, hexToInt(UI_COLOR.white), SCROLL.indicatorAlpha)
      .setOrigin(0.5, 0)
      .setVisible(false);
    this.hitZone.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.onDown(p));
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => this.onMove(p));
    scene.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.onUp(p));
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, () => this.cancel());
    scene.input.on(Phaser.Input.Events.GAME_OUT, () => {
      this.hover = false;
      this.cancel();
    });
    scene.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.onWheel(p, dy));
    this.fit(view);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.cameras.remove(this.camera));
  }

  /** Камера области: сцена добавляет в неё содержимое (всё остальное камера игнорирует). */
  get contentCamera(): Phaser.Cameras.Scene2D.Camera {
    return this.camera;
  }

  /** Объекты индикатора: их тоже рисует основная камера. */
  get indicatorObject(): Phaser.GameObjects.Rectangle {
    return this.indicator;
  }

  get zone(): Phaser.GameObjects.Zone {
    return this.hitZone;
  }

  get offset(): number {
    return this.snapped(this.model.position);
  }

  /** Область скрыта (другая вкладка): ввод и камера выключены. */
  setActive(active: boolean): void {
    this.enabled = active;
    this.camera.setVisible(active);
    if (this.hitZone.input) this.hitZone.input.enabled = active;
    this.indicator.setVisible(active && this.shown);
    this.model.cancel();
    this.pointerDown = false;
    this.hover = false;
  }

  setContentHeight(height: number, reset: boolean): void {
    this.model.setContent(height, reset);
    this.lastOffset = Number.NaN;
    this.syncIndicator();
  }

  /** Новый размер/масштаб холста: вьюпорт камеры в пикселях холста, центрирование по контенту. */
  fit(view: ViewRect): void {
    this.view = view;
    const { rect } = this;
    const s = view.scale;
    const left = Math.round((rect.x - view.x) * s);
    const top = Math.round((rect.y - view.y) * s);
    const width = Math.round(rect.width * s);
    const height = Math.round(rect.height * s);
    this.camera.setViewport(left, top, width, height);
    this.camera.setZoom(s);
    this.lastOffset = Number.NaN;
    this.applyScroll();
  }

  /** Область переехала или изменила размер (смена раскладки): клип, зона ввода и полоса захвата; позиция остаётся в границах. */
  setRect(rect: Box, view: ViewRect): void {
    this.rect = rect;
    this.hitZone.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    if (this.hitZone.input) (this.hitZone.input.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, rect.width, rect.height);
    this.model.setGeometry({ top: rect.y, gripLeft: rect.x + rect.width - SCROLL.gripWidthPx });
    this.model.setViewport(rect.height);
    this.glide = null;
    this.fit(view);
  }

  /** Плавно подъехать к позиции (карта: регион встаёт над плашкой). Касание пальцем отменяет подъезд. */
  glideTo(offset: number): void {
    this.glide = Math.max(0, Math.min(this.model.maxOffset, offset));
  }

  /** Встать на позицию сразу. */
  scrollTo(offset: number): void {
    this.glide = null;
    this.model.scrollTo(offset);
    this.lastOffset = Number.NaN;
    this.applyScroll();
  }

  /** Кадр: инерция и положение камеры. Возвращает true, если позиция изменилась. */
  update(dtMs: number): boolean {
    this.stepGlide(dtMs);
    this.model.tick(dtMs);
    return this.applyScroll();
  }

  private stepGlide(dtMs: number): void {
    if (this.glide === null) return;
    const pos = this.model.position;
    const left = this.glide - pos;
    if (Math.abs(left) <= GLIDE_STOP_PX) {
      this.model.scrollTo(this.glide);
      this.glide = null;
      return;
    }
    const k = 1 - Math.pow(1 - GLIDE_PER_FRAME, dtMs / SCROLL.frameMs);
    this.model.scrollTo(pos + left * k);
  }

  private snapped(offset: number): number {
    const s = this.view.scale;
    return Math.round(offset * s) / s;
  }

  private applyScroll(): boolean {
    const off = this.snapped(this.model.position);
    this.syncIndicator();
    if (off === this.lastOffset) return false;
    this.lastOffset = off;
    // камера центрируется на середине видимого куска контента
    this.camera.centerOn(this.rect.x + this.rect.width / 2, off + this.rect.height / 2);
    this.deps.onScroll?.(off);
    return true;
  }

  private syncIndicator(): void {
    const ind = this.model.indicator();
    this.shown = ind !== null;
    this.indicator.setVisible(this.enabled && ind !== null);
    if (!ind) return;
    const { rect } = this;
    const wide = this.hover || this.model.isGripping;
    const width = wide ? SCROLL.indicatorHoverWidthPx : SCROLL.indicatorWidthPx;
    // центр полоски остаётся на месте: 4 px → 8 px растёт в обе стороны
    const x = rect.x + rect.width - SCROLL.indicatorWidthPx / 2 - SCROLL.indicatorWidthPx;
    this.indicator
      .setPosition(x, rect.y + ind.top)
      .setSize(width, ind.length)
      .setFillStyle(hexToInt(UI_COLOR.white), wide ? SCROLL.indicatorHoverAlpha : SCROLL.indicatorAlpha);
  }

  // ---------- ввод ----------

  private world(p: Phaser.Input.Pointer): Phaser.Math.Vector2 {
    return this.scene.cameras.main.getWorldPoint(p.x, p.y);
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (!this.enabled) return;
    this.pointerDown = true;
    this.glide = null;
    const w = this.world(p);
    this.model.press(w.y, this.deps.nowMs(), w.x);
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const w = this.world(p);
    this.hover = this.enabled && !p.wasTouch && this.model.inGrip(w.x, w.y);
    if (!this.pointerDown) return;
    this.model.move(w.y, this.deps.nowMs());
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    const outcome = this.model.release(this.deps.nowMs());
    if (outcome !== 'tap') return;
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    const { rect } = this;
    if (world.x < rect.x || world.x > rect.x + rect.width || world.y < rect.y || world.y > rect.y + rect.height) return;
    this.deps.onTap(world.x, world.y - rect.y + this.snapped(this.model.position));
  }

  private onWheel(p: Phaser.Input.Pointer, deltaY: number): void {
    if (!this.enabled) return;
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    const { rect } = this;
    // колесо над рейкой слева (ландшафт) область не листает; за боковыми полями окна — листает, как в портрете
    if ((rect.x > 0 && world.x < rect.x) || world.y < rect.y || world.y > rect.y + rect.height) return;
    this.glide = null;
    this.model.wheel(deltaY);
  }

  private cancel(): void {
    this.pointerDown = false;
    this.model.cancel();
  }
}
