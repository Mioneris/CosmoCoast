// Каркас экранов «Атлас» и «Темы» (STYLE: шапка как у атласа): затемнение α .92, заголовок (L) слева,
// «закрыть» на месте кнопки звука, вкладки-таблетки по числу подписей (у атласа три 156×56, у «Тем» нет). Всё статичное лежит в слое `fixed`,
// который не рисует камера скролл-области. Кнопки — зоны с ButtonPress (по отпусканию на той же кнопке).
import Phaser from 'phaser';
import { DEPTH, SCREEN_LAYOUT, centered, type Box } from '../layout';
import type { ButtonPress } from '../model/button-press';
import { hexToInt } from '../model/color';
import type { GameSession } from '../session';
import { FONT_SIZE, SCREEN_COLOR, UI_COLOR } from '../style';
import { tabFontSize } from '../model/tab-fit';
import { Baked } from './baked';
import { addZoneButton } from './button-zone';
import { CrispText, type CrispTextSpec } from './crisp-text';
import { dot, surfaceCircle, surfaceRoundRect } from './hud-widgets';
import { addIcon } from './icons';
import { t } from '../../i18n';
import { ToastLayer } from './toast-layer';
import { visibleWorld, type ViewRect } from './viewport';

/** Тост лежит поверх всего неподвижного слоя экрана. */
const TOAST_DEPTH = 50;

export interface ChromeDeps {
  readonly session: GameSession;
  readonly title: string;
  /** Подписи вкладок; пусто — вкладок нет («Темы»). */
  readonly tabLabels: readonly string[];
  /** Нажата кнопка (после отпускания на ней): 'close', 'tab0', 'tab1' или id кнопки экрана. */
  readonly onButton: (id: string) => void;
}

export class ScreenChrome {
  readonly fixed: Phaser.GameObjects.Layer;
  readonly press: ButtonPress<string>;
  view: ViewRect;
  private readonly texts: CrispText[] = [];
  private readonly bakes: Baked[] = [];
  private readonly dim: Phaser.GameObjects.Rectangle;
  private readonly tabBakes: Baked[] = [];
  private readonly tabTexts: CrispText[] = [];
  private tab = 0;
  private readonly dots: boolean[] = [];
  /** Что нарисовано на каждой вкладке («активна|точка»): та же картинка не перепекается. */
  private readonly tabPaint: string[] = [];
  private offToast: (() => void) | null = null;
  readonly counter: CrispText;
  readonly goal: CrispText;
  private readonly title: CrispText;
  /** Тосты экрана: HUD под экраном скрыт, поэтому ui.toast.* показывает сам экран (тот же стиль). */
  private readonly toasts: ToastLayer;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: ChromeDeps,
  ) {
    this.view = visibleWorld(scene.scale.gameSize.width, scene.scale.gameSize.height);
    this.fixed = scene.add.layer().setDepth(DEPTH.ui);
    this.press = deps.session.buttonPress<string>();

    // затемнение ловит все тапы: сквозь экран ни тело, ни HUD не нажимаются
    this.dim = scene.add.rectangle(0, 0, 1, 1, hexToInt(SCREEN_COLOR.dim.color), SCREEN_COLOR.dim.alpha).setOrigin(0, 0).setInteractive();
    this.fixed.add(this.dim);

    const L = SCREEN_LAYOUT;
    this.title = this.text(deps.title, { x: L.title.x, y: L.title.y, fontSize: L.title.fontSize, color: UI_COLOR.text, originX: 0 });
    this.counter = this.text('', { x: L.title.x, y: L.title.y + 4, fontSize: L.counter.fontSize, color: UI_COLOR.textMuted, originX: 0 });
    this.goal = this.text('', { x: L.goal.x, y: L.goal.y, fontSize: L.goal.fontSize, color: UI_COLOR.textMuted, originX: 0 });

    const closeBox = centered(L.close.cx, L.close.cy, L.close.size, L.close.size);
    this.bake(closeBox, (g) => {
      surfaceCircle(g, L.close.cx, L.close.cy, L.close.size / 2);
    });
    this.fixed.add(addIcon(scene, 'close', L.close.cx, L.close.cy, L.close.iconPx).setDepth(1));
    this.button('close', closeBox, true);

    deps.tabLabels.forEach((label, i) => {
      const box = this.tabBox(i);
      this.tabBakes.push(this.bake(box, () => undefined));
      const text = this.text(label, { x: box.x + box.width / 2, y: box.y + box.height / 2, fontSize: FONT_SIZE.M, color: UI_COLOR.text });
      // M, а если не влезает в таблетку с полями — S (STYLE «Атлас»); ширина растёт линейно с размером
      text.setFontSize(tabFontSize((_c, size) => (text.width / FONT_SIZE.M) * size, label, box.width), this.view);
      this.tabTexts.push(text);
      this.dots.push(false);
      this.button(`tab${i}`, box);
    });
    if (deps.tabLabels.length > 0) this.setTab(0);
    this.layoutCounter();

    scene.input.on(Phaser.Input.Events.POINTER_UP, (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) this.press.cancel();
    });

    this.toasts = new ToastLayer(scene, this.view, TOAST_DEPTH);
    this.fixed.add(this.toasts.objects);
    this.attach();
  }

  /** Экран открыт: тосты ui.toast.* показывает он (HUD под ним скрыт). Подписка одна, пока экран виден. */
  attach(): void {
    if (this.offToast) return;
    this.offToast = this.deps.session.onToast((key) => this.toasts.push({ text: t(key), color: UI_COLOR.text }));
  }

  /** Экран спрятан: тосты снова за HUD, очередь тостов экрана сброшена. */
  detach(): void {
    this.offToast?.();
    this.offToast = null;
    this.toasts.reset();
    this.press.cancel();
  }

  /** Кадр экрана: очередь тостов. */
  update(dtMs: number): void {
    this.toasts.update(dtMs);
  }

  tabBox(i: number): Box {
    const t = SCREEN_LAYOUT.tabs;
    return { x: t.lefts[i] ?? 0, y: t.y, width: t.width, height: t.height };
  }

  /** Подписать кнопку экрана и сложить её в слой. */
  button(id: string, box: Box, circle = false): Phaser.GameObjects.Zone {
    return addZoneButton(this.scene, { press: this.press, nowMs: () => this.deps.session.nowMs(), onFire: this.deps.onButton }, id, box, circle);
  }

  /** Запечённая фигура в слое `fixed`. */
  bake(box: Box, draw: (g: Phaser.GameObjects.Graphics) => void, depth = 0): Baked {
    const b = new Baked(this.scene, box, draw, this.view);
    b.image.setDepth(depth);
    this.fixed.add(b.image);
    this.bakes.push(b);
    return b;
  }

  text(content: string, spec: CrispTextSpec): CrispText {
    const c = new CrispText(this.scene, content, spec, this.view);
    this.fixed.add(c.object);
    this.texts.push(c);
    return c;
  }

  get tabCount(): number {
    return this.tabBakes.length;
  }

  setTab(i: number): void {
    this.tab = i;
    for (let k = 0; k < this.tabBakes.length; k++) this.paintTab(k);
  }

  /** Красная точка в правом верхнем углу вкладки (STYLE «Атлас»). */
  setTabDot(i: number, on: boolean): void {
    if (i >= this.dots.length || this.dots[i] === on) return;
    this.dots[i] = on;
    this.paintTab(i);
  }

  tabDot(i: number): boolean {
    return this.dots[i] === true;
  }

  private paintTab(k: number): void {
    const box = this.tabBox(k);
    const active = k === this.tab;
    const dotOn = this.dots[k] === true;
    const paint = `${active}|${dotOn}`;
    this.tabTexts[k]?.setColor(active ? UI_COLOR.textOnAccent : UI_COLOR.text, this.view);
    if (this.tabPaint[k] === paint) return;
    this.tabPaint[k] = paint;
    this.tabBakes[k]?.redraw((g) => {
      surfaceRoundRect(g, box.x, box.y, box.width, box.height, box.height / 2, active ? UI_COLOR.accent : UI_COLOR.surface);
      if (dotOn) dot(g, box.x + box.width - 10, box.y + 10, SCREEN_LAYOUT.tabs.dotSize, 3);
    });
  }

  /** Подпись вкладки i: размер и ширина (для проверки, что она влезает). */
  tabLabel(i: number): { readonly text: string; readonly fontSize: number; readonly width: number; readonly boxWidth: number } {
    const text = this.tabTexts[i];
    return { text: text?.object.text ?? '', fontSize: text?.fontSize ?? 0, width: text?.width ?? 0, boxWidth: this.tabBox(i).width };
  }

  get activeTab(): number {
    return this.tab;
  }

  /** «N/M» справа от заголовка; пустая строка — скрыть. */
  setCounter(content: string): void {
    this.counter.setContent(content, this.view);
    this.layoutCounter();
  }

  setGoal(content: string): void {
    this.goal.setContent(content, this.view);
  }

  private layoutCounter(): void {
    const L = SCREEN_LAYOUT;
    this.counter.moveTo(L.title.x + this.title.width + L.counter.gap, L.title.y + 6, this.view);
  }

  /** Resize: затемнение на всё окно, перерисовка запечённого и текстов. */
  layout(view: ViewRect): void {
    this.view = view;
    this.dim.setPosition(view.x, view.y).setSize(view.width, view.height);
    this.dim.input?.hitArea.setTo(0, 0, view.width, view.height);
    for (const b of this.bakes) b.bake(view);
    for (const text of this.texts) text.layout(view);
    this.toasts.layout(view);
  }
}
