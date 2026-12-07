// HUD поверх сцены игры (docs/STYLE.md, «UI»; позиции — game/layout.ts). Показывает status() ядра
// (model/hud-model.ts) и разовые эффекты по событиям: тосты, пульс подсказок, палец tapHint.
// Кнопки срабатывают по отпусканию на той же кнопке (model/button-press.ts) и глушатся InputGuard.
// Атлас и «Темы» открывают экраны (screen-flow.ts); полная полоска открывает оверлей прыжка (jump-scene.ts);
// «Новый вид» и «×2» — rewarded через AdsPort (rewarded-flow.ts), без доступной рекламы скрыты.
// Белая вспышка и надпись гиперпрыжка рисуются здесь: камера HUD не зумится вместе с камерой игры.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config } from '../../data/types';
import { t } from '../../i18n';
import type { AdsPort, Insets } from '../../services/ports';
import { fieldFor } from '../../core/flight/field';
import { DEPTH, centered, discoveryBadgeSpec, dustGemCenter, hudButtonBoxes, layoutFor, type Box, type HudLayout, type LayoutSet } from '../layout';
import { handOffsetY, pulseScale, rippleProgress } from '../model/anim';
import type { ButtonPress } from '../model/button-press';
import { doubleOfferLayout, splitDoubleLabel } from '../model/double-layout';
import { centeredGroup } from '../model/group-layout';
import { formatTimer } from '../model/rewarded-model';
import { hexToInt } from '../model/color';
import { hudCommand, hudReaction, hudView, type HudButtonId, type HudEffect, type HudView, type PulseTarget } from '../model/hud-model';
import type { ParticleBudget } from '../model/particle-budget';
import type { JumpReadyInfo } from '../model/jump-overlay-model';
import type { PerfStats } from '../perf-stats';
import type { GameSession } from '../session';
import { CALM, CHARGE_RING, HAND_HINT, HYPERJUMP, UI_COLOR, UI_SURFACE } from '../style';
import { iconKey } from '../model/texture-plan';
import { addEmblem, addIcon, paintImage, setEmblem, setIcon } from '../view/icons';
import { Baked } from '../view/baked';
import { JumpBarFx } from '../view/jump-bar-fx';
import { blinkRuns } from '../model/jump-bar-model';
import type { GameScene } from './game-scene';
import { CalmLine } from '../view/calm-line';
import { ToastLayer } from '../view/toast-layer';
import { CrispText } from '../view/crisp-text';
import { dot, surfaceCircle, surfaceRoundRect } from '../view/hud-widgets';
import { attachViewport, viewOf, type ViewRect, type ViewportOptions } from '../view/viewport';
import { watchRewarded } from '../rewarded-flow';
import { canOpenScreen, openScreen, type Coverable } from '../screen-flow';
import { SceneKey } from './keys';

/** Предел шага игрового времени для спокойных фраз (как у сцены игры). */
const MAX_FRAME_MS = 100;

/** Счётчик fps обновляется 4 раза в секунду. */
const DEV_STATS_EVERY_MS = 250;

export interface HudSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly ads: AdsPort;
  readonly stats: PerfStats;
  /** Dev ?fps=1. */
  readonly showFps: boolean;
  /** Безопасная область платформы (device.safeArea, CSS px): HUD сдвигается внутрь неё; нули — ничего. */
  readonly safeArea: () => Insets;
  /** Хвост журнала [bridge-ads] для dev-панели ?fps=1. */
  readonly journal: () => readonly string[];
}

const layoutKeyOf = (v: ViewRect): string => `${v.orientation}:${v.zoneWidth}:${v.hudFit}`;

/** Группа, которая пульсирует вокруг своего центра: дети рисуются в мировых координатах зоны. */
class PulseGroup {
  readonly container: Phaser.GameObjects.Container;
  private startMs: number | null = null;
  private forever = false;

  constructor(
    scene: Phaser.Scene,
    private readonly cx: number,
    private readonly cy: number,
    private readonly count: number,
  ) {
    this.container = scene.add.container(0, 0).setDepth(DEPTH.ui);
  }

  /** forever — пульс, пока не вызван stop(). */
  start(nowMs: number, forever = false): void {
    this.startMs = nowMs;
    this.forever = forever;
  }

  stop(): void {
    this.startMs = null;
  }

  /** extra — постоянный пульс (полный заряд «Нового вида»). */
  update(nowMs: number, extra = 1): void {
    const s = (this.startMs === null ? 1 : pulseScale(nowMs - this.startMs, this.forever ? Number.POSITIVE_INFINITY : this.count)) * extra;
    this.container.setScale(s).setPosition(this.cx * (1 - s), this.cy * (1 - s));
  }
}

function toastItem(toast: Extract<HudEffect, { kind: 'toast' }>['toast']): { text: string; color: string } {
  switch (toast.type) {
    case 'newCard':
      return { text: t('ui.toast.newCard', { name: t(`species.${toast.speciesId}`) }), color: UI_COLOR.text };
    case 'atlasComplete':
      return { text: t('ui.toast.atlasComplete'), color: UI_COLOR.success };
    case 'rareNear':
      return { text: t('ui.toast.rareNear'), color: UI_COLOR.text };
  }
}

export class HudScene extends Phaser.Scene implements Coverable {
  private view!: ViewRect;
  private hud!: HudView;
  private press!: ButtonPress<HudButtonId>;
  private readonly texts: CrispText[] = [];
  private readonly baked: Baked[] = [];
  private toasts!: ToastLayer;
  private calmLine!: CalmLine;
  private arrivalCalm!: CrispText;
  private nowMs = 0;
  private statsMs = 0;

  private dustText!: CrispText;
  private soundIcon!: Phaser.GameObjects.Image;
  private chipEmblem!: Phaser.GameObjects.Image;
  private chipCheck!: Phaser.GameObjects.Image;
  private discoveryIcon!: Phaser.GameObjects.Image;
  private discoveryBadge!: Phaser.GameObjects.Image;
  private doubleBadge!: Phaser.GameObjects.Image;
  private doubleGem!: Phaser.GameObjects.Image;
  private bar!: Baked;
  private barFx!: JumpBarFx;
  private barGroup!: PulseGroup;
  /** Плашка «Новые галактики скоро» (режим soon): одна Graphics и один текст. */
  private soon!: Baked;
  private soonText!: CrispText;
  private soonWidth = 0;
  /** Экран (атлас, «Темы») закрывает HUD: мигание стоит. */
  private covered = false;
  private chip!: Baked;
  private chipText!: CrispText;
  private atlas!: Baked;
  private atlasText!: CrispText;
  private atlasGroup!: PulseGroup;
  private discovery!: Baked;
  private discoveryGroup!: PulseGroup;
  private discoveryLabel!: CrispText;
  private double!: Baked;
  private doubleText!: CrispText;
  /** Первое слово подписи неактивной кнопки («Реклама»), до иконки пыли. */
  private doubleHead!: CrispText;
  private doubleTimerMs = 0;
  private adBusy = false;
  private flash!: Phaser.GameObjects.Rectangle;
  private arrival!: CrispText;
  private pulses!: Record<PulseTarget, PulseGroup>;
  private hint!: { group: Phaser.GameObjects.Container; hand: Phaser.GameObjects.Image; handY: number; ripple: Phaser.GameObjects.Graphics; startMs: number };
  private devText: CrispText | null = null;
  private readonly zones = new Map<HudButtonId, Phaser.GameObjects.Zone>();

  constructor(private readonly deps: HudSceneDeps) {
    super(SceneKey.Hud);
  }

  /** Под указателем есть кнопка HUD (зона нажатия). Чип сектора и тосты не интерактивны. */
  hitsPointer(pointer: Phaser.Input.Pointer): boolean {
    return this.sys.isActive() && this.input.hitTestPointer(pointer).length > 0;
  }

  /** Раскладка, под которую HUD построен (Ф26): смена ориентации или ширины зоны перекладывает его на месте. */
  private layout!: LayoutSet;
  private layoutKey = '';
  private hintAt = { x: 0, y: 0 };
  /** Тексты надписи прибытия: переживают перекладку посреди гиперпрыжка. */
  private arrivalContent = '';
  private arrivalCalmContent = '';
  /** Сцена-хозяин долгоживущих объектов (тосты, вспышка, спокойная фраза): перекладка их не пересоздаёт. */
  private keep = new Set<Phaser.GameObjects.GameObject>();

  private get hudL(): HudLayout {
    return this.layout.hud;
  }

  private get viewportOptions(): ViewportOptions {
    return { follow: true, portraitInsets: this.deps.safeArea };
  }

  create(): void {
    const { session } = this.deps;
    this.adBusy = false;
    this.doubleTimerMs = 0;
    this.layoutKey = '';
    this.press = session.buttonPress<HudButtonId>();
    this.hud = this.readView();
    this.view = viewOf(this, this.scale.gameSize.width, this.scale.gameSize.height, this.viewportOptions);
    this.setLayout(this.view);
    this.build();
    this.toasts = new ToastLayer(this, this.view, DEPTH.toast, this.hudL.toast);
    this.calmLine = new CalmLine(this, { x: this.layout.zoneWidth / 2, y: this.layout.calm.flightY, fontSize: CALM.fontSize, alpha: CALM.alpha }, this.view, DEPTH.ui);
    this.flash = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0).setOrigin(0, 0).setDepth(DEPTH.toast + 10).setVisible(false);
    this.keep = new Set<Phaser.GameObjects.GameObject>([...this.toasts.objects, this.calmLine.text.object, this.flash]);

    attachViewport(
      this,
      (v) => {
        this.view = v;
        if (this.layoutKey !== layoutKeyOf(v)) this.relayout(v);
        this.flash.setPosition(v.x, v.y).setSize(v.width, v.height);
        for (const b of this.baked) b.bake(v);
        for (const text of this.texts) text.layout(v);
        this.toasts.layout(v);
        this.calmLine.layout(v);
        this.alignHint(v);
      },
      this.viewportOptions,
    );
    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    const offToast = session.onToast((key, params) => this.toasts.push({ text: t(key, params), color: UI_COLOR.text }));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, offToast);
    this.input.on(Phaser.Input.Events.POINTER_UP, (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) this.press.cancel();
    });
    this.game.events.on(Phaser.Core.Events.HIDDEN, this.openPause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.HIDDEN, this.openPause, this));
  }

  private setLayout(v: ViewRect): void {
    this.layoutKey = layoutKeyOf(v);
    this.layout = layoutFor(v.orientation, v.zoneWidth, v.hudFit);
    const { config } = this.deps;
    this.hintAt = fieldFor(v.orientation, config.flight, config.onboarding.firstBody, v.zoneWidth).firstBody;
  }

  /** Все объекты, зависящие от раскладки, создаются здесь (при старте и при перекладке). */
  private build(): void {
    this.texts.length = 0;
    this.baked.length = 0;
    this.zones.clear();
    this.buildTop();
    this.buildBar();
    this.buildChip();
    this.buildBottom();
    this.buildDouble();
    this.buildHyperjump();
    this.buildTapHint(this.hintAt);
    const d = this.hudL.devFps;
    this.devText = this.deps.showFps ? this.text('', { x: d.x, y: d.y, fontSize: d.fontSize, color: UI_COLOR.textMuted, originX: 0, originY: 1 }) : null;
    this.buildZones();
    this.render();
  }

  /**
   * Перекладка на месте при смене ориентации или ширины зоны: объекты раскладки пересоздаются, объекты, которые
   * живут дольше (тосты, спокойная фраза, вспышка), и всё состояние (ядро, нажатие, показанные тосты, подсказка,
   * надпись прибытия) остаются. Число объектов сцены не растёт: старые уничтожаются.
   */
  private relayout(v: ViewRect): void {
    const hintShown = this.hint.group.visible;
    const hintStart = this.hint.startMs;
    this.barFx.reset();
    for (const b of this.baked) b.destroy();
    for (const child of [...this.children.list]) if (!this.keep.has(child)) child.destroy();
    this.press.cancel();
    this.setLayout(v);
    this.build();
    this.hint.group.setVisible(hintShown);
    this.hint.startMs = hintStart;
    this.toasts.setSpec(this.hudL.toast, v);
    this.calmLine.moveTo(this.layout.zoneWidth / 2, this.layout.calm.flightY, v);
    this.arrival.setContent(this.arrivalContent, v);
    this.arrivalCalm.setContent(this.arrivalCalmContent, v);
    this.setZoneEnabled('atlas', this.hud.atlas.visible);
  }

  override update(_time: number, delta: number): void {
    this.nowMs += delta;
    const now = this.nowMs;
    for (const p of Object.values(this.pulses)) p.update(now);
    const full = this.hud.rewarded.discoveryReady;
    this.discoveryGroup.update(now, full ? 1 + CHARGE_RING.fullPulse * Math.abs(Math.sin((Math.PI * now) / CHARGE_RING.fullPeriodMs)) : 1);
    this.toasts.update(delta);
    this.updateCalm(delta);
    this.updateHint(now);
    this.updateDoubleTimer(delta);
    this.updateHyperjump();
    this.updateBar(delta);
    this.updateDevStats(delta);
  }

  /** Пул частиц сцены игры: звёзды полоски берут из него места (STYLE, «Полоска «до прыжка»»). */
  private gamePool(): ParticleBudget | null {
    const game = this.scene.get(SceneKey.Game) as GameScene | undefined;
    return game?.particlePool ?? null;
  }

  private updateBar(delta: number): void {
    const plugin = this.scene;
    const running = blinkRuns({
      gamePaused: plugin.isPaused(SceneKey.Game) || !plugin.isActive(SceneKey.Game),
      covered: this.covered,
      overlayOpen: plugin.isActive(SceneKey.Jump),
      adBusy: this.adBusy,
    });
    if (this.hud.jumpSoon) return;
    this.barFx.update(Math.min(delta, MAX_FRAME_MS), running);
  }

  // ---------- построение ----------

  private bake(box: Box, draw: (g: Phaser.GameObjects.Graphics) => void, depth: number = DEPTH.ui): Baked {
    const b = new Baked(this, box, draw, this.view);
    b.image.setDepth(depth);
    this.baked.push(b);
    return b;
  }

  /** Иконка SVG поверх нарисованной подложки HUD. */
  private icon(name: string, cx: number, cy: number, size: number): Phaser.GameObjects.Image {
    return addIcon(this, name, cx, cy, size).setDepth(DEPTH.ui + 2);
  }

  private buildTop(): void {
    const { dust, pause, sound } = this.hudL;
    const gem = dustGemCenter(this.hudL);
    this.bake({ x: 0, y: dust.cy - dust.height / 2, width: this.layout.zoneWidth, height: dust.height }, (g) => {
      surfaceRoundRect(g, dust.cx - dust.width / 2, dust.cy - dust.height / 2, dust.width, dust.height, dust.height / 2);
      surfaceCircle(g, pause.cx, pause.cy, pause.size / 2);
      surfaceCircle(g, sound.cx, sound.cy, sound.size / 2);
    });
    this.icon('dust-gem', gem.x, gem.y, dust.gemPx);
    this.icon('pause', pause.cx, pause.cy, pause.iconPx);
    const textLeft = gem.x + dust.gemPx / 2 + dust.gap;
    const textRight = dust.cx + dust.width / 2 - dust.height / 2;
    this.dustText = this.text('', { x: (textLeft + textRight) / 2, y: dust.cy, fontSize: dust.fontSize, color: UI_COLOR.text });
    this.soundIcon = this.icon('sound-on', sound.cx, sound.cy, sound.iconPx);
  }

  private buildBar(): void {
    const b = this.hudL.jumpBar;
    const group = new PulseGroup(this, b.cx, b.cy, this.deps.config.onboarding.hints.pulseCount);
    this.bar = this.bake(centered(b.cx, b.cy, b.width, b.height), () => undefined);
    group.container.add(this.bar.image);
    this.barFx = new JumpBarFx(this, b, this.deps.config.jump.bar, group.container, () => this.gamePool());
    this.barFx.setState(0, false);
    this.pulses = { jumpBar: group } as Record<PulseTarget, PulseGroup>;
    this.barGroup = group;
    this.soon = this.bake(centered(b.cx, b.cy, b.soonMaxWidth, b.soonHeight), () => undefined);
    this.soonText = this.text('', { x: b.cx, y: b.cy, fontSize: b.soonFontSize, color: UI_COLOR.textMuted });
  }

  /** Режим soon: плашка вместо полоски; заливка, мигание, ореол и звёзды гасятся и освобождают пул. */
  private renderSoon(soon: boolean): void {
    const b = this.hudL.jumpBar;
    const wasSoon = this.soon.image.visible;
    this.soon.image.setVisible(soon);
    this.soonText.object.setVisible(soon);
    this.barGroup.container.setVisible(!soon);
    if (!soon) return;
    this.soonText.setContent(t('ui.jump.soon'), this.view);
    const w = Math.min(b.soonMaxWidth, Math.ceil(this.soonText.object.width) + b.soonPadding * 2);
    if (w !== this.soonWidth) {
      this.soonWidth = w;
      this.soon.redraw((g) => {
        const x = b.cx - w / 2;
        const y = b.cy - b.soonHeight / 2;
        g.fillStyle(hexToInt(b.soonFill), UI_SURFACE.alpha).fillRoundedRect(x, y, w, b.soonHeight, b.soonHeight / 2);
        g.lineStyle(b.soonStrokePx, hexToInt(UI_COLOR.accent), b.soonStrokeAlpha).strokeRoundedRect(x, y, w, b.soonHeight, b.soonHeight / 2);
      });
    }
    if (!wasSoon) {
      this.pulses.jumpBar.stop();
      this.barFx.reset();
    }
  }

  private buildChip(): void {
    const c = this.hudL.sectorChip;
    const group = new PulseGroup(this, c.x + c.width / 2, c.y + c.height / 2, this.deps.config.onboarding.hints.pulseCount);
    this.chip = this.bake({ x: c.x, y: c.y, width: c.width, height: c.height }, () => undefined);
    const textX = c.x + c.padding + c.emblemPx + c.padding / 2;
    this.chipText = this.text('', { x: textX, y: c.y + c.height / 2, fontSize: c.fontSize, color: UI_COLOR.text, originX: 0 });
    this.chipEmblem = addEmblem(this, this.deps.config.sectors[0]?.emblem ?? '', c.x + c.padding + c.emblemPx / 2, c.y + c.height / 2, c.emblemPx).setDepth(DEPTH.ui);
    this.chipCheck = addIcon(this, 'check', c.x + c.width - c.padding - c.checkPx / 2, c.y + c.height / 2, c.checkPx).setDepth(DEPTH.ui);
    group.container.add([this.chip.image, this.chipEmblem, this.chipCheck, this.chipText.object]);
    this.pulses.sectorChip = group;
  }

  private buildBottom(): void {
    const { atlas, discovery, themes, dot: d } = this.hudL;
    // «Атлас» пульсирует до первого открытия атласа (STYLE «UI»), а не pulseCount раз
    this.atlasGroup = new PulseGroup(this, atlas.cx, atlas.cy, Number.POSITIVE_INFINITY);
    this.pulses.atlas = this.atlasGroup;
    this.atlas = this.bake(centered(atlas.cx, atlas.cy, atlas.size + d.size, atlas.size + d.size), () => undefined);
    this.atlasText = this.text('', { x: atlas.cx, y: atlas.cy + (atlas.size * 34) / 112, fontSize: atlas.fontSize, color: UI_COLOR.text });
    const atlasIcon = addIcon(this, 'atlas', atlas.cx, atlas.cy - (atlas.size * 14) / 112, atlas.iconPx);
    this.atlasGroup.container.add([this.atlas.image, atlasIcon, this.atlasText.object]);

    // «Новый вид»: кольцо заряда, внутри «?» (неизвестный вид); подпись rewarded — под кругом, вне пульса
    this.discoveryGroup = new PulseGroup(this, discovery.cx, discovery.cy, 0);
    this.discovery = this.bake(centered(discovery.cx, discovery.cy, discovery.size, discovery.size), () => undefined);
    this.discoveryIcon = addIcon(this, 'question', discovery.cx, discovery.cy, discovery.iconPx);
    const badge = discoveryBadgeSpec(discovery.size);
    this.discoveryBadge = addIcon(this, 'rewarded-badge', discovery.cx + discovery.size / 2 - badge.inset, discovery.cy + discovery.size / 2 - badge.inset, badge.px);
    this.discoveryGroup.container.add([this.discovery.image, this.discoveryIcon, this.discoveryBadge]);
    // портрет: подпись по центру под кругом; ландшафт (Ф26): справа от круга, слева направо, перенос по ширине до «Тем»
    const side = discovery.labelDx !== undefined;
    this.discoveryLabel = this.text(t('ui.rewarded.discovery'), {
      x: discovery.cx + (discovery.labelDx ?? 0),
      y: discovery.cy + discovery.labelDy,
      fontSize: discovery.labelFontSize,
      color: UI_COLOR.dust,
      ...(side ? { originX: 0, align: 'left' as const, wrapWidth: discovery.labelWrap ?? 150, lineSpacing: 2 } : {}),
    });
    this.discoveryLabel.object.setVisible(false);

    this.bake(centered(themes.cx, themes.cy, themes.size, themes.size), (g) => {
      surfaceRoundRect(g, themes.cx - themes.size / 2, themes.cy - themes.size / 2, themes.size, themes.size, themes.radius);
    });
    this.icon('themes', themes.cx, themes.cy, themes.iconPx);
  }

  /** «×2»: таблетка 176×56 под звуком; значок rewarded и «Реклама ×2», при активном эффекте — «×2 m:ss». */
  private buildDouble(): void {
    const d = this.hudL.double;
    this.double = this.bake(centered(d.cx, d.cy, d.width, d.height), () => undefined);
    this.doubleBadge = addIcon(this, 'rewarded-badge', d.cx, d.cy, d.badgePx).setDepth(DEPTH.ui);
    this.doubleGem = addIcon(this, 'dust-gem', d.cx, d.cy, d.gemPx).setDepth(DEPTH.ui).setVisible(false);
    this.doubleHead = this.text('', { x: d.cx, y: d.cy, fontSize: d.fontSize, color: UI_COLOR.text });
    this.doubleText = this.text('', { x: d.cx, y: d.cy, fontSize: d.fontSize, color: UI_COLOR.text });
  }

  /** Вспышка и надпись гиперпрыжка: кадр приходит от сцены игры через session.hyperjumpFrame. */
  private buildHyperjump(): void {
    const cx = this.layout.zoneWidth / 2;
    this.arrival = this.text(this.arrivalContent, { x: cx, y: this.layout.arrivalY, fontSize: HYPERJUMP.labelFontSize, color: UI_COLOR.text, wrapWidth: 480, lineSpacing: 6 });
    this.arrival.object.setDepth(DEPTH.toast + 5).setVisible(false);
    this.arrivalCalm = this.text(this.arrivalCalmContent, { x: cx, y: this.layout.arrivalY + CALM.arrivalDy, fontSize: CALM.fontSize, color: CALM.color, wrapWidth: CALM.wrapWidth, lineSpacing: CALM.lineSpacing });
    this.arrivalCalm.object.setDepth(DEPTH.toast + 5).setVisible(false);
  }

  private buildTapHint(at: { x: number; y: number }): void {
    const h = this.hudL.tapHint;
    const group = this.add.container(0, 0).setDepth(DEPTH.hint).setVisible(false);
    const ripple = this.add.graphics();
    const tipX = at.x + h.handDx;
    const tipY = at.y + h.handDy;
    const size = h.handSizePx;
    // перчатка hand.svg одной текстурой: кончик пальца в (handTipX, handTipY) сотых бокса — в точке касания
    const k = size / 100;
    const handX = tipX - h.handTipX * k;
    const handY = tipY - h.handTipY * k;
    const hand = this.add.image(handX, handY, iconKey('hand')).setOrigin(0, 0).setDisplaySize(size, size).setDepth(DEPTH.hint);
    const label = this.text(t('ui.hint.tap'), { x: at.x, y: at.y + h.wordDy, fontSize: h.fontSize, color: UI_COLOR.text });
    const w = label.width + h.wordPaddingX * 2;
    const pill = this.bake(centered(at.x, at.y + h.wordDy, w, h.wordHeight), (g) => {
      g.fillStyle(hexToInt(UI_COLOR.surface), UI_SURFACE.alpha).fillRoundedRect(at.x - w / 2, at.y + h.wordDy - h.wordHeight / 2, w, h.wordHeight, h.wordHeight / 2);
    });
    group.add([ripple, hand, pill.image, label.object]);
    this.hint = { group, hand, handY, ripple, startMs: 0 };
  }

  /**
   * Подсказка-палец показывает на тело сцены игры, а её камера безопасную область не учитывает:
   * группа подсказки переводится из координат игры в координаты HUD (без отступов — тождественно).
   */
  private alignHint(hudView: ViewRect): void {
    const gameView = viewOf(this, this.scale.gameSize.width, this.scale.gameSize.height, { follow: true });
    const k = gameView.scale / hudView.scale;
    this.hint.group.setScale(k).setPosition(hudView.x - gameView.x * k, hudView.y - gameView.y * k);
  }

  /** Зоны нажатия поверх кнопок HUD (чип сектора и тост — без зон: не интерактивны). */
  private buildZones(): void {
    const boxes = hudButtonBoxes(this.hudL);
    const circles: ReadonlySet<HudButtonId> = new Set<HudButtonId>(['pause', 'sound', 'discovery']);
    for (const [id, box] of Object.entries(boxes) as [HudButtonId, Box][]) {
      const zone = this.add.zone(box.x, box.y, box.width, box.height).setOrigin(0, 0).setName(id);
      if (circles.has(id)) zone.setInteractive(new Phaser.Geom.Circle(box.width / 2, box.height / 2, box.width / 2), Phaser.Geom.Circle.Contains);
      else zone.setInteractive();
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.press.down(id, this.deps.session.nowMs()));
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.press.out(id));
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
        const fired = this.press.up(id, this.deps.session.nowMs());
        if (fired) this.onButton(fired);
      });
      this.zones.set(id, zone);
    }
  }

  // ---------- реакция ----------

  /** Во время гиперпрыжка и рекламы работают только пауза и звук. */
  private locked(id: HudButtonId): boolean {
    if (id === 'pause' || id === 'sound') return false;
    return this.adBusy || this.deps.session.core.status().hyperjumping;
  }

  private onButton(id: HudButtonId): void {
    if (this.locked(id)) return;
    const command = hudCommand(id, this.hud);
    if (!command) return;
    switch (command.kind) {
      case 'pause':
        this.openPause();
        break;
      case 'toggleSound':
        this.deps.session.run((core) => core.toggleSound());
        break;
      case 'openAtlas':
        if (!canOpenScreen(this)) break;
        this.openAtlas();
        break;
      case 'openThemes':
        openScreen(this, SceneKey.Themes);
        break;
      case 'openJumpOverlay':
        this.deps.session.run((core) => core.openJumpOverlay());
        break;
      case 'soonToast':
        this.toasts.push({ text: t('ui.toast.soon'), color: UI_COLOR.text });
        break;
      case 'rewarded':
        void this.watch(command.reward);
        break;
    }
  }

  /** Rewarded из HUD: игра на паузе, награда только при watched (rewarded-flow.ts). */
  private async watch(reward: Parameters<typeof watchRewarded>[2]): Promise<void> {
    if (this.adBusy) return;
    this.adBusy = true;
    this.press.cancel();
    try {
      await watchRewarded(this, this.deps, reward);
    } finally {
      this.adBusy = false;
      this.hud = this.readView();
      this.render();
    }
  }

  /** Оверлей прыжка: игра стоит, HUD виден под затемнением (jump-scene.ts). */
  private openJump(info: JumpReadyInfo): void {
    const plugin = this.scene;
    if (plugin.isActive(SceneKey.Jump)) return;
    this.press.cancel();
    plugin.pause(SceneKey.Game);
    plugin.launch(SceneKey.Jump, info);
  }

  private openAtlas(): void {
    const events = this.deps.session.run((core) => core.openAtlas());
    const showGoalLine = events.some((e) => e.type === 'AtlasOpened' && e.showGoalLine);
    openScreen(this, SceneKey.Atlas, { showGoalLine });
  }

  /** Экран поверх игры (атлас, «Темы»): HUD не рисуется и не ловит ввод. */
  setCovered(covered: boolean): void {
    this.covered = covered;
    this.press.cancel();
    this.scene.setVisible(!covered);
    this.input.enabled = !covered;
  }

  /** Пауза: стоп сцены игры (и core.tick) и экран паузы поверх. Также на скрытие вкладки. */
  openPause(): void {
    const scenes = this.scene;
    if (!scenes.isActive(SceneKey.Game) || scenes.isActive(SceneKey.Pause)) return;
    this.press.cancel();
    scenes.pause(SceneKey.Game);
    scenes.launch(SceneKey.Pause);
  }

  private onEvents(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'JumpStarted') {
        this.arrivalContent = t('ui.jump.arrival', { n: e.to, name: t(`sector.${e.to}`) });
        this.arrival.setContent(this.arrivalContent, this.view);
        // момент остановки: фраза под надписью прибытия; фраза полёта уступает место
        this.arrivalCalmContent = t(`calm.${this.deps.session.calm.moment()}`);
        this.arrivalCalm.setContent(this.arrivalCalmContent, this.view);
        this.calmLine.hide();
      }
    }
    const reaction = hudReaction(events);
    if (reaction.refresh) {
      const before = this.hud.jumpRatio;
      this.hud = this.readView();
      // звёзды варианта F — только когда заливка выросла от лопания (рост от рекламы и спад — без звёзд)
      if (!this.hud.jumpSoon && events.some((e) => e.type === 'BodyPopped') && this.hud.jumpRatio > before) this.barFx.onGrow(before, this.hud.jumpRatio);
      this.render();
    }
    for (const effect of reaction.effects) this.applyEffect(effect);
  }

  private applyEffect(effect: HudEffect): void {
    switch (effect.kind) {
      case 'toast':
        this.toasts.push(toastItem(effect.toast));
        break;
      case 'pulse':
        for (const target of effect.targets) this.pulses[target].start(this.nowMs);
        break;
      case 'pulseStop':
        for (const target of effect.targets) this.pulses[target].stop();
        break;
      case 'tapHint':
        this.hint.group.setVisible(effect.show);
        this.hint.startMs = this.nowMs;
        break;
      case 'openJumpOverlay':
        this.openJump(effect.info);
        break;
    }
  }

  private readView(): HudView {
    const { session, config } = this.deps;
    return hudView(session.core.status(), config.discovery.chargeThreshold, this.deps.ads.isRewardedAvailable());
  }

  // ---------- отрисовка состояния (только по событиям) ----------

  private render(): void {
    const view = this.view;
    const h = this.hud;
    const L = this.hudL;
    this.dustText.setContent(t('ui.price', { n: h.dust }), view);
    setIcon(this.soundIcon, h.sound ? 'sound-on' : 'sound-off');

    const b = L.jumpBar;
    this.bar.redraw((g) => {
      g.fillStyle(0xffffff, b.trackAlpha).fillRoundedRect(b.cx - b.width / 2, b.cy - b.height / 2, b.width, b.height, b.radius);
    });
    this.barFx.setState(h.jumpRatio, h.jumpFull);
    this.renderSoon(h.jumpSoon);

    const c = L.sectorChip;
    const sector = this.deps.config.sectors.find((s) => s.id === h.chip.sector);
    this.chip.redraw((g) => {
      surfaceRoundRect(g, c.x, c.y, c.width, c.height, c.height / 2);
    });
    if (sector) setEmblem(this.chipEmblem, sector.emblem);
    this.chipCheck.setVisible(h.chip.complete);
    this.chipText.setContent(t('ui.hud.sectorChip', { n: h.chip.n, k: h.chip.k }), view);
    this.chipText.setColor(h.chip.complete ? UI_COLOR.success : UI_COLOR.text, view);

    const a = L.atlas;
    this.atlasGroup.container.setVisible(h.atlas.visible);
    this.setZoneEnabled('atlas', h.atlas.visible);
    // зона полоски «до прыжка» нужна только при полной полоске (иначе перехватывает тап по телам у верхнего края)
    this.setZoneEnabled('jumpBar', h.jumpFull || h.jumpSoon);
    this.atlas.redraw((g) => {
      surfaceRoundRect(g, a.cx - a.size / 2, a.cy - a.size / 2, a.size, a.size, a.radius);
      if (h.atlas.dot) dot(g, a.cx + a.size / 2 - 8, a.cy - a.size / 2 + 8, L.dot.size, L.dot.strokePx);
    });
    this.atlasText.setContent(t('ui.hud.atlasCount', { n: h.atlas.n, m: h.atlas.m }), view);

    const s = L.discovery;
    // без доступной рекламы и без неоткрытых видов в пуле кнопка скрыта вместе с кольцом заряда: мёртвой кнопки нет
    this.discoveryGroup.container.setVisible(h.rewarded.discoveryVisible);
    this.setZoneEnabled('discovery', h.rewarded.discoveryReady);
    this.discovery.redraw((g) => {
      const r = s.size / 2 - s.ringPx / 2;
      g.fillStyle(hexToInt(UI_COLOR.surface2), UI_SURFACE.alpha).fillCircle(s.cx, s.cy, s.discPx / 2);
      g.lineStyle(s.ringPx, hexToInt(UI_COLOR.accent), CHARGE_RING.trackAlpha).strokeCircle(s.cx, s.cy, r);
      if (h.charge.ratio > 0) {
        const start = -Math.PI / 2;
        g.lineStyle(s.ringPx, hexToInt(h.charge.full ? UI_COLOR.dust : UI_COLOR.accent), 1);
        g.beginPath().arc(s.cx, s.cy, r, start, start + Math.PI * 2 * h.charge.ratio).strokePath();
      }
      if (h.rewarded.discoveryReady) {
        // значок rewarded в правом нижнем углу, за кольцом заряда: подложка, чтобы золото не слилось с кольцом
        const badge = discoveryBadgeSpec(s.size);
        g.fillStyle(hexToInt(UI_COLOR.shade), 1).fillCircle(s.cx + s.size / 2 - badge.inset, s.cy + s.size / 2 - badge.inset, badge.under);
      }
    });
    // «?» золотой при готовой награде; в покое — цвета акцента, как кольцо заряда
    paintImage(this.discoveryIcon, { fill: h.rewarded.discoveryReady ? UI_COLOR.dust : UI_COLOR.accent });
    this.discoveryBadge.setVisible(h.rewarded.discoveryReady);
    this.discoveryLabel.object.setVisible(h.rewarded.discoveryReady);
    this.renderDouble();
  }

  private renderDouble(): void {
    const h = this.hud.rewarded;
    const d = this.hudL.double;
    const visible = h.doubleOffer || h.doubleActive;
    this.double.image.setVisible(visible);
    this.doubleBadge.setVisible(h.doubleOffer);
    this.doubleGem.setVisible(visible);
    this.doubleText.object.setVisible(visible);
    this.doubleHead.object.setVisible(h.doubleOffer);
    this.setZoneEnabled('double', h.doubleOffer);
    if (!visible) return;
    const left = d.cx - d.width / 2;
    this.double.redraw((g) => {
      surfaceRoundRect(g, left, d.cy - d.height / 2, d.width, d.height, d.height / 2);
      if (!h.doubleOffer) g.lineStyle(UI_SURFACE.strokePx, hexToInt(UI_COLOR.dust), 1).strokeRoundedRect(left, d.cy - d.height / 2, d.width, d.height, d.height / 2);
    });
    if (h.doubleOffer) {
      this.layoutDoubleOffer();
    } else {
      this.doubleText.setColor(UI_COLOR.dust, this.view);
      this.setDoubleActiveText();
    }
  }

  /** Неактивное «×2»: значок + «Реклама» + иконка пыли + «×2» одной группой по центру (STYLE «UI», строка «×2»). */
  private layoutDoubleOffer(): void {
    const d = this.hudL.double;
    const { head, tail } = splitDoubleLabel(t('ui.rewarded.doubleShort'));
    this.doubleHead.setContent(head, this.view);
    this.doubleText.setContent(tail, this.view);
    this.doubleHead.setColor(UI_COLOR.text, this.view);
    this.doubleText.setColor(UI_COLOR.text, this.view);
    const l = doubleOfferLayout({ cx: d.cx, badgePx: d.badgePx, gemPx: d.gemPx, gap: d.gemGap }, head ? this.doubleHead.width : 0, this.doubleText.width);
    this.doubleBadge.setPosition(l.badge, d.cy);
    this.doubleGem.setPosition(l.gem, d.cy);
    this.doubleHead.object.setVisible(l.head !== null);
    if (l.head !== null) this.doubleHead.moveTo(l.head, d.cy, this.view);
    this.doubleText.moveTo(l.tail, d.cy, this.view);
  }

  /** Активное «×2»: иконка пыли + «×2 m:ss» одной группой по центру таблетки (STYLE «UI», строка «×2»). */
  private layoutDoubleActive(): void {
    const d = this.hudL.double;
    const group = centeredGroup(d.cx, [d.gemPx, this.doubleText.width], d.gemGap);
    const [gem, text] = group.slots;
    if (!gem || !text) return;
    this.doubleGem.setPosition(gem.center, d.cy);
    this.doubleText.moveTo(text.center, d.cy, this.view);
  }

  /** «×2 m:ss» — ключ ui.hud.doubleActive, время игровое (ядро). */
  private setDoubleActiveText(): void {
    const { doubleDust } = this.deps.session.core.status();
    this.doubleText.setContent(t('ui.hud.doubleActive', { time: formatTimer(doubleDust.remainingMs) }), this.view);
    this.layoutDoubleActive();
  }

  /** Таймер ×2 перечитывается 5 раз в секунду; ядро считает время только при tick сцены игры. */
  private updateDoubleTimer(dtMs: number): void {
    if (!this.hud.rewarded.doubleActive) return;
    this.doubleTimerMs += dtMs;
    if (this.doubleTimerMs < 200) return;
    this.doubleTimerMs = 0;
    this.setDoubleActiveText();
  }

  /** Вспышка и надпись по кадру гиперпрыжка (его пишет сцена игры). */
  private updateHyperjump(): void {
    const frame = this.deps.session.hyperjumpFrame;
    const flash = frame?.flashAlpha ?? 0;
    this.flash.setVisible(flash > 0).setAlpha(flash);
    const label = frame?.labelAlpha ?? 0;
    this.arrival.object.setVisible(label > 0).setAlpha(label);
    this.arrivalCalm.object.setVisible(label > 0).setAlpha(label * CALM.alpha);
  }

  private setZoneEnabled(id: HudButtonId, enabled: boolean): void {
    const zone = this.zones.get(id);
    if (zone?.input) zone.input.enabled = enabled;
  }

  /**
   * Спокойная фраза в полёте (model/calm-model.ts): время идёт, только пока идёт сцена игры; не во время
   * подсказки-пальца, гиперпрыжка и полёта тела «Нового вида», тост держит её только на время своего показа. Экраны поверх игры HUD
   * скрывают, пауза и оверлей игру останавливают.
   * Отсчёт — по настоящему времени кадра (loop.rawDelta), а не по сглаженной delta сцены: Phaser после
   * каждого возобновления цикла (реклама, фокус окна) 120 кадров режет delta до 1/60 с, и при fps ниже 60
   * «3 секунды без тапов» растягивались (замер Ф10а: 3 с настенных = 2 с по delta).
   */
  private updateCalm(dtMs: number): void {
    const { session, config } = this.deps;
    if (this.scene.isActive(SceneKey.Game)) {
      const blocked = this.hint.group.visible || session.hyperjumpFrame !== null || this.calmLine.visible || session.core.status().discoveryFlying;
      const realMs = Math.min(Math.max(0, this.game.loop.rawDelta), MAX_FRAME_MS);
      const n = session.calm.tick(realMs, { hasCard: this.hud.atlas.visible, blocked, toastId: this.toasts.showingId });
      if (n !== null) this.calmLine.show(t(`calm.${n}`), config.calm.showSec * 1000);
    }
    this.calmLine.update(dtMs, config.calm.fadeMs);
  }

  private updateHint(nowMs: number): void {
    if (!this.hint.group.visible) return;
    const at = this.hintAt;
    const h = this.hudL.tapHint;
    const elapsed = nowMs - this.hint.startMs;
    const dy = handOffsetY(elapsed);
    this.hint.hand.setY(this.hint.handY + dy);
    const k = rippleProgress(elapsed);
    this.hint.ripple.clear();
    this.hint.ripple.lineStyle(3, 0xffffff, 0.6 * (1 - k)).strokeCircle(at.x + h.handDx, at.y + h.handDy + dy, 18 * (1 + (HAND_HINT.rippleMaxScale - 1) * k));
  }

  private updateDevStats(dtMs: number): void {
    if (!this.devText) return;
    this.statsMs += dtMs;
    if (this.statsMs < DEV_STATS_EVERY_MS) return;
    this.statsMs = 0;
    const { stats } = this.deps;
    const fps = Math.round(this.game.loop.actualFps);
    const line = [`fps ${fps}`, `bodies ${stats.bodies}`, `particles ${stats.particles}/${stats.particlesMax}`, `tex ${stats.textures} (${(stats.textureBytes / 1048576).toFixed(1)} MB)`].join(' · ');
    // журнал [bridge-ads]: последние записи над строкой счётчиков
    this.devText.setContent([...this.deps.journal(), line].join('\n'), this.view);
  }

  private text(content: string, spec: ConstructorParameters<typeof CrispText>[2]): CrispText {
    const text = new CrispText(this, content, spec, this.view);
    text.object.setDepth(DEPTH.ui + 1);
    this.texts.push(text);
    return text;
  }
}
