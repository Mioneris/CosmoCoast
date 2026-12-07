// Каркас экранов «Атлас» и «Темы» (STYLE: шапка как у атласа): затемнение α .92, заголовок (L) слева,
// «закрыть» на месте кнопки звука, вкладки-таблетки по числу подписей (у атласа три 156×56, у «Тем» нет). Всё статичное лежит в слое `fixed`,
// который не рисует камера скролл-области. Кнопки — зоны с ButtonPress (по отпусканию на той же кнопке).
import Phaser from 'phaser';
import { DEPTH, HUD_LAYOUT, centered, type Box, type HudLayout } from '../layout';
import type { ButtonPress } from '../model/button-press';
import { hexToInt } from '../model/color';
import type { GameSession } from '../session';
import { SCREEN_COLOR, UI_COLOR } from '../style';
import { Baked } from './baked';
import { addZoneButton } from './button-zone';
import { CrispText, type CrispTextSpec } from './crisp-text';
import { dot, surfaceCircle, surfaceRoundRect } from './hud-widgets';
import { addIcon } from './icons';
import { t } from '../../i18n';
import { ToastLayer } from './toast-layer';
import { screenLayoutFor, type ScreenLayout } from '../screen-layout';
import type { ViewRect } from './viewport';

/** Тост лежит поверх всего неподвижного слоя экрана. */
const TOAST_DEPTH = 50;

export interface ChromeDeps {
  readonly session: GameSession;
  readonly title: string;
  /** Подписи вкладок; пусто — вкладок нет («Темы»). */
  readonly tabLabels: readonly string[];
  /** Какой экран: от этого зависит центр тоста в ландшафте (центр области). */
  readonly screen: 'atlas' | 'themes';
  /** Нажата кнопка (после отпускания на ней): 'close', 'tab0', 'tab1' или id кнопки экрана. */
  readonly onButton: (id: string) => void;
}

export class ScreenChrome {
  readonly fixed: Phaser.GameObjects.Layer;
  readonly press: ButtonPress<string>;
  view: ViewRect;
  /** Раскладка экрана под текущий вид (портрет или ландшафт); меняется в `layout`. */
  sl: ScreenLayout;
  private readonly texts: CrispText[] = [];
  private readonly bakes: Baked[] = [];
  private readonly dim: Phaser.GameObjects.Rectangle;
  private readonly tabBakes: Baked[] = [];
  private readonly tabTexts: CrispText[] = [];
  private readonly tabZones: Phaser.GameObjects.Zone[] = [];
  private closeBake!: Baked;
  private closeIcon!: Phaser.GameObjects.Image;
  private closeZone!: Phaser.GameObjects.Zone;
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
  /** Плашка карты открыта: тост уходит выше неё (ландшафт). */
  private plateOpen = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deps: ChromeDeps,
    view: ViewRect,
  ) {
    this.view = view;
    this.sl = screenLayoutFor(view.orientation, view.zoneWidth);
    this.fixed = scene.add.layer().setDepth(DEPTH.ui);
    this.press = deps.session.buttonPress<string>();

    // затемнение ловит все тапы: сквозь экран ни тело, ни HUD не нажимаются
    this.dim = scene.add.rectangle(0, 0, 1, 1, hexToInt(SCREEN_COLOR.dim.color), SCREEN_COLOR.dim.alpha).setOrigin(0, 0).setInteractive();
    this.fixed.add(this.dim);

    const h = this.sl.header;
    this.title = this.text(deps.title, { x: h.title.x, y: h.title.y, fontSize: h.title.fontSize, color: UI_COLOR.text, originX: 0 });
    this.counter = this.text('', { x: h.title.x, y: h.title.y + 4, fontSize: h.counter.fontSize, color: UI_COLOR.textMuted, originX: 0 });
    this.goal = this.text('', { x: h.goal.x, y: h.goal.y, fontSize: h.goal.fontSize, color: UI_COLOR.textMuted, originX: 0 });

    const closeBox = this.closeBox();
    this.closeBake = this.bake(closeBox, (g) => {
      const c = this.sl.header.close;
      surfaceCircle(g, c.cx, c.cy, c.size / 2);
    });
    this.closeIcon = addIcon(scene, 'close', h.close.cx, h.close.cy, h.close.iconPx).setDepth(1);
    this.fixed.add(this.closeIcon);
    this.closeZone = this.button('close', closeBox, true);

    deps.tabLabels.forEach((label, i) => {
      const box = this.tabBox(i);
      this.tabBakes.push(this.bake(box, () => undefined));
      const text = this.text(label, { x: box.x + box.width / 2, y: box.y + box.height / 2, fontSize: this.sl.tabs.fontSize, color: UI_COLOR.text });
      this.tabTexts.push(text);
      this.dots.push(false);
      this.tabZones.push(this.button(`tab${i}`, box));
    });
    if (deps.tabLabels.length > 0) this.setTab(0);
    this.layoutCounter();

    scene.input.on(Phaser.Input.Events.POINTER_UP, (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) this.press.cancel();
    });

    this.toasts = new ToastLayer(scene, this.view, TOAST_DEPTH, this.toastSpec());
    this.fixed.add(this.toasts.objects);
    this.attach();
  }

  private closeBox(): Box {
    const c = this.sl.header.close;
    return centered(c.cx, c.cy, c.size, c.size);
  }

  /** Тост экрана: тот же вид, что в HUD; центр и высота — из раскладки (в портрете как в HUD). */
  private toastSpec(): HudLayout['toast'] {
    const t = this.sl.toast;
    const cx = this.deps.screen === 'atlas' ? t.atlasCx : t.themesCx;
    return { ...HUD_LAYOUT.toast, cx, cy: this.plateOpen ? t.cyPlate : t.cy };
  }

  /** Плашка карты открыта или закрыта: тост экрана переезжает выше неё (ландшафт; в портрете те же числа). */
  setPlateOpen(open: boolean): void {
    if (this.plateOpen === open) return;
    this.plateOpen = open;
    this.toasts.setSpec(this.toastSpec(), this.view);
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
    return this.sl.tabs.boxes[i] ?? { x: 0, y: 0, width: 0, height: 0 };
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
      if (dotOn) dot(g, box.x + box.width - 10, box.y + 10, this.sl.tabs.dotSize, 3);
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
    this.layoutCounter();
  }

  /** Счётчик правее заголовка; в ландшафте строка цели — правее счётчика, до 2 строк, не дальше `maxRight`. */
  private layoutCounter(): void {
    const h = this.sl.header;
    const counterX = h.title.x + this.title.width + h.counter.gap;
    this.counter.reconfigure({ fontSize: h.counter.fontSize, x: counterX, y: h.title.y + h.counter.dy }, this.view);
    const g = h.goal;
    if (!g.afterCounter) {
      this.goal.reconfigure({ x: g.x, y: g.y, fontSize: g.fontSize, wrapWidth: undefined }, this.view);
      return;
    }
    const counterRight = counterX + (this.counter.object.text === '' ? 0 : this.counter.width);
    const x = counterRight + g.gap;
    this.goal.reconfigure({ x, y: g.y, fontSize: g.fontSize, wrapWidth: Math.max(1, g.maxRight - x) }, this.view);
  }

  /** Смена вида (resize, поворот): раскладка экрана по новому виду, затемнение на всё окно, кнопки и тексты на новых местах. */
  layout(view: ViewRect): void {
    this.view = view;
    this.sl = screenLayoutFor(view.orientation, view.zoneWidth);
    this.dim.setPosition(view.x, view.y).setSize(view.width, view.height);
    this.dim.input?.hitArea.setTo(0, 0, view.width, view.height);
    const h = this.sl.header;
    this.title.reconfigure({ x: h.title.x, y: h.title.y, fontSize: h.title.fontSize }, view);
    const closeBox = this.closeBox();
    this.closeBake.setBox(closeBox);
    this.closeIcon.setPosition(h.close.cx, h.close.cy);
    this.closeZone.setPosition(closeBox.x, closeBox.y);
    this.tabTexts.forEach((text, i) => {
      const box = this.tabBox(i);
      text.reconfigure({ x: box.x + box.width / 2, y: box.y + box.height / 2, fontSize: this.sl.tabs.fontSize }, view);
      this.tabBakes[i]?.setBox(box);
      this.tabZones[i]?.setPosition(box.x, box.y).setSize(box.width, box.height);
      const hit = this.tabZones[i]?.input?.hitArea;
      if (hit && 'setTo' in hit) (hit as Phaser.Geom.Rectangle).setTo(0, 0, box.width, box.height);
      this.tabPaint[i] = '';
      this.paintTab(i);
    });
    this.layoutCounter();
    for (const b of this.bakes) b.bake(view);
    for (const text of this.texts) text.layout(view);
    this.toasts.setSpec(this.toastSpec(), view);
  }
}
