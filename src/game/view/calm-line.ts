// Спокойная фраза на экране (docs/STYLE.md, «Спокойная фраза»): без подложки, не интерактивная,
// появление и уход calm.fadeMs с подъёмом на 8 px. Когда показать и какую — model/calm-model.ts.
import type Phaser from 'phaser';
import { calmFrame } from '../model/calm-model';
import { CALM } from '../style';
import { CrispText } from './crisp-text';
import type { ViewRect } from './viewport';

export interface CalmLineSpec {
  readonly x: number;
  readonly y: number;
  readonly fontSize: number;
  /** Базовая непрозрачность фразы. */
  readonly alpha: number;
}

export class CalmLine {
  readonly text: CrispText;
  private elapsedMs: number | null = null;
  private showMs = 0;
  private view: ViewRect;

  constructor(
    scene: Phaser.Scene,
    private readonly spec: CalmLineSpec,
    view: ViewRect,
    depth: number,
  ) {
    this.view = view;
    this.text = new CrispText(scene, '', { x: spec.x, y: spec.y, fontSize: spec.fontSize, color: CALM.color, wrapWidth: CALM.wrapWidth, lineSpacing: CALM.lineSpacing }, view);
    this.text.object.setDepth(depth).setVisible(false);
  }

  get visible(): boolean {
    return this.elapsedMs !== null;
  }

  /** Показать фразу на showMs; Infinity — до hide() (пауза, загрузка). */
  show(content: string, showMs: number): void {
    this.text.setContent(content, this.view);
    this.elapsedMs = 0;
    this.showMs = showMs;
  }

  hide(): void {
    this.elapsedMs = null;
    this.text.object.setVisible(false);
  }

  /** Новая точка привязки (смена раскладки, Ф26): фраза на экране остаётся. */
  moveTo(x: number, y: number, view: ViewRect): void {
    this.view = view;
    this.text.moveTo(x, y, view);
  }

  layout(view: ViewRect): void {
    this.view = view;
    this.text.layout(view);
  }

  /** dim — внешний множитель непрозрачности (надпись прибытия гаснет вместе с фразой). */
  update(dtMs: number, fadeMs: number, dim = 1): void {
    if (this.elapsedMs === null) return;
    this.elapsedMs += Math.max(0, dtMs);
    const frame = calmFrame(this.elapsedMs, this.showMs, fadeMs, CALM.risePx);
    if (!frame) {
      this.hide();
      return;
    }
    this.text.object
      .setVisible(true)
      .setAlpha(this.spec.alpha * frame.alpha * dim)
      .setDisplayOrigin(0, -Math.round(frame.offsetY * this.view.scale));
  }
}
