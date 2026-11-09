// Общий скролл-контейнер экранов (STYLE, «Атлас → Прокрутка»): клип по прямоугольнику, перетаскивание
// с инерцией, колесо мыши, порог «тап или перетаскивание» 12 px, индикатор 4 px. Вся математика — в
// model/scroll-model.ts; здесь только Phaser.
// Клип — вторая камера с вьюпортом на прямоугольник (scissor): быстрее и надёжнее маски при дробном зуме.
// Содержимое лежит в мировых координатах «контента» (y от 0 до высоты контента) и рисуется только этой камерой;
// интерактивных объектов внутри нет: тап приходит как точка в координатах контента (onTap), попадание по
// кнопкам проверяет экран по своему списку областей.
import Phaser from 'phaser';
import type { Box } from '../layout';
import { DEPTH, ZONE } from '../layout';
import { SCROLL, ScrollModel } from '../model/scroll-model';
import { UI_COLOR } from '../style';
import { hexToInt } from '../model/color';
import type { ViewRect } from './viewport';

export interface ScrollAreaDeps {
  /** Прямоугольник области в координатах зоны 540×960. */
  readonly rect: Box;
  readonly nowMs: () => number;
  /** Тап по области (не перетаскивание): точка в координатах контента. */
  readonly onTap: (x: number, y: number) => void;
  /** Нажатие в области началось: экран может отменить кнопки вне области. */
  readonly onScroll?: (offset: number) => void;
}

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

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: ScrollAreaDeps,
    contentHeight: number,
    view: ViewRect,
  ) {
    this.view = view;
    const { rect } = deps;
    this.model = new ScrollModel(rect.height, contentHeight);
    this.camera = scene.cameras.add(0, 0, 1, 1).setName(`scroll:${scene.sys.settings.key}`);
    this.camera.transparent = true;
    this.hitZone = scene.add.zone(rect.x, rect.y, rect.width, rect.height).setOrigin(0, 0).setDepth(DEPTH.screenInput).setInteractive();
    this.indicator = scene.add
      .rectangle(0, 0, SCROLL.indicatorWidthPx, 1, hexToInt(UI_COLOR.white), SCROLL.indicatorAlpha)
      .setOrigin(0.5, 0)
      .setVisible(false);
    this.hitZone.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.onDown(p));
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => this.onMove(p));
    scene.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.onUp(p));
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, () => this.cancel());
    scene.input.on(Phaser.Input.Events.GAME_OUT, () => this.cancel());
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
  }

  setContentHeight(height: number, reset: boolean): void {
    this.model.setContent(height, reset);
    this.lastOffset = Number.NaN;
    this.syncIndicator();
  }

  /** Новый размер/масштаб холста: вьюпорт камеры в пикселях холста, центрирование по контенту. */
  fit(view: ViewRect): void {
    this.view = view;
    const { rect } = this.deps;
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

  /** Кадр: инерция и положение камеры. Возвращает true, если позиция изменилась. */
  update(dtMs: number): boolean {
    this.model.tick(dtMs);
    return this.applyScroll();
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
    this.camera.centerOn(ZONE.centerX, off + this.deps.rect.height / 2);
    this.deps.onScroll?.(off);
    return true;
  }

  private syncIndicator(): void {
    const ind = this.model.indicator();
    this.shown = ind !== null;
    this.indicator.setVisible(this.enabled && ind !== null);
    if (!ind) return;
    const { rect } = this.deps;
    const x = ZONE.width - SCROLL.indicatorWidthPx / 2 - SCROLL.indicatorWidthPx;
    this.indicator.setPosition(x, rect.y + ind.top).setSize(SCROLL.indicatorWidthPx, ind.length);
  }

  // ---------- ввод ----------

  private localY(p: Phaser.Input.Pointer): number {
    return this.scene.cameras.main.getWorldPoint(p.x, p.y).y;
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (!this.enabled) return;
    this.pointerDown = true;
    this.model.press(this.localY(p), this.deps.nowMs());
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (!this.pointerDown) return;
    this.model.move(this.localY(p), this.deps.nowMs());
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    const outcome = this.model.release(this.deps.nowMs());
    if (outcome !== 'tap') return;
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    const { rect } = this.deps;
    if (world.x < rect.x || world.x > rect.x + rect.width || world.y < rect.y || world.y > rect.y + rect.height) return;
    this.deps.onTap(world.x - rect.x, world.y - rect.y + this.snapped(this.model.position));
  }

  private onWheel(p: Phaser.Input.Pointer, deltaY: number): void {
    if (!this.enabled) return;
    const world = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    const { rect } = this.deps;
    if (world.y < rect.y || world.y > rect.y + rect.height) return;
    this.model.wheel(deltaY);
  }

  private cancel(): void {
    this.pointerDown = false;
    this.model.cancel();
  }
}
