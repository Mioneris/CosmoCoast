// Слой тостов (docs/STYLE.md, «UI»): таблетка по центру, y=258, очередью, одновременно один; въезд сверху
// и уход — внутри показа (model/toast-queue.ts). Один вид на HUD и на экраны поверх игры (атлас, «Темы»,
// оверлей прыжка): там HUD скрыт, и тост рисует сам экран. Не интерактивный.
import type Phaser from 'phaser';
import { HUD_LAYOUT, centered, type HudLayout } from '../layout';
import { ToastQueue } from '../model/toast-queue';
import { TOAST } from '../style';
import { Baked } from './baked';
import { CrispText } from './crisp-text';
import { surfaceRoundRect } from './hud-widgets';
import type { ViewRect } from './viewport';

export interface ToastItem {
  readonly text: string;
  readonly color: string;
}

const LOG_LIMIT = 16;

export class ToastLayer {
  private readonly queue = new ToastQueue<ToastItem>(TOAST);
  private readonly bg: Baked;
  private readonly text: CrispText;
  private shown: ToastItem | null = null;
  private shownId = 0;
  private view: ViewRect;
  private t0: HudLayout['toast'];
  /** Раскладка сменилась: показанный тост перерисовать под новые числа. */
  private redraw = false;

  constructor(scene: Phaser.Scene, view: ViewRect, depth: number, spec: HudLayout['toast'] = HUD_LAYOUT.toast) {
    const t0 = spec;
    this.t0 = spec;
    this.view = view;
    this.bg = new Baked(scene, centered(t0.cx, t0.cy, t0.maxWidth, t0.height), () => undefined, view);
    this.bg.image.setDepth(depth).setVisible(false);
    this.text = new CrispText(scene, '', { x: t0.cx, y: t0.cy, fontSize: t0.fontSize, color: '#ffffff' }, view);
    this.text.object.setDepth(depth + 1).setVisible(false);
  }

  /** Объекты слоя: экран со своими камерами кладёт их в неподвижный слой. */
  get objects(): Phaser.GameObjects.GameObject[] {
    return [this.bg.image, this.text.object];
  }

  /** Идёт показ тоста или в очереди есть следующие. */
  get active(): boolean {
    return this.shown !== null || this.queue.pending > 0;
  }

  /** Номер тоста на экране (растёт с каждым показом); null — тоста нет. Спокойная фраза ждёт только его. */
  get showingId(): number | null {
    return this.shown === null ? null : this.shownId;
  }

  /** Тексты принятых тостов (последние LOG_LIMIT): для e2e, на показ не влияет. */
  readonly log: string[] = [];

  push(item: ToastItem): void {
    this.log.push(item.text);
    if (this.log.length > LOG_LIMIT) this.log.shift();
    this.queue.push(item);
  }

  /** Экран спрятан: очередь и показанный тост сбрасываются, чтобы не всплыть при следующем открытии. */
  reset(): void {
    this.queue.clear();
    this.shown = null;
    this.bg.image.setVisible(false);
    this.text.object.setVisible(false);
  }

  /** Смена раскладки (Ф26): другой центр и размеры; показанный тост перерисуется на месте. */
  setSpec(spec: HudLayout['toast'], view: ViewRect): void {
    this.t0 = spec;
    this.bg.setBox(centered(spec.cx, spec.cy, spec.maxWidth, spec.height));
    this.redraw = true;
    this.layout(view);
  }

  layout(view: ViewRect): void {
    this.view = view;
    this.bg.bake(view);
    this.text.layout(view);
  }

  update(dtMs: number): void {
    const view = this.view;
    const frame = this.queue.tick(dtMs);
    this.bg.image.setVisible(frame !== null);
    this.text.object.setVisible(frame !== null);
    if (!frame) {
      this.shown = null;
      return;
    }
    const t0 = this.t0;
    if (this.shown !== frame.item || this.redraw) {
      // новый тост (или новая раскладка): текст и таблетка по ширине текста перерисовываются один раз
      if (this.shown !== frame.item) this.shownId += 1;
      this.redraw = false;
      this.shown = frame.item;
      this.text.setColor(frame.item.color, view);
      this.text.setContent(frame.item.text, view);
      this.text.moveTo(t0.cx, t0.cy, view);
      const w = Math.min(t0.maxWidth, this.text.width + t0.paddingX * 2);
      this.bg.redraw((g) => surfaceRoundRect(g, t0.cx - w / 2, t0.cy - t0.height / 2, w, t0.height, t0.height / 2));
    }
    // въезд сверху: двигается вся пара (без перерисовки), до места — с привязкой к пикселю
    const dy = -Math.round((1 - frame.enter) * TOAST.enterFromPx);
    const alpha = frame.alpha * Math.min(1, frame.enter * 2);
    this.bg.image.setDisplayOrigin(0, -dy * view.scale).setAlpha(alpha);
    this.text.object.setDisplayOrigin(0, -dy * view.scale).setAlpha(alpha);
  }
}
