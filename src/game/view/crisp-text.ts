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

  constructor(
    scene: Phaser.Scene,
    content: string,
    private readonly spec: CrispTextSpec,
    view: ViewRect,
  ) {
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

    const left = spec.x - (spec.originX ?? 0.5) * object.displayWidth;
    const top = spec.y - (spec.originY ?? 0.5) * object.displayHeight;
    object.setPosition(snapToPixel(left, view.x, scale), snapToPixel(top, view.y, scale));
  }
}
