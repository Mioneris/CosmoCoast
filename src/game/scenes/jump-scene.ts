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
import { JUMP_LAYOUT, centered } from '../layout';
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
import { attachViewport, visibleWorld, type ViewRect } from '../view/viewport';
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
const L = JUMP_LAYOUT;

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

  create(): void {
    const { session, ads } = this.deps;
    this.busy = false;
    this.ageMs = 0;
    this.texts.length = 0;
    this.press = session.buttonPress<JumpButton>();
    this.model = jumpOverlayView(this.info, ads.isRewardedAvailable());
    this.view = visibleWorld(this.scale.gameSize.width, this.scale.gameSize.height);
    // оверлей только что появился: палец, лопнувший последнее тело, не нажмёт «Поехали!» (Допущение, Ф6)
    session.armGuard();

    const dim = this.add.rectangle(0, 0, 1, 1, hexToInt(JUMP_OVERLAY.dim.color), JUMP_OVERLAY.dim.alpha).setOrigin(0, 0).setInteractive();
    this.group = this.add.container(0, 0);

    const card = centered(L.card.cx, L.card.cy, L.card.width, L.card.height);
    this.art = new Baked(this, card, (g) => this.drawArt(g), this.view);
    this.group.add(this.art.image);

    const sector = this.deps.config.sectors.find((s) => s.id === this.model.target);
    this.group.add(addEmblem(this, sector?.emblem ?? '', L.card.cx, L.emblem.cy, L.emblem.size));
    this.addTitle(t('ui.jump.title', { name: t(`sector.${this.model.target}`) }));
    if (this.model.need) this.addNeedLine(this.model.need.sector, this.model.need.n);
    if (this.model.price !== null) this.addBuyLabel(this.model.price);
    else this.text(t('ui.jump.go'), L.go.cx, L.go.cy, L.go.fontSize, UI_COLOR.textOnAccent);
    // подпись «Редкой находки» сдвинута вправо на ширину значка; значок рисует art
    this.rareText = this.text(t('ui.rewarded.rareFind'), L.rare.cx + L.rare.badgePx / 2 + 4, L.rare.cy, L.rare.fontSize, UI_COLOR.accent);
    // значок + подпись должны уместиться в контур с полем по краям
    const rareMax = L.rare.width - L.rare.badgePx - 4 - 2 * L.rare.padX;
    if (this.rareText.width > rareMax) {
      const size = Math.floor(L.rare.fontSize * (rareMax / this.rareText.width));
      this.dropText(this.rareText);
      this.rareText = this.text(t('ui.rewarded.rareFind'), L.rare.cx + L.rare.badgePx / 2 + 4, L.rare.cy, size, UI_COLOR.accent);
    }
    this.rareText.object.setVisible(this.model.showRareFind);

    this.group.add(addIcon(this, 'close', L.close.cx, L.close.cy, L.close.iconPx));
    this.rareBadge = addIcon(this, 'rewarded-badge', L.rare.cx, L.rare.cy, L.rare.badgePx).setVisible(this.model.showRareFind);
    this.group.add(this.rareBadge);
    const deps = { press: this.press, nowMs: () => session.nowMs(), onFire: (id: JumpButton) => this.onButton(id) };
    addZoneButton(this, deps, 'go', centered(L.go.cx, L.go.cy, L.go.width, L.go.height));
    this.rareZone = addZoneButton(this, deps, 'rare', centered(L.rare.cx, L.rare.cy, L.rare.width, L.rare.height));
    this.setRareVisible(this.model.showRareFind);
    addZoneButton(this, deps, 'close', centered(L.close.cx, L.close.cy, L.close.zone, L.close.zone), true);
    this.input.on(Phaser.Input.Events.POINTER_UP, (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.every((o) => o.name !== 'go' && o.name !== 'rare' && o.name !== 'close')) this.press.cancel();
    });

    this.toasts = new ToastLayer(this, this.view, TOAST_DEPTH);
    attachViewport(this, (v) => {
      this.view = v;
      dim.setPosition(v.x, v.y).setSize(v.width, v.height);
      dim.input?.hitArea.setTo(0, 0, v.width, v.height);
      this.art.bake(v);
      for (const text of this.texts) text.layout(v);
      this.toasts.layout(v);
    });
    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, session.onToast((key, params) => this.toasts.push({ text: t(key, params), color: UI_COLOR.text })));
    this.applyAppear();
  }

  /** «Купить и лететь» + dust-gem + цена: одна группа по центру кнопки (STYLE, оверлей прыжка). */
  private addBuyLabel(price: number, fontSize: number = L.go.fontSize): void {
    const { buy: B, go } = L;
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
  private addNeedLine(sector: number, n: number, fontSize: number = L.need.fontSize): void {
    const N = { ...L.need, fontSize };
    const mark = '\u0001';
    const [pre = '', post = ''] = t('ui.jump.need', { name: t(`sector.${sector}`), n: mark }).split(mark);
    const color = UI_COLOR.textMuted;
    const a = pre ? this.text(pre, 0, N.cy, N.fontSize, color) : null;
    const num = this.text(String(n), 0, N.cy, N.fontSize, color);
    const b = post ? this.text(post, 0, N.cy, N.fontSize, color) : null;
    const total = (a?.width ?? 0) + N.gemPx + N.gap + num.width + (b?.width ?? 0);
    if (total > L.textMaxWidth && fontSize > 12) {
      // не влезло в карточку — пересобрать строку мельче
      for (const part of [a, num, b]) if (part) this.dropText(part);
      this.addNeedLine(sector, n, Math.floor(fontSize * (L.textMaxWidth / total)));
      return;
    }
    let x = L.card.cx - total / 2;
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
    const T = L.title;
    for (const fontSize of [T.fontSize, T.fallbackFontSize]) {
      const text = new CrispText(this, content, { x: L.card.cx, y: T.cy, fontSize, color: UI_COLOR.text, wrapWidth: T.maxWidth, lineSpacing: Math.round(fontSize * T.lineSpacing) }, this.view);
      const lines = text.object.getWrappedText().length;
      if ((lines <= T.maxLines && text.width <= T.maxWidth) || fontSize === T.fallbackFontSize) {
        this.group.add(text.object);
        this.texts.push(text);
        this.titleText = text;
        text.moveTo(L.card.cx, lines > 1 ? T.cyTwoLines : T.cy, this.view);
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
    this.group.setScale(s).setPosition(L.card.cx * (1 - s), L.card.cy * (1 - s)).setAlpha(k);
  }

  private text(content: string, x: number, y: number, fontSize: number, color: string): CrispText {
    const text = new CrispText(this, content, { x, y, fontSize, color }, this.view);
    this.group.add(text.object);
    this.texts.push(text);
    return text;
  }

  private drawArt(g: Phaser.GameObjects.Graphics): void {
    const c = L.card;
    g.fillStyle(hexToInt(CARD_FILL), 1).fillRoundedRect(c.cx - c.width / 2, c.cy - c.height / 2, c.width, c.height, c.radius);
    g.lineStyle(UI_SURFACE.strokePx, 0xffffff, UI_SURFACE.strokeAlpha).strokeRoundedRect(c.cx - c.width / 2, c.cy - c.height / 2, c.width, c.height, c.radius);
    const go = L.go;
    g.fillStyle(hexToInt(UI_COLOR.accent), 1).fillRoundedRect(go.cx - go.width / 2, go.cy - go.height / 2, go.width, go.height, go.height / 2);
    g.lineStyle(UI_SURFACE.strokePx, 0xffffff, UI_SURFACE.strokeAlpha).strokeRoundedRect(go.cx - go.width / 2, go.cy - go.height / 2, go.width, go.height, go.height / 2);
    if (this.rareVisible) {
      const r = L.rare;
      g.lineStyle(r.strokePx, hexToInt(UI_COLOR.accent), 1).strokeRoundedRect(r.cx - r.width / 2 + r.strokePx / 2, r.cy - r.height / 2 + r.strokePx / 2, r.width - r.strokePx, r.height - r.strokePx, r.height / 2);
      const textW = this.rareText ? this.rareText.width : 0;
      this.rareBadge.setPosition(r.cx - textW / 2 - r.badgePx / 2 - 4, r.cy);
    }
    surfaceCircle(g, L.close.cx, L.close.cy, L.close.size / 2);
  }

  /** Заголовок оверлея (для проверки размера в e2e). */
  titleText?: CrispText;
  private rareVisible = false;
  private rareBadge!: Phaser.GameObjects.Image;

  private setRareVisible(visible: boolean): void {
    this.rareVisible = visible;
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
