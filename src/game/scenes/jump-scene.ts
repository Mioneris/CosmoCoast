// Оверлей прыжка (docs/STYLE.md, «Оверлей прыжка»; spec «Прыжок»): затемнение, карточка 440×540 с эмблемой-
// плейсхолдером, «Прыжок в сектор N», название, «Поехали!», «Реклама: Редкая находка» и «×».
// Игра на время оверлея стоит. Экран ничего не решает: «Поехали!» → core.startJump → по InterstitialGate
// AdsPort.showInterstitial → закрытие (гиперпрыжок идёт в сцене игры); «×» → core.dismissJumpOverlay;
// «Редкая находка» → rewarded → core.grantRewarded (rewarded-flow.ts).
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config } from '../../data/types';
import { t } from '../../i18n';
import type { AdsPort } from '../../services/ports';
import { centered, layoutFor, type JumpLayout } from '../layout';
import { easeOutCubic } from '../model/anim';
import type { ButtonPress } from '../model/button-press';
import { hexToInt } from '../model/color';
import { jumpOverlayView, type JumpOverlayView, type JumpReadyInfo } from '../model/jump-overlay-model';
import { watchRewarded } from '../rewarded-flow';
import type { GameSession } from '../session';
import { JUMP_OVERLAY, UI_COLOR, UI_SURFACE } from '../style';
import { Baked } from '../view/baked';
import { addZoneButton } from '../view/button-zone';
import { CrispText } from '../view/crisp-text';
import { ToastLayer } from '../view/toast-layer';
import { surfaceCircle } from '../view/hud-widgets';
import { addEmblem, addIcon } from '../view/icons';
import { attachViewport, viewOf, type ViewRect } from '../view/viewport';
import { SceneKey } from './keys';

type JumpButton = 'go' | 'rare' | 'close';

export interface JumpSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly ads: AdsPort;
}

const CARD_FILL = '#1B1F4A';
/** Тост поверх карточки оверлея. */
const TOAST_DEPTH = 100;

export class JumpScene extends Phaser.Scene {
  private info!: JumpReadyInfo;
  private view!: ViewRect;
  private model!: JumpOverlayView;
  private press!: ButtonPress<JumpButton>;
  private art!: Baked;
  private rareText!: CrispText;
  private rareZone!: Phaser.GameObjects.Zone;
  private group!: Phaser.GameObjects.Container;
  private readonly texts: CrispText[] = [];
  private busy = false;
  private ageMs = 0;
  /** Тосты оверлея (ui.toast.adFailed при сбое «Редкой находки»): поверх затемнения, в стиле HUD-тоста. */
  private toasts!: ToastLayer;

  constructor(private readonly deps: JumpSceneDeps) {
    super(SceneKey.Jump);
  }

  init(info: JumpReadyInfo): void {
    this.info = info;
  }

  /** Геометрия текущей раскладки (Ф26): портретная карточка 440×540 или ландшафтная двухколоночная. */
  private L!: JumpLayout;
  private layoutKey = '';
  private rareShown = false;
  /** Долгоживущие объекты (затемнение, тосты): перекладка их не пересоздаёт. */
  private keep = new Set<Phaser.GameObjects.GameObject>();

  create(): void {
    const { session, ads } = this.deps;
    this.busy = false;
    this.ageMs = 0;
    this.layoutKey = '';
    this.press = session.buttonPress<JumpButton>();
    this.model = jumpOverlayView(this.info, ads.isRewardedAvailable());
    this.rareShown = this.model.showRareFind;
    this.view = viewOf(this, this.scale.gameSize.width, this.scale.gameSize.height, { follow: true });
    this.setLayout(this.view);
    // оверлей только что появился: палец, лопнувший последнее тело, не нажмёт «Поехали!» (Допущение, Ф6)
    session.armGuard();

    const dim = this.add.rectangle(0, 0, 1, 1, hexToInt(JUMP_OVERLAY.dim.color), JUMP_OVERLAY.dim.alpha).setOrigin(0, 0).setInteractive();
    this.build();
    this.input.on(Phaser.Input.Events.POINTER_UP, (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.every((o) => o.name !== 'go' && o.name !== 'rare' && o.name !== 'close')) this.press.cancel();
    });

    this.toasts = new ToastLayer(this, this.view, TOAST_DEPTH);
    this.keep = new Set<Phaser.GameObjects.GameObject>([dim, ...this.toasts.objects]);
    attachViewport(
      this,
      (v) => {
        this.view = v;
        if (this.layoutKey !== `${v.orientation}:${v.zoneWidth}`) this.relayout(v);
        dim.setPosition(v.x, v.y).setSize(v.width, v.height);
        dim.input?.hitArea.setTo(0, 0, v.width, v.height);
        this.art.bake(v);
        for (const text of this.texts) text.layout(v);
        this.toasts.layout(v);
      },
      { follow: true },
    );
    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, session.onToast((key, params) => this.toasts.push({ text: t(key, params), color: UI_COLOR.text })));
    this.applyAppear();
  }

  private setLayout(v: ViewRect): void {
    this.layoutKey = `${v.orientation}:${v.zoneWidth}`;
    this.L = layoutFor(v.orientation, v.zoneWidth).jump;
  }

  /** Карточка, тексты и кнопки текущей раскладки. */
  private build(): void {
    const { session } = this.deps;
    this.texts.length = 0;
    this.titleText = undefined;
    this.rareVisible = false;
    this.group = this.add.container(0, 0);

    const card = centered(this.L.card.cx, this.L.card.cy, this.L.card.width, this.L.card.height);
    this.art = new Baked(this, card, (g) => this.drawArt(g), this.view);
    this.group.add(this.art.image);

    const sector = this.deps.config.sectors.find((s) => s.id === this.model.target);
    this.group.add(addEmblem(this, sector?.emblem ?? '', this.L.emblem.cx ?? this.L.card.cx, this.L.emblem.cy, this.L.emblem.size));
    this.addTitle(t('ui.jump.title', { name: t(`sector.${this.model.target}`) }));
    if (this.model.need) this.addNeedLine(this.model.need.sector, this.model.need.n);
    if (this.model.price !== null) this.addBuyLabel(this.model.price);
    else this.text(t('ui.jump.go'), this.L.go.cx, this.L.go.cy, this.L.go.fontSize, UI_COLOR.textOnAccent);
    // подпись «Редкой находки» сдвинута вправо на ширину значка; значок рисует art
    this.rareText = this.text(t('ui.rewarded.rareFind'), this.L.rare.cx + this.L.rare.badgePx / 2 + 4, this.L.rare.cy, this.L.rare.fontSize, UI_COLOR.accent);
    // значок + подпись должны уместиться в контур с полем по краям
    const rareMax = this.L.rare.width - this.L.rare.badgePx - 4 - 2 * this.L.rare.padX;
    if (this.rareText.width > rareMax) {
      const size = Math.floor(this.L.rare.fontSize * (rareMax / this.rareText.width));
      this.dropText(this.rareText);
      this.rareText = this.text(t('ui.rewarded.rareFind'), this.L.rare.cx + this.L.rare.badgePx / 2 + 4, this.L.rare.cy, size, UI_COLOR.accent);
    }
    this.rareText.object.setVisible(this.rareShown);

    this.group.add(addIcon(this, 'close', this.L.close.cx, this.L.close.cy, this.L.close.iconPx));
    this.rareBadge = addIcon(this, 'rewarded-badge', this.L.rare.cx, this.L.rare.cy, this.L.rare.badgePx).setVisible(this.rareShown);
    this.group.add(this.rareBadge);
    const deps = { press: this.press, nowMs: () => session.nowMs(), onFire: (id: JumpButton) => this.onButton(id) };
    addZoneButton(this, deps, 'go', centered(this.L.go.cx, this.L.go.cy, this.L.go.width, this.L.go.height));
    this.rareZone = addZoneButton(this, deps, 'rare', centered(this.L.rare.cx, this.L.rare.cy, this.L.rare.width, this.L.rare.height));
    this.setRareVisible(this.rareShown);
    addZoneButton(this, deps, 'close', centered(this.L.close.cx, this.L.close.cy, this.L.close.zone, this.L.close.zone), true);
  }

  /** Смена раскладки (Ф26): карточка пересобирается на месте, затемнение, тосты, «занято» и видимость «Редкой находки» остаются. */
  private relayout(v: ViewRect): void {
    this.art.destroy();
    for (const child of [...this.children.list]) if (!this.keep.has(child)) child.destroy();
    this.press.cancel();
    this.setLayout(v);
    this.build();
  }

  /** «Купить и лететь» + dust-gem + цена: одна группа по центру кнопки (STYLE, оверлей прыжка). */
  private addBuyLabel(price: number, fontSize: number = this.L.go.fontSize): void {
    const { buy: B, go } = this.L;
    const label = this.text(t('ui.jump.buyGo'), 0, go.cy, fontSize, UI_COLOR.textOnAccent);
    const value = this.text(t('ui.price', { n: price }), 0, go.cy, fontSize, UI_COLOR.textOnAccent);
    const total = label.width + B.gap + B.gemPx + B.gemGap + value.width;
    const max = go.width - 2 * B.padX;
    if (total > max && fontSize > 12) {
      // группа шире кнопки с полем: пересобрать мельче, чтобы буквы не упирались в край
      this.dropText(label);
      this.dropText(value);
      this.addBuyLabel(price, Math.floor(fontSize * (max / total)));
      return;
    }
    let x = go.cx - total / 2;
    label.moveTo(x + label.width / 2, go.cy, this.view);
    x += label.width + B.gap;
    this.group.add(addIcon(this, 'dust-gem', x + B.gemPx / 2, go.cy, B.gemPx));
    x += B.gemPx + B.gemGap;
    value.moveTo(x + value.width / 2, go.cy, this.view);
  }

  /** «До «Название» ещё N»: иконка dust-gem стоит перед числом, остальное — части строки локали вокруг {n}. */
  private addNeedLine(sector: number, n: number, fontSize: number = this.L.need.fontSize): void {
    const N = { ...this.L.need, fontSize };
    const mark = '\u0001';
    const [pre = '', post = ''] = t('ui.jump.need', { name: t(`sector.${sector}`), n: mark }).split(mark);
    const color = UI_COLOR.textMuted;
    const a = pre ? this.text(pre, 0, N.cy, N.fontSize, color) : null;
    const num = this.text(String(n), 0, N.cy, N.fontSize, color);
    const b = post ? this.text(post, 0, N.cy, N.fontSize, color) : null;
    const total = (a?.width ?? 0) + N.gemPx + N.gap + num.width + (b?.width ?? 0);
    if (total > this.L.textMaxWidth && fontSize > 12) {
      // не влезло в карточку — пересобрать строку мельче
      for (const part of [a, num, b]) if (part) this.dropText(part);
      this.addNeedLine(sector, n, Math.floor(fontSize * (this.L.textMaxWidth / total)));
      return;
    }
    let x = (this.L.need.cx ?? this.L.card.cx) - total / 2;
    if (a) {
      a.moveTo(x + a.width / 2, N.cy, this.view);
      x += a.width;
    }
    this.group.add(addIcon(this, 'dust-gem', x + N.gemPx / 2, N.cy, N.gemPx));
    x += N.gemPx + N.gap;
    num.moveTo(x + num.width / 2, N.cy, this.view);
    x += num.width;
    b?.moveTo(x + b.width / 2, N.cy, this.view);
  }

  /**
   * Заголовок «Прыжок в сектор «Название»» (STYLE, «Оверлей прыжка»): L, ширина ≤ title.maxWidth, перенос в
   * 2 строки по центру; если и так не влезает — размер M.
   */
  private addTitle(content: string): void {
    const T = this.L.title;
    for (const fontSize of [T.fontSize, T.fallbackFontSize]) {
      const text = new CrispText(this, content, { x: T.cx ?? this.L.card.cx, y: T.cy, fontSize, color: UI_COLOR.text, wrapWidth: T.maxWidth, lineSpacing: Math.round(fontSize * T.lineSpacing) }, this.view);
      const lines = text.object.getWrappedText().length;
      if ((lines <= T.maxLines && text.width <= T.maxWidth) || fontSize === T.fallbackFontSize) {
        this.group.add(text.object);
        this.texts.push(text);
        this.titleText = text;
        text.moveTo(T.cx ?? this.L.card.cx, lines > 1 ? T.cyTwoLines : T.cy, this.view);
        return;
      }
      text.object.destroy();
    }
  }

  private dropText(text: CrispText): void {
    this.texts.splice(this.texts.indexOf(text), 1);
    text.object.destroy();
  }

  override update(_time: number, delta: number): void {
    this.ageMs += delta;
    this.toasts.update(delta);
    this.applyAppear();
  }

  /** Появление: scale .9→1 и fade за 200 мс вокруг центра карточки. */
  private applyAppear(): void {
    const k = easeOutCubic(Math.min(1, this.ageMs / JUMP_OVERLAY.appearMs));
    const s = JUMP_OVERLAY.appearScaleFrom + (1 - JUMP_OVERLAY.appearScaleFrom) * k;
    this.group.setScale(s).setPosition(this.L.card.cx * (1 - s), this.L.card.cy * (1 - s)).setAlpha(k);
  }

  private text(content: string, x: number, y: number, fontSize: number, color: string): CrispText {
    const text = new CrispText(this, content, { x, y, fontSize, color }, this.view);
    this.group.add(text.object);
    this.texts.push(text);
    return text;
  }

  private drawArt(g: Phaser.GameObjects.Graphics): void {
    const c = this.L.card;
    g.fillStyle(hexToInt(CARD_FILL), 1).fillRoundedRect(c.cx - c.width / 2, c.cy - c.height / 2, c.width, c.height, c.radius);
    g.lineStyle(UI_SURFACE.strokePx, 0xffffff, UI_SURFACE.strokeAlpha).strokeRoundedRect(c.cx - c.width / 2, c.cy - c.height / 2, c.width, c.height, c.radius);
    const go = this.L.go;
    g.fillStyle(hexToInt(UI_COLOR.accent), 1).fillRoundedRect(go.cx - go.width / 2, go.cy - go.height / 2, go.width, go.height, go.height / 2);
    g.lineStyle(UI_SURFACE.strokePx, 0xffffff, UI_SURFACE.strokeAlpha).strokeRoundedRect(go.cx - go.width / 2, go.cy - go.height / 2, go.width, go.height, go.height / 2);
    if (this.rareVisible) {
      const r = this.L.rare;
      g.lineStyle(r.strokePx, hexToInt(UI_COLOR.accent), 1).strokeRoundedRect(r.cx - r.width / 2 + r.strokePx / 2, r.cy - r.height / 2 + r.strokePx / 2, r.width - r.strokePx, r.height - r.strokePx, r.height / 2);
      const textW = this.rareText ? this.rareText.width : 0;
      this.rareBadge.setPosition(r.cx - textW / 2 - r.badgePx / 2 - 4, r.cy);
    }
    surfaceCircle(g, this.L.close.cx, this.L.close.cy, this.L.close.size / 2);
  }

  /** Заголовок оверлея (для проверки размера в e2e). */
  titleText?: CrispText;
  private rareVisible = false;
  private rareBadge!: Phaser.GameObjects.Image;

  private setRareVisible(visible: boolean): void {
    this.rareVisible = visible;
    this.rareShown = visible;
    this.rareText.object.setVisible(visible);
    this.rareBadge.setVisible(visible);
    if (this.rareZone.input) this.rareZone.input.enabled = visible;
    this.art.redraw();
  }

  // ---------- ввод ----------

  private onButton(id: JumpButton): void {
    if (this.busy) return;
    if (id === 'go') void this.go();
    else if (id === 'rare') void this.rareFind();
    else this.dismiss();
  }

  /** «×»: прыжок отложен, полоска пульсирует (HUD по JumpOverlayClosed), игра идёт дальше. */
  private dismiss(): void {
    this.deps.session.run((core) => core.dismissJumpOverlay());
    this.finish();
  }

  /** «Лететь» / «Купить и лететь»: команда ядра, по InterstitialGate — реклама, потом закрытие; гиперпрыжок идёт в сцене игры. */
  private async go(): Promise<void> {
    this.busy = true;
    const { session, ads } = this.deps;
    const events = session.run((core) => core.startJump());
    if (!events.some((e) => e.type === 'JumpStarted')) {
      this.busy = false;
      return;
    }
    const gate = events.find((e) => e.type === 'InterstitialGate');
    if (gate?.type === 'InterstitialGate' && gate.call) {
      try {
        await ads.showInterstitial(gate.placement);
      } catch {
        // реклама не показалась — прыжок не страдает
      }
    }
    this.finish();
  }

  private async rareFind(): Promise<void> {
    this.busy = true;
    try {
      await watchRewarded(this, this.deps, { kind: 'rareFind' });
    } finally {
      this.busy = false;
    }
  }

  private finish(): void {
    this.deps.session.armGuard();
    this.scene.resume(SceneKey.Game);
    this.scene.stop();
  }

  private onEvents(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type !== 'RareFindArmed') continue;
      this.setRareVisible(false);
      // тост поверх затемнения: куда лететь за находкой (spec «Награда заметна и гарантирована», п. 1)
      this.deps.session.toast('ui.toast.rareArmed', { sector: t(`sector.${e.sector}`) });
    }
  }
}
