// Чёткий текст при дробном зуме камеры. Phaser растеризует текст в canvas и рисует его текстурой;
// если растр не совпадает с пикселями холста 1:1 или стоит на полпикселя, фильтр текстуры его размывает.
// Поэтому текст растеризуется сразу в пикселях холста (шрифт round(size × scale) px, масштаб 1/scale),
// а левый верхний угол привязывается к целому пикселю. Phaser округляет ширину строк вверх до целых,
// значит размер растра тоже целый. Раскладка задаётся в логических px зоны (game/layout.ts).
import type Phaser from 'phaser';
import { FONT_FAMILY, FONT_WEIGHT } from '../style';
import { snapToPixel, type ViewRect } from './viewport';

export interface CrispTextSpec {
  /** Точка привязки в логических px. */
  readonly x: number;
  readonly y: number;
  readonly fontSize: number;
  readonly color: string;
  readonly align?: 'left' | 'center' | 'right';
  /** Доля размера текста слева/сверху от точки привязки (как origin в Phaser). */
  readonly originX?: number;
  readonly originY?: number;
  readonly wrapWidth?: number;
  readonly lineSpacing?: number;
}

export class CrispText {
  readonly object: Phaser.GameObjects.Text;
  private spec: CrispTextSpec;
  private view: ViewRect;
  /** Окно показа (бегущая строка): виден кусок шириной width, начиная с offset от левого края текста, логические px. */
  private win: { readonly offset: number; readonly width: number } | null = null;

  constructor(scene: Phaser.Scene, content: string, spec: CrispTextSpec, view: ViewRect) {
    this.spec = spec;
    this.view = view;
    this.object = scene.add
      .text(0, 0, content, {
        fontFamily: FONT_FAMILY,
        fontStyle: String(FONT_WEIGHT),
        color: spec.color,
        align: spec.align ?? 'center',
        resolution: 1,
      })
      .setOrigin(0, 0);
    this.layout(view);
  }

  /** Новый текст: растр и привязка к пикселю пересчитываются (ширина строки меняется). */
  setContent(content: string, view: ViewRect): void {
    if (this.object.text === content) return;
    this.object.setText(content);
    this.layout(view);
  }

  setFontSize(fontSize: number, view: ViewRect): void {
    if (this.spec.fontSize === fontSize) return;
    this.spec = { ...this.spec, fontSize };
    this.layout(view);
  }

  setColor(color: string, view: ViewRect): void {
    if (this.spec.color === color) return;
    this.spec = { ...this.spec, color };
    this.object.setColor(color);
    this.layout(view);
  }

  /** Новая точка привязки в логических px. */
  moveTo(x: number, y: number, view: ViewRect): void {
    if (this.spec.x === x && this.spec.y === y) return;
    this.spec = { ...this.spec, x, y };
    this.layout(view);
  }

  /** Окно показа: виден только кусок текста (кроп растра), без перерисовки; null — текст целиком. */
  setWindow(win: { readonly offset: number; readonly width: number } | null): void {
    if (this.win === win || (this.win && win && this.win.offset === win.offset && this.win.width === win.width)) return;
    this.win = win;
    this.place();
  }

  /** Новая раскладка текста: размер, перенос, привязка (смена ориентации экрана). Одним пересчётом. */
  reconfigure(patch: Partial<Pick<CrispTextSpec, 'x' | 'y' | 'fontSize' | 'wrapWidth'>>, view: ViewRect): void {
    const next = { ...this.spec, ...patch };
    if (next.x === this.spec.x && next.y === this.spec.y && next.fontSize === this.spec.fontSize && next.wrapWidth === this.spec.wrapWidth) return;
    this.spec = next;
    this.layout(view);
  }

  /** Размер шрифта в логических px. */
  get fontSize(): number {
    return this.spec.fontSize;
  }

  /** Ширина текста в логических px. */
  get width(): number {
    return this.object.displayWidth;
  }

  /** Перерисовывает растр под масштаб холста и ставит текст на целый пиксель. Звать на каждый resize. */
  layout(view: ViewRect): void {
    const { scale } = view;
    const { spec, object } = this;
    object.setStyle({
      fontSize: `${Math.max(1, Math.round(spec.fontSize * scale))}px`,
      ...(spec.wrapWidth ? { wordWrap: { width: spec.wrapWidth * scale, useAdvancedWrap: true } } : {}),
    });
    object.setLineSpacing(Math.round((spec.lineSpacing ?? 0) * scale));
    object.setScale(1 / scale);
    this.view = view;
    this.place();
  }

  /** Привязка к целому пикселю и кроп окна показа. */
  private place(): void {
    const { spec, object, view, win } = this;
    const { scale } = view;
    const left = spec.x - (spec.originX ?? 0.5) * object.displayWidth - (win?.offset ?? 0);
    const top = spec.y - (spec.originY ?? 0.5) * object.displayHeight;
    object.setPosition(snapToPixel(left, view.x, scale), snapToPixel(top, view.y, scale));
    if (win) object.setCrop(Math.round(win.offset * scale), 0, Math.round(win.width * scale), object.height);
    else object.setCrop();
  }
}
