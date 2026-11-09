// HUD поверх сцены игры (docs/STYLE.md, «UI»; позиции — game/layout.ts). Показывает status() ядра
// (model/hud-model.ts) и разовые эффекты по событиям: тосты, пульс подсказок, палец tapHint.
// Кнопки срабатывают по отпусканию на той же кнопке (model/button-press.ts) и глушатся InputGuard.
// Атлас и «Темы» открывают экраны (screen-flow.ts); сверхновая и полная полоска — заглушки Ф6: пишут в консоль.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config } from '../../data/types';
import { t } from '../../i18n';
import type { AdsPort, AudioPort } from '../../services/ports';
import { DEPTH, HUD_LAYOUT, ZONE, centered, dustGemCenter, hudButtonBoxes, type Box } from '../layout';
import { handOffsetY, pulseScale, rippleProgress } from '../model/anim';
import { ButtonPress } from '../model/button-press';
import { hexToInt } from '../model/color';
import { hudCommand, hudReaction, hudView, type HudButtonId, type HudEffect, type HudView, type PulseTarget } from '../model/hud-model';
import { ToastQueue } from '../model/toast-queue';
import type { PerfStats } from '../perf-stats';
import type { GameSession } from '../session';
import { CHARGE_RING, HAND_HINT, TOAST, UI_COLOR, UI_SURFACE } from '../style';
import { Baked } from '../view/baked';
import { CrispText } from '../view/crisp-text';
import {
  dot,
  emblemPlaceholder,
  iconAtlas,
  iconCheck,
  iconDustGem,
  iconHand,
  iconPause,
  iconSound,
  iconSupernova,
  iconThemes,
  surfaceCircle,
  surfaceRoundRect,
} from '../view/hud-widgets';
import { attachViewport, visibleWorld, type ViewRect } from '../view/viewport';
import { canOpenScreen, openScreen, type Coverable } from '../screen-flow';
import { SceneKey } from './keys';

type ToastItem = { readonly text: string; readonly color: string };

/** Счётчик fps обновляется 4 раза в секунду. */
const DEV_STATS_EVERY_MS = 250;

export interface HudSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly audio: AudioPort;
  readonly ads: AdsPort;
  readonly stats: PerfStats;
  /** Dev ?fps=1. */
  readonly showFps: boolean;
}

/** Группа, которая пульсирует вокруг своего центра: дети рисуются в мировых координатах зоны. */
class PulseGroup {
  readonly container: Phaser.GameObjects.Container;
  private startMs: number | null = null;

  constructor(
    scene: Phaser.Scene,
    private readonly cx: number,
    private readonly cy: number,
    private readonly count: number,
  ) {
    this.container = scene.add.container(0, 0).setDepth(DEPTH.ui);
  }

  start(nowMs: number): void {
    this.startMs = nowMs;
  }

  stop(): void {
    this.startMs = null;
  }

  /** extra — постоянный пульс (полный заряд сверхновой). */
  update(nowMs: number, extra = 1): void {
    const s = (this.startMs === null ? 1 : pulseScale(nowMs - this.startMs, this.count)) * extra;
    this.container.setScale(s).setPosition(this.cx * (1 - s), this.cy * (1 - s));
  }
}

export class HudScene extends Phaser.Scene implements Coverable {
  private view!: ViewRect;
  private hud!: HudView;
  private press!: ButtonPress<HudButtonId>;
  private readonly texts: CrispText[] = [];
  private readonly baked: Baked[] = [];
  private toasts!: ToastQueue<ToastItem>;
  private nowMs = 0;
  private statsMs = 0;

  private dustText!: CrispText;
  private soundButton!: Baked;
  private bar!: Baked;
  private chip!: Baked;
  private chipText!: CrispText;
  private atlas!: Baked;
  private atlasText!: CrispText;
  private atlasGroup!: PulseGroup;
  private supernova!: Baked;
  private supernovaGroup!: PulseGroup;
  private pulses!: Record<PulseTarget, PulseGroup>;
  private toastBg!: Baked;
  private toastText!: CrispText;
  private toastShown: ToastItem | null = null;
  private hint!: { group: Phaser.GameObjects.Container; hand: Baked; ripple: Phaser.GameObjects.Graphics; startMs: number };
  private devText: CrispText | null = null;
  private readonly zones = new Map<HudButtonId, Phaser.GameObjects.Zone>();

  constructor(private readonly deps: HudSceneDeps) {
    super(SceneKey.Hud);
  }

  /** Под указателем есть кнопка HUD (зона нажатия). Чип сектора и тосты не интерактивны. */
  hitsPointer(pointer: Phaser.Input.Pointer): boolean {
    return this.sys.isActive() && this.input.hitTestPointer(pointer).length > 0;
  }

  create(): void {
    const { session, config } = this.deps;
    this.texts.length = 0;
    this.baked.length = 0;
    this.zones.clear();
    this.toastShown = null;
    this.press = new ButtonPress<HudButtonId>(session.guard);
    this.toasts = new ToastQueue<ToastItem>(TOAST);
    this.hud = this.readView();
    this.view = visibleWorld(this.scale.gameSize.width, this.scale.gameSize.height);

    this.buildTop();
    this.buildBar();
    this.buildChip();
    this.buildBottom();
    this.buildToast();
    this.buildTapHint(config.onboarding.firstBody);
    const d = HUD_LAYOUT.devFps;
    if (this.deps.showFps) this.devText = this.text('', { x: d.x, y: d.y, fontSize: d.fontSize, color: UI_COLOR.textMuted, originX: 0, originY: 1 });
    this.buildZones();
    this.render();

    attachViewport(this, (v) => {
      this.view = v;
      for (const b of this.baked) b.bake(v);
      for (const text of this.texts) text.layout(v);
    });
    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.input.on(Phaser.Input.Events.POINTER_UP, (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) this.press.cancel();
    });
    this.game.events.on(Phaser.Core.Events.HIDDEN, this.openPause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.HIDDEN, this.openPause, this));
  }

  override update(_time: number, delta: number): void {
    this.nowMs += delta;
    const now = this.nowMs;
    for (const p of Object.values(this.pulses)) p.update(now);
    const full = this.hud.charge.full;
    this.supernovaGroup.update(now, full ? 1 + CHARGE_RING.fullPulse * Math.abs(Math.sin((Math.PI * now) / CHARGE_RING.fullPeriodMs)) : 1);
    this.updateToast(delta);
    this.updateHint(now);
    this.updateDevStats(delta);
  }

  // ---------- построение ----------

  private bake(box: Box, draw: (g: Phaser.GameObjects.Graphics) => void, depth: number = DEPTH.ui): Baked {
    const b = new Baked(this, box, draw, this.view);
    b.image.setDepth(depth);
    this.baked.push(b);
    return b;
  }

  private buildTop(): void {
    const { dust, pause, sound } = HUD_LAYOUT;
    const gem = dustGemCenter();
    this.bake({ x: 0, y: dust.cy - dust.height / 2, width: ZONE.width, height: dust.height }, (g) => {
      surfaceRoundRect(g, dust.cx - dust.width / 2, dust.cy - dust.height / 2, dust.width, dust.height, dust.height / 2);
      iconDustGem(g, gem.x, gem.y, dust.gemPx);
      surfaceCircle(g, pause.cx, pause.cy, pause.size / 2);
      iconPause(g, pause.cx, pause.cy, pause.iconPx);
      surfaceCircle(g, sound.cx, sound.cy, sound.size / 2);
    });
    const textLeft = gem.x + dust.gemPx / 2 + dust.gap;
    const textRight = dust.cx + dust.width / 2 - dust.height / 2;
    this.dustText = this.text('', { x: (textLeft + textRight) / 2, y: dust.cy, fontSize: dust.fontSize, color: UI_COLOR.text });
    this.soundButton = this.bake(centered(sound.cx, sound.cy, sound.size, sound.size), () => undefined, DEPTH.ui + 1);
  }

  private buildBar(): void {
    const b = HUD_LAYOUT.jumpBar;
    const group = new PulseGroup(this, b.cx, b.cy, this.deps.config.onboarding.hints.pulseCount);
    this.bar = this.bake(centered(b.cx, b.cy, b.width, b.height), () => undefined);
    group.container.add(this.bar.image);
    this.pulses = { jumpBar: group } as Record<PulseTarget, PulseGroup>;
  }

  private buildChip(): void {
    const c = HUD_LAYOUT.sectorChip;
    const group = new PulseGroup(this, c.x + c.width / 2, c.y + c.height / 2, this.deps.config.onboarding.hints.pulseCount);
    this.chip = this.bake({ x: c.x, y: c.y, width: c.width, height: c.height }, () => undefined);
    const textX = c.x + c.padding + c.emblemPx + c.padding / 2;
    this.chipText = this.text('', { x: textX, y: c.y + c.height / 2, fontSize: c.fontSize, color: UI_COLOR.text, originX: 0 });
    group.container.add([this.chip.image, this.chipText.object]);
    this.pulses.sectorChip = group;
  }

  private buildBottom(): void {
    const { atlas, supernova, themes, dot: d } = HUD_LAYOUT;
    // «Атлас» пульсирует до первого открытия атласа (STYLE «UI»), а не pulseCount раз
    this.atlasGroup = new PulseGroup(this, atlas.cx, atlas.cy, Number.POSITIVE_INFINITY);
    this.pulses.atlas = this.atlasGroup;
    this.atlas = this.bake(centered(atlas.cx, atlas.cy, atlas.size + d.size, atlas.size + d.size), () => undefined);
    this.atlasText = this.text('', { x: atlas.cx, y: atlas.cy + 34, fontSize: atlas.fontSize, color: UI_COLOR.text });
    this.atlasGroup.container.add([this.atlas.image, this.atlasText.object]);

    this.supernovaGroup = new PulseGroup(this, supernova.cx, supernova.cy, 0);
    this.supernova = this.bake(centered(supernova.cx, supernova.cy, supernova.size, supernova.size), () => undefined);
    this.supernovaGroup.container.add(this.supernova.image);

    this.bake(centered(themes.cx, themes.cy, themes.size, themes.size), (g) => {
      surfaceRoundRect(g, themes.cx - themes.size / 2, themes.cy - themes.size / 2, themes.size, themes.size, themes.radius);
      iconThemes(g, themes.cx, themes.cy, themes.iconPx);
    });
  }

  private buildToast(): void {
    const t0 = HUD_LAYOUT.toast;
    this.toastBg = this.bake(centered(t0.cx, t0.cy, t0.maxWidth, t0.height), () => undefined, DEPTH.toast);
    this.toastBg.image.setVisible(false);
    this.toastText = this.text('', { x: t0.cx, y: t0.cy, fontSize: t0.fontSize, color: UI_COLOR.text });
    this.toastText.object.setDepth(DEPTH.toast + 1).setVisible(false);
  }

  private buildTapHint(at: { x: number; y: number }): void {
    const h = HUD_LAYOUT.tapHint;
    const group = this.add.container(0, 0).setDepth(DEPTH.hint).setVisible(false);
    const ripple = this.add.graphics();
    const tipX = at.x + h.handDx;
    const tipY = at.y + h.handDy;
    const size = HAND_HINT.sizePx;
    const hand = this.bake({ x: tipX - size * 0.12, y: tipY - size * 0.05, width: size * 0.62, height: size * 0.95 }, (g) => iconHand(g, size, tipX, tipY), DEPTH.hint);
    const label = this.text(t('ui.hint.tap'), { x: at.x, y: at.y + h.wordDy, fontSize: h.fontSize, color: UI_COLOR.text });
    const w = label.width + h.wordPaddingX * 2;
    const pill = this.bake(centered(at.x, at.y + h.wordDy, w, h.wordHeight), (g) => {
      g.fillStyle(hexToInt(UI_COLOR.surface), UI_SURFACE.alpha).fillRoundedRect(at.x - w / 2, at.y + h.wordDy - h.wordHeight / 2, w, h.wordHeight, h.wordHeight / 2);
    });
    group.add([ripple, hand.image, pill.image, label.object]);
    this.hint = { group, hand, ripple, startMs: 0 };
  }

  /** Зоны нажатия поверх кнопок HUD (чип сектора и тост — без зон: не интерактивны). */
  private buildZones(): void {
    const boxes = hudButtonBoxes();
    const circles: ReadonlySet<HudButtonId> = new Set<HudButtonId>(['pause', 'sound', 'supernova']);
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

  private onButton(id: HudButtonId): void {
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
      case 'stub':
        console.info(`[stub] ${command.what}: экран появится в Ф6 (rewarded: ${String(this.deps.ads.isRewardedAvailable())})`);
        break;
    }
  }

  private openAtlas(): void {
    const events = this.deps.session.run((core) => core.openAtlas());
    const showGoalLine = events.some((e) => e.type === 'AtlasOpened' && e.showGoalLine);
    openScreen(this, SceneKey.Atlas, { showGoalLine });
  }

  /** Экран поверх игры (атлас, «Темы»): HUD не рисуется и не ловит ввод. */
  setCovered(covered: boolean): void {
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
    for (const e of events) if (e.type === 'SoundChanged') this.deps.audio.setMuted(!e.on);
    const reaction = hudReaction(events);
    if (reaction.refresh) {
      this.hud = this.readView();
      this.render();
    }
    for (const effect of reaction.effects) this.applyEffect(effect);
  }

  private applyEffect(effect: HudEffect): void {
    switch (effect.kind) {
      case 'toast':
        this.toasts.push(
          effect.toast.type === 'newCard'
            ? { text: t('ui.toast.newCard', { name: t(`species.${effect.toast.speciesId}`) }), color: UI_COLOR.text }
            : { text: t('ui.toast.atlasComplete'), color: UI_COLOR.success },
        );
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
      case 'stub':
        console.info(`[stub] ${effect.what}: оверлей прыжка появится в Ф6`);
        break;
    }
  }

  private readView(): HudView {
    const { session, config } = this.deps;
    return hudView(session.core.status(), config.jump.progressTarget, config.supernova.chargeThreshold);
  }

  // ---------- отрисовка состояния (только по событиям) ----------

  private render(): void {
    const view = this.view;
    const h = this.hud;
    const L = HUD_LAYOUT;
    this.dustText.setContent(t('ui.price', { n: h.dust }), view);
    this.soundButton.redraw((g) => iconSound(g, L.sound.cx, L.sound.cy, L.sound.iconPx, h.sound));

    const b = L.jumpBar;
    this.bar.redraw((g) => {
      g.fillStyle(0xffffff, b.trackAlpha).fillRoundedRect(b.cx - b.width / 2, b.cy - b.height / 2, b.width, b.height, b.radius);
      const w = b.width * h.jumpRatio;
      if (w > 0) g.fillStyle(hexToInt(UI_COLOR.accent), 1).fillRoundedRect(b.cx - b.width / 2, b.cy - b.height / 2, Math.max(w, b.height), b.height, b.radius);
    });

    const c = L.sectorChip;
    const sector = this.deps.config.sectors.find((s) => s.id === h.chip.sector);
    this.chip.redraw((g) => {
      surfaceRoundRect(g, c.x, c.y, c.width, c.height, c.height / 2);
      emblemPlaceholder(g, c.x + c.padding + c.emblemPx / 2, c.y + c.height / 2, c.emblemPx, sector?.nebula?.colors[0] ?? UI_COLOR.accent);
      if (h.chip.complete) iconCheck(g, c.x + c.width - c.padding - c.checkPx / 2, c.y + c.height / 2, c.checkPx, UI_COLOR.success);
    });
    this.chipText.setContent(t('ui.hud.sectorChip', { n: h.chip.n, k: h.chip.k }), view);
    this.chipText.setColor(h.chip.complete ? UI_COLOR.success : UI_COLOR.text, view);

    const a = L.atlas;
    this.atlasGroup.container.setVisible(h.atlas.visible);
    this.setZoneEnabled('atlas', h.atlas.visible);
    // зона полоски «до прыжка» нужна только при полной полоске (иначе перехватывает тап по телам у верхнего края)
    this.setZoneEnabled('jumpBar', h.jumpFull);
    this.atlas.redraw((g) => {
      surfaceRoundRect(g, a.cx - a.size / 2, a.cy - a.size / 2, a.size, a.size, a.radius);
      iconAtlas(g, a.cx, a.cy - 14, a.iconPx);
      if (h.atlas.dot) dot(g, a.cx + a.size / 2 - 8, a.cy - a.size / 2 + 8, L.dot.size, L.dot.strokePx);
    });
    this.atlasText.setContent(t('ui.hud.atlasCount', { n: h.atlas.n, m: h.atlas.m }), view);

    const s = L.supernova;
    this.supernova.redraw((g) => {
      const r = s.size / 2 - s.ringPx / 2;
      g.fillStyle(hexToInt(UI_COLOR.surface2), UI_SURFACE.alpha).fillCircle(s.cx, s.cy, s.discPx / 2);
      g.lineStyle(s.ringPx, hexToInt(UI_COLOR.accent), CHARGE_RING.trackAlpha).strokeCircle(s.cx, s.cy, r);
      if (h.charge.ratio > 0) {
        const start = -Math.PI / 2;
        g.lineStyle(s.ringPx, hexToInt(h.charge.full ? UI_COLOR.dust : UI_COLOR.accent), 1);
        g.beginPath().arc(s.cx, s.cy, r, start, start + Math.PI * 2 * h.charge.ratio).strokePath();
      }
      iconSupernova(g, s.cx, s.cy, s.iconPx, h.charge.full ? UI_COLOR.dust : UI_COLOR.accent);
    });
  }

  private setZoneEnabled(id: HudButtonId, enabled: boolean): void {
    const zone = this.zones.get(id);
    if (zone?.input) zone.input.enabled = enabled;
  }

  private updateToast(dtMs: number): void {
    const view = this.view;
    const frame = this.toasts.tick(dtMs);
    this.toastBg.image.setVisible(frame !== null);
    this.toastText.object.setVisible(frame !== null);
    if (!frame) {
      this.toastShown = null;
      return;
    }
    const t0 = HUD_LAYOUT.toast;
    if (this.toastShown !== frame.item) {
      // новый тост: текст и таблетка по ширине текста перерисовываются один раз
      this.toastShown = frame.item;
      this.toastText.setColor(frame.item.color, view);
      this.toastText.setContent(frame.item.text, view);
      this.toastText.moveTo(t0.cx, t0.cy, view);
      const w = Math.min(t0.maxWidth, this.toastText.width + t0.paddingX * 2);
      this.toastBg.redraw((g) => surfaceRoundRect(g, t0.cx - w / 2, t0.cy - t0.height / 2, w, t0.height, t0.height / 2));
    }
    // въезд сверху: двигается вся пара (без перерисовки), до места — с привязкой к пикселю
    const dy = -Math.round((1 - frame.enter) * TOAST.enterFromPx);
    const alpha = frame.alpha * Math.min(1, frame.enter * 2);
    this.toastBg.image.setDisplayOrigin(0, -dy * view.scale).setAlpha(alpha);
    this.toastText.object.setDisplayOrigin(0, -dy * view.scale).setAlpha(alpha);
  }

  private updateHint(nowMs: number): void {
    if (!this.hint.group.visible) return;
    const at = this.deps.config.onboarding.firstBody;
    const h = HUD_LAYOUT.tapHint;
    const elapsed = nowMs - this.hint.startMs;
    const dy = handOffsetY(elapsed);
    this.hint.hand.image.setDisplayOrigin(0, -dy * this.view.scale);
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
    const line = [`fps ${fps}`, `bodies ${stats.bodies}`, `particles ${stats.particles}/${stats.particlesMax}`].join(' · ');
    this.devText.setContent(line, this.view);
  }

  private text(content: string, spec: ConstructorParameters<typeof CrispText>[2]): CrispText {
    const text = new CrispText(this, content, spec, this.view);
    text.object.setDepth(DEPTH.ui + 1);
    this.texts.push(text);
    return text;
  }
}
