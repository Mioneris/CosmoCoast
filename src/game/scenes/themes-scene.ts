// Экран «Темы» поверх игры (docs/STYLE.md, «Меню тем», «Экран «Темы»»; spec «Темы», «Экраны без подвисания»).
// С Ф14 без вкладок: плитки тем сразу под шапкой (музыка переехала в атлас). Экран ничего не считает: плитки — по
// core.themeItems(), покупка и выбор — команды ядра (buyTheme, applyTheme), rewarded — через RewardedGrant.
// Сцена создаётся один раз и строится в фоне порциями (warmStep): закрытие усыпляет её, открытие только обновляет данные.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config, Theme } from '../../data/types';
import { t } from '../../i18n';
import type { AdsPort } from '../../services/ports';
import type { Box } from '../layout';
import { itemView, type ItemView } from '../model/shop-model';
import { bodyKey as bodyTextureKey } from '../model/texture-plan';
import { WarmupQueue } from '../model/warmup-queue';
import { RewardedGrant } from '../rewarded-grant';
import { closeScreen } from '../screen-flow';
import { themeTilePos, themeTilesHeight, type ScreenLayout } from '../screen-layout';
import type { GameSession } from '../session';
import { UI_COLOR } from '../style';
import { ContentKit } from '../view/content-kit';
import { rewardedButton } from '../view/rewarded-button';
import { ScreenChrome } from '../view/screen-chrome';
import { ScrollArea } from '../view/scroll-area';
import { ensureThemeTile } from '../view/theme-art';
import { attachViewport, type ViewRect } from '../view/viewport';
import { SceneKey } from './keys';

export interface ThemesSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly themes: readonly Theme[];
  readonly ads: AdsPort;
}

/** Нажимаемая область контента и её действие. */
interface Hit {
  readonly box: Box;
  readonly run: () => void;
}

interface TileWidget {
  readonly id: string;
  readonly hits: () => Hit[];
  readonly refresh: () => void;
  /** Плитка на новом месте раскладки (поворот, число колонок): тот же набор объектов. */
  readonly place: () => void;
}

export class ThemesScene extends Phaser.Scene {
  private chrome!: ScreenChrome;
  private kit!: ContentKit;
  private scroll!: ScrollArea;
  private tiles: TileWidget[] = [];
  private closing = false;
  private hidden = true;
  private view!: ViewRect;
  /** Вид, под который экран нарисован; отличается от `view` — пока экран спал, окно изменилось. */
  private appliedView: ViewRect | null = null;
  private readonly warm = new WarmupQueue();
  private created = false;
  private readonly rewarded: RewardedGrant;
  private launchWarm = false;

  constructor(private readonly deps: ThemesSceneDeps) {
    super(SceneKey.Themes);
    this.rewarded = new RewardedGrant(deps.session, deps.ads);
  }

  init(data?: { warm?: boolean }): void {
    this.launchWarm = data?.warm === true;
  }

  create(): void {
    attachViewport(this, (v) => this.onLayout(v), { follow: true });
    this.deps.session.subscribe((events) => this.onEvents(events));
    this.events.on(Phaser.Scenes.Events.WAKE, () => this.show());
    this.events.on(Phaser.Scenes.Events.SLEEP, () => this.hide());
    this.queueBuild();
    this.created = true;
    if (!this.launchWarm) this.show();
  }

  override update(_time: number, delta: number): void {
    if (this.hidden || this.warm.remaining > 0) return;
    this.chrome.update(delta);
    this.scroll.update(delta);
  }

  // ---------- сборка по частям (прогрев) ----------

  warmStep(budgetMs: number, nowMs: () => number): boolean {
    if (!this.created) return false;
    this.warm.run(budgetMs, nowMs);
    return this.warm.done;
  }

  get isBuilt(): boolean {
    return this.created && this.warm.done;
  }

  /** Раскладка экрана под текущий вид (её держит каркас; меняется в applyLayout). */
  private get sl(): ScreenLayout {
    return this.chrome.sl;
  }

  private get tilesHeight(): number {
    return themeTilesHeight(this.deps.themes.length, this.sl.themes.tile);
  }

  private queueBuild(): void {
    const { session } = this.deps;
    this.warm.add('themes:chrome', () => {
      this.chrome = new ScreenChrome(this, { session, title: t('ui.themes.title'), tabLabels: [], screen: 'themes', onButton: (id) => this.onButton(id) }, this.view);
      if (this.hidden) this.chrome.detach();
    });
    this.warm.add('themes:scroll', () => {
      const height = this.tilesHeight;
      const { area } = this.sl.themes;
      this.kit = new ContentKit(this, this.chrome.view, Math.max(height, area.height));
      this.scroll = new ScrollArea(this, { rect: area, nowMs: () => session.nowMs(), onTap: (x, y) => this.tapHits(x, y) }, height, this.chrome.view);
      this.chrome.fixed.add(this.scroll.indicatorObject);
      this.scroll.contentCamera.ignore(this.chrome.fixed);
    });
    this.deps.themes.forEach((theme, i) => this.warm.add('themes:tile', () => this.tiles.push(this.buildTile(theme, i))));
    // всё построено по виду каркаса; ушло ли окно дальше, пока шла сборка, решит show()
    this.warm.add('themes:wire', () => {
      this.appliedView = this.chrome.view;
    });
  }

  private show(): void {
    this.warm.flush();
    this.hidden = false;
    this.closing = false;
    this.chrome.attach();
    if (this.view !== this.appliedView) this.applyLayout(this.view);
    this.scroll.setContentHeight(this.tilesHeight, true);
    this.refreshAll();
  }

  private hide(): void {
    this.hidden = true;
    if (this.warm.done) this.chrome.detach();
  }

  // ---------- плитки ----------

  private tapHits(x: number, y: number): void {
    for (const w of this.tiles) {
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

  private buildTile(theme: Theme, index: number): TileWidget {
    const { kit } = this;
    const L0 = this.sl.themes.tile;
    const p0 = themeTilePos(index, L0);
    let tile = L0;
    let x = p0.x;
    let y = p0.y;
    const tileKey = (): string => ensureThemeTile(this.textures, theme, tile);
    const bg = kit.add(this.add.image(x, y, tileKey()).setOrigin(0, 0).setDisplaySize(tile.width, tile.height));
    const body = kit.add(this.add.image(x + tile.width / 2, y + tile.bodyCy, this.bodyKey()).setDisplaySize(tile.bodyPx, tile.bodyPx));
    const drawDim = (w: number, h: number, r: number) => (g: Phaser.GameObjects.Graphics): void => void g.fillStyle(0x05060f, 0.45).fillRoundedRect(0, 0, w, h - tile.footerHeight, r);
    const drawSel = (w: number, h: number, r: number) => (g: Phaser.GameObjects.Graphics): void => void g.lineStyle(4, 0x7ee8ff, 1).strokeRoundedRect(2, 2, w - 4, h - 4, r - 2);
    const dim = kit.image('tile-dim', tile.width, tile.height - tile.footerHeight, (g) => g.fillStyle(0x05060f, 0.45).fillRoundedRect(0, 0, tile.width, tile.height - tile.footerHeight, tile.radius), x, y);
    const lock = kit.icon('lock', x + tile.width / 2, y + tile.lockY + 22, 44);
    const sel = kit.image('tile-sel', tile.width, tile.height, (g) => g.lineStyle(4, 0x7ee8ff, 1).strokeRoundedRect(2, 2, tile.width - 4, tile.height - 4, tile.radius - 2), x, y);
    const nameText = kit.text(t(`theme.${theme.id}`), { x: x + tile.width / 2, y: y + tile.height - tile.footerHeight + tile.nameDy, fontSize: tile.nameSize, color: UI_COLOR.text });
    const status = kit.text('', { x: x + tile.width / 2 + 14, y: y + tile.height - tile.statusDy, fontSize: tile.statusSize, color: UI_COLOR.dust });
    const gem = kit.icon('dust-gem', x, y, 28);
    const check = kit.icon('check', x, y, 28);
    const rwBoxOf = (): Box => ({ x: x + tile.rewarded.margin, y: y + tile.rewarded.y, width: tile.width - 2 * tile.rewarded.margin, height: tile.rewarded.height });
    let rwBox = rwBoxOf();
    const rw = rewardedButton(kit, rwBox, t('ui.rewarded.unlockTheme'));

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
      status.reconfigure({ fontSize: tile.statusSize }, kit.contentView);
      status.setContent(word, kit.contentView);
      status.setColor(view.state === 'current' ? UI_COLOR.success : view.state === 'owned' ? UI_COLOR.textMuted : UI_COLOR.dust, kit.contentView);
      const width = status.width + (showPrice || view.state === 'current' ? 28 + 8 : 0);
      const left = x + tile.width / 2 - width / 2;
      const iconX = left + 14;
      const cy = y + tile.height - tile.statusDy;
      gem.setPosition(iconX, cy);
      check.setPosition(iconX, cy);
      status.moveTo(left + (showPrice || view.state === 'current' ? 36 : 0) + status.width / 2, cy, kit.contentView);
      const a = closed && !view.canAfford ? 0.5 : 1;
      status.object.setAlpha(a);
      gem.setAlpha(a);
    };
    const place = (): void => {
      tile = this.sl.themes.tile;
      const p = themeTilePos(index, tile);
      x = p.x;
      y = p.y;
      const pad = 4;
      bg.setTexture(tileKey()).setPosition(x, y).setDisplaySize(tile.width, tile.height);
      body.setPosition(x + tile.width / 2, y + tile.bodyCy).setDisplaySize(tile.bodyPx, tile.bodyPx);
      kit.textures.resize('tile-dim', tile.width, tile.height - tile.footerHeight, drawDim(tile.width, tile.height, tile.radius));
      kit.textures.resize('tile-sel', tile.width, tile.height, drawSel(tile.width, tile.height, tile.radius));
      dim.setPosition(x - pad, y - pad).setDisplaySize(tile.width + pad * 2, tile.height - tile.footerHeight + pad * 2);
      sel.setPosition(x - pad, y - pad).setDisplaySize(tile.width + pad * 2, tile.height + pad * 2);
      lock.setPosition(x + tile.width / 2, y + tile.lockY + 22);
      nameText.reconfigure({ x: x + tile.width / 2, y: y + tile.height - tile.footerHeight + tile.nameDy, fontSize: tile.nameSize }, kit.contentView);
      rwBox = rwBoxOf();
      rw.place(rwBox);
      refresh();
    };
    refresh();
    return {
      id: theme.id,
      refresh,
      place,
      hits: () => [
        ...(view.showRewarded ? [{ box: rwBox, run: () => void this.rewarded.watchAndGrant({ kind: 'theme', id: theme.id }) }] : []),
        { box: { x, y, width: tile.width, height: tile.height }, run: () => this.onThemeTile(theme.id, view) },
      ],
    };
  }

  private bodyKey(): string {
    const id = this.deps.config.onboarding.firstBodySpeciesId;
    const species = this.deps.session.core.catalog.byId(id);
    if (!species) throw new Error(`Нет вида ${id}`);
    return bodyTextureKey(species.id, 0);
  }

  private themeView(id: string): ItemView {
    const { core } = this.deps.session;
    const item = core.themeItems().find((i) => i.id === id);
    if (!item) throw new Error(`Нет темы ${id}`);
    return itemView(item, core.status().dust, this.rewarded.isAvailable());
  }

  private onThemeTile(id: string, view: ItemView): void {
    if (view.state === 'current') return;
    if (view.state === 'owned') this.deps.session.run((core) => core.applyTheme(id));
    else if (view.showBuy && view.canAfford) this.deps.session.run((core) => core.buyTheme(id));
  }

  // ---------- ввод и события ----------

  private onButton(id: string): void {
    if (this.closing || this.hidden) return;
    if (id === 'close') {
      this.closing = true;
      void closeScreen(this, this.deps, 'themes');
    }
  }

  private refreshAll(): void {
    for (const w of this.tiles) w.refresh();
  }

  private onEvents(events: readonly GameEvent[]): void {
    if (this.hidden || !this.warm.done) return;
    if (events.some((e) => ['ThemeChanged', 'ThemeUnlocked', 'DustChanged'].includes(e.type))) this.refreshAll();
  }

  private onLayout(view: ViewRect): void {
    this.view = view;
    if (this.hidden || !this.warm.done) return;
    this.applyLayout(view);
  }

  private applyLayout(view: ViewRect): void {
    this.appliedView = view;
    this.chrome.layout(view);
    this.kit.layout(view);
    this.scroll.setRect(this.sl.themes.area, view);
    for (const tile of this.tiles) tile.place();
    this.scroll.setContentHeight(this.tilesHeight, false);
  }
}
