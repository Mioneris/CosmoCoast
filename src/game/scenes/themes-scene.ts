// Экран «Темы» поверх игры (docs/STYLE.md, «Меню тем», «Вкладка «Музыка»»; spec «Темы», «Музыка»).
// Вкладки «Темы» / «Музыка». Экран ничего не считает: плитки и строки — по core.themeItems() / trackItems(),
// покупка и выбор — команды ядра (buyTheme, applyTheme, buyTrack, selectTrack), rewarded — через AdsPort.
// Звук — Ф8: превью — заглушка AudioPort.previewMusic (дуга загрузки 300 мс и консоль).
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Reward } from '../../core/game-core';
import type { Config, MusicTrack, Theme } from '../../data/types';
import { getLanguage, t } from '../../i18n';
import type { AdResult, AdsPort, AudioPort } from '../../services/ports';
import { THEMES_LAYOUT, type Box } from '../layout';
import { itemView, type ItemView } from '../model/shop-model';
import { closeScreen } from '../screen-flow';
import type { GameSession } from '../session';
import { SCREEN_COLOR, UI_COLOR } from '../style';
import { ContentKit } from '../view/content-kit';
import { drawButton, drawRow } from '../view/screen-art';
import { ScreenChrome } from '../view/screen-chrome';
import { ScrollArea } from '../view/scroll-area';
import { ensureThemeTile } from '../view/theme-art';
import { bodyKey as bodyTextureKey } from '../model/texture-plan';
import { rewardedToastKey } from '../model/rewarded-model';
import { outcomeOf } from '../rewarded-flow';
import { attachViewport, type ViewRect } from '../view/viewport';
import { SceneKey } from './keys';

export interface ThemesSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly themes: readonly Theme[];
  readonly tracks: readonly MusicTrack[];
  readonly ads: AdsPort;
  readonly audio: AudioPort;
}

/** Нажимаемая область контента и её действие. */
interface Hit {
  readonly box: Box;
  readonly run: () => void;
}

interface ItemWidget {
  readonly id: string;
  readonly hits: () => Hit[];
  readonly refresh: () => void;
  /** Покадровая анимация (эквалайзер, дуга превью). */
  readonly tick?: (dtMs: number) => void;
}

const T = THEMES_LAYOUT;
const EQ_BARS = 3;
const EQ_PERIOD_MS = 700;

export class ThemesScene extends Phaser.Scene {
  private chrome!: ScreenChrome;
  private themesKit!: ContentKit;
  private tracksKit!: ContentKit;
  private themesScroll!: ScrollArea;
  private tracksScroll!: ScrollArea;
  private themeWidgets: ItemWidget[] = [];
  private trackWidgets: ItemWidget[] = [];
  private tab = 0;
  private closing = false;
  private busy = false;
  private previewId: string | null = null;

  constructor(private readonly deps: ThemesSceneDeps) {
    super(SceneKey.Themes);
  }

  create(): void {
    const { session } = this.deps;
    this.closing = false;
    this.busy = false;
    this.tab = 0;
    this.previewId = null;
    this.themeWidgets = [];
    this.trackWidgets = [];
    this.chrome = new ScreenChrome(this, { session, title: t('ui.themes.title'), tabLabels: [t('ui.themes.tab.themes'), t('ui.themes.tab.music')], onButton: (id) => this.onButton(id) });
    const view = this.chrome.view;
    const rowsT = Math.ceil(this.deps.themes.length / T.tile.columns);
    const themesHeight = rowsT * T.tile.height + (rowsT - 1) * T.tile.gap;
    const tracksHeight = this.deps.tracks.length * T.track.height + (this.deps.tracks.length - 1) * T.track.gap;
    this.themesKit = new ContentKit(this, view, Math.max(themesHeight, T.area.height));
    this.tracksKit = new ContentKit(this, view, Math.max(tracksHeight, T.area.height));
    const nowMs = (): number => session.nowMs();
    this.themesScroll = new ScrollArea(this, { rect: T.area, nowMs, onTap: (x, y) => this.tapHits(this.themeWidgets, x, y) }, themesHeight, view);
    this.tracksScroll = new ScrollArea(this, { rect: T.area, nowMs, onTap: (x, y) => this.tapHits(this.trackWidgets, x, y) }, tracksHeight, view);
    this.buildThemes();
    this.buildTracks();
    for (const area of [this.themesScroll, this.tracksScroll]) {
      area.contentCamera.ignore(this.chrome.fixed);
      this.chrome.fixed.add(area.indicatorObject);
    }
    this.themesScroll.contentCamera.ignore(this.tracksKit.layer);
    this.tracksScroll.contentCamera.ignore(this.themesKit.layer);
    this.applyTab(0);

    attachViewport(this, (v) => this.onLayout(v));
    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      this.stopPreview();
    });
  }

  override update(_time: number, delta: number): void {
    this.chrome.update(delta);
    (this.tab === 0 ? this.themesScroll : this.tracksScroll).update(delta);
    if (this.tab === 1) for (const w of this.trackWidgets) w.tick?.(delta);
    // превью гаснет само (audio.musicPreviewMs считает адаптер звука) или из-за ошибки сети
    if (this.previewId !== null && this.deps.audio.previewStatus().trackId !== this.previewId) this.previewId = null;
  }

  // ---------- общее ----------

  private get core(): GameSession['core'] {
    return this.deps.session.core;
  }

  private rewardedAvailable(): boolean {
    return this.deps.ads.isRewardedAvailable();
  }

  private async watchAndGrant(reward: Reward): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      let result: AdResult;
      try {
        result = await this.deps.ads.showRewarded(reward.kind);
      } catch {
        result = 'error';
      }
      this.deps.session.armGuard();
      if (result === 'watched') this.deps.session.run((core) => core.grantRewarded(reward));
      const toastKey = rewardedToastKey(outcomeOf(result));
      if (toastKey) this.deps.session.toast(toastKey);
    } finally {
      this.busy = false;
    }
  }

  private tapHits(widgets: readonly ItemWidget[], x: number, y: number): void {
    for (const w of widgets) {
      for (const hit of w.hits()) {
        const b = hit.box;
        if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) {
          this.deps.session.uiTap();
          hit.run();
          return;
        }
      }
    }
  }

  private rewardedButton(kit: ContentKit, box: Box, caption: string | null): { objects: Phaser.GameObjects.GameObject[]; setVisible: (v: boolean) => void } {
    const bg = kit.image(`rw:${box.width}x${box.height}`, box.width, box.height, (g) => drawButton(g, box.width, box.height, false), box.x, box.y);
    const badge = kit.icon('rewarded-badge', box.x + (caption ? 28 : box.width / 2), box.y + box.height / 2, 28);
    const label = caption ? kit.text(caption, { x: box.x + 14 + 28 + 8, y: box.y + box.height / 2, fontSize: 20, color: UI_COLOR.text, originX: 0, align: 'left', wrapWidth: box.width - 14 - 28 - 8 - 10 }) : null;
    const objects: Phaser.GameObjects.GameObject[] = label ? [bg, badge, label.object] : [bg, badge];
    return { objects, setVisible: (v) => objects.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(v)) };
  }

  // ---------- темы ----------

  private buildThemes(): void {
    const kit = this.themesKit;
    const tile = T.tile;
    this.deps.themes.forEach((theme, i) => {
      const col = i % tile.columns;
      const row = Math.floor(i / tile.columns);
      const x = tile.marginX + col * (tile.width + tile.gap);
      const y = row * (tile.height + tile.gap);
      const box: Box = { x, y, width: tile.width, height: tile.height };
      const key = ensureThemeTile(this.textures, theme);
      kit.add(this.add.image(x, y, key).setOrigin(0, 0).setDisplaySize(tile.width, tile.height));
      const bodyKey = this.bodyKey();
      const body = kit.add(this.add.image(x + tile.width / 2, y + tile.bodyCy, bodyKey).setDisplaySize(tile.bodyPx, tile.bodyPx));
      const dim = kit.image('tile-dim', tile.width, tile.height - tile.footerHeight, (g) => g.fillStyle(0x05060f, 0.45).fillRoundedRect(0, 0, tile.width, tile.height - tile.footerHeight, tile.radius), x, y);
      const lock = kit.icon('lock', x + tile.width / 2, y + tile.lockY + 22, 44);
      const sel = kit.image('tile-sel', tile.width, tile.height, (g) => g.lineStyle(4, 0x7ee8ff, 1).strokeRoundedRect(2, 2, tile.width - 4, tile.height - 4, tile.radius - 2), x, y);
      kit.text(t(`theme.${theme.id}`), { x: x + tile.width / 2, y: y + tile.height - tile.footerHeight + 28, fontSize: 30, color: UI_COLOR.text });
      const status = kit.text('', { x: x + tile.width / 2 + 14, y: y + tile.height - 28, fontSize: 24, color: UI_COLOR.dust });
      const gem = kit.icon('dust-gem', x, y, 28);
      const check = kit.icon('check', x, y, 28);
      const rwBox: Box = { x: x + tile.rewarded.margin, y: y + tile.rewarded.y, width: tile.width - 2 * tile.rewarded.margin, height: tile.rewarded.height };
      const rw = this.rewardedButton(kit, rwBox, t('ui.rewarded.unlockTheme'));

      let view: ItemView = this.themeView(theme.id);
      const refresh = (): void => {
        view = this.themeView(theme.id);
        const closed = view.state === 'buy' || view.state === 'locked';
        dim.setVisible(closed);
        lock.setVisible(closed);
        body.setAlpha(closed ? 0.55 : 1);
        sel.setVisible(view.state === 'current');
        rw.setVisible(view.showRewarded);
        const showPrice = closed && view.priced;
        gem.setVisible(showPrice);
        check.setVisible(view.state === 'current');
        const word = view.state === 'current' ? t('ui.selected') : view.state === 'owned' ? t('ui.select') : t('ui.price', { n: view.price });
        status.setContent(word, kit.contentView);
        status.setColor(view.state === 'current' ? UI_COLOR.success : view.state === 'owned' ? UI_COLOR.textMuted : UI_COLOR.dust, kit.contentView);
        const width = status.width + (showPrice || view.state === 'current' ? 28 + 8 : 0);
        const left = x + tile.width / 2 - width / 2;
        const iconX = left + 14;
        gem.setPosition(iconX, y + tile.height - 28);
        check.setPosition(iconX, y + tile.height - 28);
        status.moveTo(left + (showPrice || view.state === 'current' ? 36 : 0) + status.width / 2, y + tile.height - 28, kit.contentView);
        const a = closed && !view.canAfford ? 0.5 : 1;
        status.object.setAlpha(a);
        gem.setAlpha(a);
      };
      refresh();
      this.themeWidgets.push({
        id: theme.id,
        refresh,
        hits: () => [
          ...(view.showRewarded ? [{ box: rwBox, run: () => void this.watchAndGrant({ kind: 'theme', id: theme.id }) }] : []),
          { box, run: () => this.onThemeTile(theme.id, view) },
        ],
      });
    });
  }

  private bodyKey(): string {
    const id = this.deps.config.onboarding.firstBodySpeciesId;
    const species = this.core.catalog.byId(id);
    if (!species) throw new Error(`Нет вида ${id}`);
    return bodyTextureKey(species.id, 0);
  }

  private themeView(id: string): ItemView {
    const item = this.core.themeItems().find((i) => i.id === id);
    if (!item) throw new Error(`Нет темы ${id}`);
    return itemView(item, this.core.status().dust, this.rewardedAvailable());
  }

  private onThemeTile(id: string, view: ItemView): void {
    if (view.state === 'current') return;
    if (view.state === 'owned') this.deps.session.run((core) => core.applyTheme(id));
    else if (view.showBuy && view.canAfford) this.deps.session.run((core) => core.buyTheme(id));
  }

  // ---------- музыка ----------

  private buildTracks(): void {
    const kit = this.tracksKit;
    const R = T.track;
    const lang = getLanguage();
    this.deps.tracks.forEach((track, i) => {
      const x = R.marginX;
      const y = i * (R.height + R.gap);
      const box: Box = { x, y, width: R.width, height: R.height };
      const bg = kit.image('trow', R.width, R.height, (g) => drawRow(g, R.width, R.height, R.radius, SCREEN_COLOR.cardClosed, false), x, y);
      const bgOn = kit.image('trow:on', R.width, R.height, (g) => drawRow(g, R.width, R.height, R.radius, SCREEN_COLOR.cardClosed, true), x, y);
      const cx = x + 20 + R.circle / 2;
      const cy = y + R.height / 2;
      kit.image('tcircle', R.circle, R.circle, (g) => g.fillStyle(0x232a5e, 1).fillCircle(R.circle / 2, R.circle / 2, R.circle / 2), cx - R.circle / 2, cy - R.circle / 2);
      const note = kit.icon('music-note', cx, cy, 40, { tint: UI_COLOR.accent });
      const arc = kit.add(this.add.graphics());
      const nameX = x + 20 + R.circle + 16;
      kit.text(track.name[lang], { x: nameX, y: y + 44, fontSize: R.nameSize, color: SCREEN_COLOR.trackName, originX: 0, wrapWidth: R.nameWrap, align: 'left' });
      kit.text(track.mood[lang], { x: nameX, y: y + 94, fontSize: R.moodSize, color: SCREEN_COLOR.trackMood, originX: 0 });
      const bx = x + R.width - R.button.right - R.button.width;
      const by = y + (R.height - R.button.height) / 2;
      const mainBox: Box = { x: bx, y: by, width: R.button.width, height: R.button.height };
      const accent = kit.image('btn:accent116', R.button.width, R.button.height, (g) => drawButton(g, R.button.width, R.button.height, true), bx, by);
      const surface = kit.image('btn:surface116', R.button.width, R.button.height, (g) => drawButton(g, R.button.width, R.button.height, false), bx, by);
      const label = kit.text('', { x: bx + R.button.width / 2, y: by + R.button.height / 2, fontSize: 24, color: UI_COLOR.textOnAccent });
      const gem = kit.icon('dust-gem', bx + 28, by + R.button.height / 2, 28);
      const playing = kit.text(t('ui.playing'), { x: bx + R.button.width / 2 + 12, y: by + R.button.height / 2, fontSize: 24, color: UI_COLOR.accent });
      const bars = Array.from({ length: EQ_BARS }, (_, k) => kit.add(this.add.rectangle(bx + 10 + k * 10, by + R.button.height / 2 + 14, 6, 10, 0x7ee8ff).setOrigin(0.5, 1)));
      const rwBox: Box = { x: bx - 8 - R.rewardedButton.width, y: by, width: R.rewardedButton.width, height: R.rewardedButton.height };
      const rw = this.rewardedButton(kit, rwBox, null);
      let view: ItemView = this.trackView(track.id);
      let eqMs = 0;
      let spinMs = 0;

      const refresh = (): void => {
        view = this.trackView(track.id);
        const cur = view.state === 'current';
        const owned = view.state === 'owned';
        const closed = !cur && !owned;
        bg.setVisible(!cur);
        bgOn.setVisible(cur);
        accent.setVisible(owned);
        surface.setVisible(closed && view.priced);
        gem.setVisible(closed && view.priced);
        label.object.setVisible(owned || (closed && view.priced));
        label.setContent(owned ? t('ui.select') : t('ui.price', { n: view.price }), kit.contentView);
        label.setColor(owned ? UI_COLOR.textOnAccent : UI_COLOR.text, kit.contentView);
        label.moveTo(bx + R.button.width / 2 + (closed ? 14 : 0), by + R.button.height / 2, kit.contentView);
        const dimmed = closed && !view.canAfford ? 0.5 : 1;
        surface.setAlpha(dimmed);
        gem.setAlpha(dimmed);
        label.object.setAlpha(dimmed);
        playing.object.setVisible(cur);
        for (const b of bars) b.setVisible(cur);
        rw.setVisible(closed && view.showRewarded);
        note.setVisible(!this.previewLoading(track.id));
      };
      const tick = (dt: number): void => {
        if (view.state === 'current') {
          eqMs += dt;
          bars.forEach((b, k) => b.setSize(6, 8 + 20 * Math.abs(Math.sin((Math.PI * (eqMs + k * 230)) / EQ_PERIOD_MS))));
        }
        arc.clear();
        const loading = this.previewLoading(track.id);
        note.setVisible(!loading);
        if (loading) {
          spinMs += dt;
          const a = (spinMs / 600) * Math.PI * 2;
          arc.lineStyle(4, 0x7ee8ff, 1).beginPath().arc(cx, cy, 16, a, a + Math.PI * 1.3).strokePath();
        }
      };
      refresh();
      this.trackWidgets.push({
        id: track.id,
        refresh,
        tick,
        hits: () => [
          ...(view.state !== 'current' && view.state !== 'owned' && view.showRewarded ? [{ box: rwBox, run: () => void this.watchAndGrant({ kind: 'track', id: track.id }) }] : []),
          { box: mainBox, run: () => this.onTrackButton(track.id, view) },
          { box, run: () => this.onTrackRow(track.id, view) },
        ],
      });
    });
  }

  private trackView(id: string): ItemView {
    const item = this.core.trackItems().find((i) => i.id === id);
    if (!item) throw new Error(`Нет трека ${id}`);
    return itemView(item, this.core.status().dust, this.rewardedAvailable());
  }

  private onTrackButton(id: string, view: ItemView): void {
    if (view.state === 'owned') this.deps.session.run((core) => core.selectTrack(id));
    else if (view.state === 'buy' && view.canAfford) this.deps.session.run((core) => core.buyTrack(id));
  }

  /** Тап по строке (не по кнопке): купленный трек применяется сразу, закрытый — превью (повторный тап — стоп). */
  private onTrackRow(id: string, view: ItemView): void {
    if (view.state === 'owned') {
      this.deps.session.run((core) => core.selectTrack(id));
    } else if (view.state === 'buy' || view.state === 'locked') {
      if (this.previewId === id) this.stopPreview();
      else this.startPreview(id);
    }
  }

  /** Файл превью ещё буферизуется: на строке вместо ноты вращается дуга (по реальной готовности). */
  private previewLoading(id: string): boolean {
    const status = this.deps.audio.previewStatus();
    return status.trackId === id && status.state === 'loading';
  }

  private startPreview(id: string): void {
    this.previewId = id;
    this.deps.audio.previewMusic(id);
  }

  private stopPreview(): void {
    if (this.previewId === null) return;
    this.previewId = null;
    this.deps.audio.stopPreview();
  }

  // ---------- ввод и события ----------

  private onButton(id: string): void {
    if (this.closing) return;
    if (id === 'close') {
      this.closing = true;
      this.stopPreview();
      void closeScreen(this, this.deps, 'themes');
    } else if (id === 'tab0' || id === 'tab1') {
      this.applyTab(id === 'tab0' ? 0 : 1);
    }
  }

  private applyTab(tab: number): void {
    if (tab === 0) this.stopPreview();
    this.tab = tab;
    this.chrome.setTab(tab);
    this.themesKit.layer.setVisible(tab === 0);
    this.tracksKit.layer.setVisible(tab === 1);
    this.themesScroll.setActive(tab === 0);
    this.tracksScroll.setActive(tab === 1);
    this.refreshAll();
  }

  private refreshAll(): void {
    for (const w of this.themeWidgets) w.refresh();
    for (const w of this.trackWidgets) w.refresh();
  }

  private onEvents(events: readonly GameEvent[]): void {
    const relevant = events.some((e) => ['ThemeChanged', 'ThemeUnlocked', 'TrackChanged', 'TrackUnlocked', 'DustChanged'].includes(e.type));
    if (relevant) this.refreshAll();
  }

  private onLayout(view: ViewRect): void {
    this.chrome.layout(view);
    this.themesKit?.layout(view);
    this.tracksKit?.layout(view);
    this.themesScroll?.fit(view);
    this.tracksScroll?.fit(view);
  }
}

