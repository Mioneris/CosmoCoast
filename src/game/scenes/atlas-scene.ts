// Атлас поверх игры (docs/STYLE.md, «Атлас»; spec «Экраны и флоу», «Экраны без подвисания»). Игра на паузе, HUD спрятан.
// Три вкладки: «Карточки» (чипы + ленивая сетка), «Сектора» (карта галактики), «Музыка» (список треков).
// Экран ничего не считает: карточки, счётчики, строки секторов и треки приходят из ядра (status, snapshot, unseenIds, sectorRows,
// trackItems), покупка — core.buySector / buyTrack, «просмотрено» — core.markCardSeen, закрытие — core.closeAtlas.
// Сцена создаётся один раз: в фоне после game_ready её по частям строит ScreenWarmup (warmStep), закрытие её усыпляет,
// открытие (WAKE) только обновляет данные. Подписки на сессию и viewport вешаются один раз.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config, MusicTrack, Species } from '../../data/types';
import { t } from '../../i18n';
import type { AdsPort, AudioPort } from '../../services/ports';
import type { Box } from '../layout';
import { atlasTotals, cardViews, chipViews, FILTERS, type AtlasData, type CardView, type FilterId } from '../model/atlas-model';
import { edgeAlpha } from '../model/scroll-model';
import { cellPos, gridContentHeight, visibleIndices } from '../model/grid-model';
import { musicDot } from '../model/shop-model';
import { WarmupQueue } from '../model/warmup-queue';
import { RewardedGrant } from '../rewarded-grant';
import { screenLayoutFor, type ScreenLayout } from '../screen-layout';
import { closeScreen } from '../screen-flow';
import type { GameSession } from '../session';
import { CARD_SEEN_DWELL_MS, UI_COLOR } from '../style';
import { AtlasCard } from '../view/atlas-card';
import { ContentKit } from '../view/content-kit';
import { addIcon, kindIconName, paintImage } from '../view/icons';
import type { TextureStore } from '../textures/texture-store';
import { GalaxyMap, type PlateAction } from '../view/galaxy-map';
import { MusicList, trackListHeight, type MusicGeometry } from '../view/music-list';
import { ScreenChrome } from '../view/screen-chrome';
import { ScrollArea } from '../view/scroll-area';
import { attachViewport, type ViewRect } from '../view/viewport';
import type { CrispText } from '../view/crisp-text';
import { SceneKey } from './keys';

export interface AtlasSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly ads: AdsPort;
  readonly audio: AudioPort;
  readonly store: TextureStore;
  readonly tracks: readonly MusicTrack[];
}

/** Данные запуска и пробуждения сцены. */
export interface AtlasShowData {
  readonly showGoalLine?: boolean;
  /** Фоновое создание после game_ready: сцена строится и сразу засыпает. */
  readonly warm?: boolean;
}

interface ChipWidget {
  readonly id: FilterId;
  box: Box;
  readonly baked: ReturnType<ScreenChrome['bake']>;
  /** Иконка типа (type-*), у «Все» нет. */
  readonly icon: Phaser.GameObjects.Image | null;
  readonly text: CrispText;
  readonly zone: Phaser.GameObjects.Zone;
  /** Что нарисовано сейчас («активен|NEW»): та же картинка не перепекается. */
  paint: string;
}

type TabIndex = 0 | 1 | 2;

/** Карточек про запас сверх видимых: ряд, въезжающий при прокрутке. */
const SPARE_CARDS = 3;
const POOL_CHUNK = 4;

export class AtlasScene extends Phaser.Scene {
  private chrome!: ScreenChrome;
  private cardsKit!: ContentKit;
  private sectorsKit!: ContentKit;
  private musicKit: ContentKit | null = null;
  private cardsScroll!: ScrollArea;
  private sectorsScroll!: ScrollArea;
  private musicScroll: ScrollArea | null = null;
  private music: MusicList | null = null;
  private chips: ChipWidget[] = [];
  private pool: AtlasCard[] = [];
  private active = new Map<number, AtlasCard>();
  private cards: CardView[] = [];
  private speciesById = new Map<string, Species>();
  private filter: FilterId = 'all';
  private tab: TabIndex = 0;
  private newIds = new Set<string>();
  private dwell = new Map<string, number>();
  private galaxy!: GalaxyMap;
  private showGoalLine = false;
  private closing = false;
  /** Экран спрятан (спит или ещё не показан): события и кадры не обрабатываются. */
  private hidden = true;
  private view!: ViewRect;
  /** Раскладка экрана под текущий вид (её держит каркас; меняется в applyLayout). */
  private get sl(): ScreenLayout {
    return this.chrome.sl;
  }
  /** Вид, под который экран нарисован; отличается от `view` — пока экран спал, окно изменилось. */
  private appliedView: ViewRect | null = null;
  private launchData: AtlasShowData | undefined;
  private readonly warm = new WarmupQueue();
  private created = false;
  private readonly rewarded: RewardedGrant;

  constructor(private readonly deps: AtlasSceneDeps) {
    super(SceneKey.Atlas);
    this.rewarded = new RewardedGrant(deps.session, deps.ads);
  }

  init(data?: AtlasShowData): void {
    this.launchData = data;
  }

  create(): void {
    const { session } = this.deps;
    this.speciesById = new Map(session.core.catalog.all.map((s) => [s.id, s]));
    // подписки — один раз на всю жизнь сцены (она не разбирается при закрытии)
    attachViewport(this, (v) => this.onLayout(v), { follow: true });
    session.subscribe((events) => this.onEvents(events));
    this.events.on(Phaser.Scenes.Events.WAKE, (_sys: unknown, data?: AtlasShowData) => this.show(data));
    this.events.on(Phaser.Scenes.Events.SLEEP, () => this.hide());
    this.queueBuild();
    this.created = true;
    if (!this.launchData?.warm) this.show(this.launchData);
  }

  override update(_time: number, delta: number): void {
    if (this.hidden || this.warm.remaining > 0) return;
    this.chrome.update(delta);
    if (this.tab === 1) {
      this.galaxy.update(delta);
      this.sectorsScroll.update(delta);
    } else if (this.tab === 2) {
      const moved = this.musicScroll?.update(delta) ?? false;
      if (moved && this.musicScroll) this.music?.ensureRows(this.musicScroll.offset);
      this.music?.tick(delta);
    } else {
      const moved = this.cardsScroll.update(delta);
      if (moved) this.syncCards();
      for (const card of this.active.values()) if (card.isWaiting) card.sync();
      this.trackSeen(delta);
    }
  }

  // ---------- сборка по частям (прогрев) ----------

  /** Один вызов прогрева: шаги в пределах бюджета. Возвращает true, когда сцена собрана целиком. */
  warmStep(budgetMs: number, nowMs: () => number): boolean {
    if (!this.created) return false;
    this.warm.run(budgetMs, nowMs);
    return this.warm.done;
  }

  get isBuilt(): boolean {
    return this.created && this.warm.done;
  }

  /** Шаги сборки, по очереди: шапка и вкладки, чипы, сетка карточек, карта галактики. */
  private queueBuild(): void {
    const { session } = this.deps;
    this.warm.add('atlas:chrome', () => {
      this.chrome = new ScreenChrome(
        this,
        {
          session,
          title: t('ui.atlas.title'),
          tabLabels: [t('ui.atlas.tab.cards'), t('ui.atlas.tab.sectors'), t('ui.atlas.tab.music')],
          screen: 'atlas',
          onButton: (id) => this.onButton(id),
        },
        this.view,
      );
      if (this.hidden) this.chrome.detach();
    });
    this.warm.add('atlas:chips', () => this.buildChips());
    this.warm.add('atlas:cards', () => {
      const { area, grid } = this.sl.cards;
      const cardsHeight = gridContentHeight(session.core.catalog.released.length, grid);
      this.cardsKit = new ContentKit(this, this.chrome.view, Math.max(cardsHeight, area.height));
      this.cardsScroll = new ScrollArea(this, { rect: area, nowMs: () => session.nowMs(), onTap: (x, y) => this.onCardTap(x, y) }, cardsHeight, this.chrome.view);
      this.chrome.fixed.add(this.cardsScroll.indicatorObject);
    });
    const first = screenLayoutFor(this.view.orientation, this.view.zoneWidth).cards;
    const wanted = visibleIndices(0, first.area.height, session.core.catalog.released.length, first.grid).length + SPARE_CARDS;
    for (let n = 0; n < wanted; n += POOL_CHUNK) {
      this.warm.add('atlas:pool', () => {
        for (let i = 0; i < POOL_CHUNK && this.pool.length < wanted; i++) this.pool.push(new AtlasCard(this.cardsKit, this.deps.store));
      });
    }
    this.warm.add('atlas:sectors', () => {
      const { area, mapHeight } = this.sl.sectors;
      this.sectorsKit = new ContentKit(this, this.chrome.view, mapHeight);
      this.sectorsScroll = new ScrollArea(this, { rect: area, nowMs: () => session.nowMs(), onTap: (x, y) => this.galaxy.tap(x, y) }, 0, this.chrome.view);
      this.chrome.fixed.add(this.sectorsScroll.indicatorObject);
      this.sectorsScroll.setContentHeight(mapHeight, true);
    });
    this.warm.add('atlas:galaxy', () => this.buildGalaxy());
    this.warm.add('atlas:wire', () => {
      this.wireCameras();
      this.setTabVisibility(0);
      // всё построено по виду каркаса; ушло ли окно дальше, пока шла сборка, решит show()
      this.appliedView = this.chrome.view;
    });
  }

  /** Достроить остаток сразу (игрок открыл атлас раньше конца прогрева). */
  private flush(): void {
    this.warm.flush();
  }

  private buildChips(): void {
    const c = this.sl.chips;
    for (const id of FILTERS) {
      const box = c.boxes[id];
      const baked = this.chrome.bake(box, () => undefined);
      const text = this.chrome.text('', { x: box.x + box.width / 2, y: box.y + box.height / 2, fontSize: c.fontSize, color: UI_COLOR.text, originX: id === 'all' ? 0.5 : 0 });
      const zone = this.chrome.button(`chip:${id}`, box);
      const icon = id === 'all' ? null : addIcon(this, kindIconName(id), box.x + c.iconX + c.iconPx / 2, box.y + box.height / 2, c.iconPx);
      if (icon) this.chrome.fixed.add(icon);
      this.chips.push({ id, box, baked, text, icon, zone, paint: '' });
    }
  }

  /** Чипы переезжают на новые места раскладки (рейка слева в ландшафте); перерисовываются в paintChips. */
  private layoutChips(): void {
    const c = this.sl.chips;
    for (const chip of this.chips) {
      const box = c.boxes[chip.id];
      chip.box = box;
      chip.baked.setBox(box);
      chip.zone.setPosition(box.x, box.y).setSize(box.width, box.height);
      const hit = chip.zone.input?.hitArea;
      if (hit && 'setTo' in hit) (hit as Phaser.Geom.Rectangle).setTo(0, 0, box.width, box.height);
      chip.icon?.setPosition(box.x + c.iconX + c.iconPx / 2, box.y + box.height / 2).setDisplaySize(c.iconPx, c.iconPx);
      chip.paint = '';
    }
  }

  /** Вкладка «Сектора» — карта галактики (view/galaxy-map.ts); прокрутки нет, область нужна для клипа и тапа. */
  private buildGalaxy(): void {
    const { session, store, config } = this.deps;
    this.galaxy = new GalaxyMap({
      scene: this,
      kit: this.sectorsKit,
      store,
      config,
      rows: () => session.core.sectorRows(),
      released: session.core.catalog.releasedSectors,
      onAction: (a) => this.onPlateAction(a),
      onTapSound: () => session.uiTap(),
      sectors: this.sl.sectors,
      scrollOffset: () => this.sectorsScroll.offset,
      glideTo: (offset) => this.sectorsScroll.glideTo(offset),
      onPlateOpen: (open) => this.chrome.setPlateOpen(open),
    });
  }

  /** Вкладка «Музыка» строится при первом заходе: слой, область прокрутки и видимые строки списка. */
  private ensureMusic(): void {
    if (this.musicKit) return;
    const { session, audio, tracks } = this.deps;
    const { area } = this.sl.music;
    const geometry = this.musicGeometry();
    const height = trackListHeight(tracks.length, geometry.columns);
    const kit = new ContentKit(this, this.chrome.view, Math.max(height, area.height));
    const list = new MusicList({ scene: this, kit, session, audio, rewarded: this.rewarded, tracks, viewHeight: area.height, geometry });
    const scroll = new ScrollArea(this, { rect: area, nowMs: () => session.nowMs(), onTap: (x, y) => list.tap(x, y) }, height, this.chrome.view);
    this.chrome.fixed.add(scroll.indicatorObject);
    this.musicKit = kit;
    this.musicScroll = scroll;
    this.music = list;
    this.wireCameras();
    list.ensureRows(0);
  }

  private musicGeometry(): MusicGeometry {
    const m = this.sl.music;
    return { columns: m.columns, rowWidth: m.rowWidth, left: m.left, gap: m.gap };
  }

  /** Каждая камера области рисует только свой слой содержимого; неподвижный слой шапки рисует основная камера. */
  private wireCameras(): void {
    const parts: { kit: ContentKit; scroll: ScrollArea }[] = [
      { kit: this.cardsKit, scroll: this.cardsScroll },
      { kit: this.sectorsKit, scroll: this.sectorsScroll },
    ];
    if (this.musicKit && this.musicScroll) parts.push({ kit: this.musicKit, scroll: this.musicScroll });
    for (const p of parts) {
      p.scroll.contentCamera.ignore(this.chrome.fixed);
      for (const other of parts) if (other !== p) p.scroll.contentCamera.ignore(other.kit.layer);
    }
  }

  // ---------- показ и скрытие ----------

  /** Открытие (запуск или пробуждение): достроить остаток, обновить данные, сбросить фильтр, прокрутку и вкладку. */
  private show(data?: AtlasShowData): void {
    const { session } = this.deps;
    this.flush();
    this.hidden = false;
    this.closing = false;
    this.showGoalLine = data?.showGoalLine ?? false;
    this.chrome.attach();
    if (this.view !== this.appliedView) this.applyLayout(this.view);
    this.filter = 'all';
    this.dwell = new Map();
    this.newIds = new Set(session.core.unseenIds());
    this.updateGoal();
    this.galaxy.resync();
    this.refresh(true);
    this.musicScroll?.setContentHeight(this.music?.contentHeight ?? 0, true);
    this.music?.refresh();
    this.applyTab(0, false);
    this.refreshDot();
  }

  /** Закрытие: превью музыки гаснет, текстуры карты выгружаются, тосты возвращаются HUD. */
  private hide(): void {
    this.hidden = true;
    this.music?.stopPreview();
    if (this.warm.done) {
      this.galaxy.release();
      this.chrome.detach();
    }
  }

  // ---------- данные ----------

  private atlasData(): AtlasData {
    const { core } = this.deps.session;
    return { released: core.catalog.released, counts: core.snapshot().species, unseen: this.newIds };
  }

  /** Перечитать ядро: заголовок, чипы, список карточек. */
  private refresh(resetScroll: boolean): void {
    const data = this.atlasData();
    const totals = atlasTotals(data);
    this.chrome.setCounter(t('ui.hud.atlasCount', { n: totals.n, m: totals.m }));
    this.paintChips(data);
    this.cards = cardViews(data, this.filter);
    this.cardsScroll.setContentHeight(gridContentHeight(this.cards.length, this.sl.cards.grid), resetScroll);
    this.rebindAll();
  }

  /** Красная точка вкладки «Музыка»: пыли хватает на самый дешёвый некупленный трек. */
  private refreshDot(): void {
    const { core } = this.deps.session;
    this.chrome.setTabDot(2, musicDot(core.trackItems(), core.status().dust));
  }

  private paintChips(data: AtlasData): void {
    const views = chipViews(data);
    for (const chip of this.chips) {
      const v = views.find((c) => c.id === chip.id);
      if (!v) continue;
      const active = chip.id === this.filter;
      const { box } = chip;
      const c = this.sl.chips;
      const paint = `${active}|${v.hasNew}`;
      if (chip.paint !== paint) {
        chip.paint = paint;
        chip.baked.redraw((g) => {
          g.fillStyle(active ? 0x7ee8ff : 0x161b3f, active ? 1 : 0.85).fillRoundedRect(box.x, box.y, box.width, box.height, box.height / 2);
          g.lineStyle(3, 0xffffff, 0.25).strokeRoundedRect(box.x, box.y, box.width, box.height, box.height / 2);
          if (v.hasNew) {
            g.fillStyle(0x0b1026, 1).fillCircle(box.x + box.width - 10, box.y + 10, c.dotSize / 2 + 3);
            g.fillStyle(0xff5a5a, 1).fillCircle(box.x + box.width - 10, box.y + 10, c.dotSize / 2);
          }
        });
        if (chip.icon) paintImage(chip.icon, { tint: active ? UI_COLOR.textOnAccent : UI_COLOR.text });
      }
      const counter = t('ui.sector.progress', { n: v.opened, k: v.total });
      const view = this.chrome.view;
      chip.text.reconfigure({ fontSize: c.fontSize, x: chip.id === 'all' ? box.x + box.width / 2 : box.x + c.iconX + c.iconPx + c.textGap, y: box.y + box.height / 2 }, view);
      chip.text.setContent(chip.id === 'all' ? `${t('ui.atlas.filter.all')} ${counter}` : counter, view);
      chip.text.setColor(active ? UI_COLOR.textOnAccent : UI_COLOR.text, view);
    }
  }

  // ---------- карточки: ленивая сетка ----------

  private rebindAll(): void {
    // карточки прошлого фильтра возвращаются в пул: иначе каждое переключение плодит новые объекты
    for (const card of this.active.values()) {
      card.hide();
      this.pool.push(card);
    }
    this.active.clear();
    this.syncCards(true);
  }

  private syncCards(force = false): void {
    const offset = this.cardsScroll.offset;
    const { grid: gridSpec, area } = this.sl.cards;
    const wanted = new Set(visibleIndices(offset, area.height, this.cards.length, gridSpec));
    for (const [index, card] of this.active) {
      if (!wanted.has(index)) {
        card.hide();
        this.active.delete(index);
        this.pool.push(card);
      }
    }
    for (const index of wanted) {
      if (this.active.has(index) && !force) continue;
      const view = this.cards[index];
      const species = view ? this.speciesById.get(view.id) : undefined;
      if (!view || !species) continue;
      let item = this.active.get(index);
      if (!item) {
        item = this.pool.pop() ?? new AtlasCard(this.cardsKit, this.deps.store);
        this.active.set(index, item);
      }
      item.bind(view, species, cellPos(index, gridSpec), this.newIds.has(view.id));
    }
    const h = area.height;
    for (const [index, card] of this.active) {
      const top = cellPos(index, gridSpec).y - offset;
      card.setAlpha(edgeAlpha(top, top + gridSpec.cellHeight, h));
    }
  }

  /** NEW гаснет, когда карточка полностью на экране дольше CARD_SEEN_DWELL_MS: тогда ядро получает markCardSeen. */
  private trackSeen(dtMs: number): void {
    const offset = this.cardsScroll.offset;
    const { grid: gridSpec, area } = this.sl.cards;
    let changed = false;
    for (const [index, card] of this.active) {
      if (!card.isNew || card.id === null) continue;
      const top = cellPos(index, gridSpec).y - offset;
      const fully = top >= 0 && top + gridSpec.cellHeight <= area.height;
      if (!fully) continue;
      const total = (this.dwell.get(card.id) ?? 0) + dtMs;
      this.dwell.set(card.id, total);
      if (total >= CARD_SEEN_DWELL_MS) changed = this.markSeen(card.id) || changed;
    }
    if (changed) this.paintChips(this.atlasData());
  }

  private markSeen(id: string): boolean {
    if (!this.newIds.delete(id)) return false;
    this.deps.session.run((core) => core.markCardSeen(id));
    for (const card of this.active.values()) if (card.id === id) card.clearNew();
    return true;
  }

  // ---------- ввод ----------

  private onButton(id: string): void {
    if (this.closing || this.hidden) return;
    if (id === 'close') {
      this.closing = true;
      this.music?.stopPreview();
      void closeScreen(this, this.deps, 'atlas');
    } else if (id.startsWith('tab')) {
      const tab = Number(id.slice('tab'.length));
      if (tab === 0 || tab === 1 || tab === 2) this.applyTab(tab, true);
    } else if (id.startsWith('chip:')) {
      const filter = id.slice('chip:'.length) as FilterId;
      if (this.tab !== 0 || filter === this.filter) return;
      this.filter = filter;
      this.refresh(true);
    }
  }

  /** «Поехали!» в строке: закрыть атлас без interstitial и лететь в купленный сектор (spec, вариант B). */
  private flyToBought(): void {
    if (this.closing) return;
    this.closing = true;
    const { session } = this.deps;
    void closeScreen(this, this.deps, 'atlas', { skipInterstitial: true, after: () => session.run((core) => core.flyToBoughtSector()) });
  }

  /** «Лететь» в строке открытого сектора: атлас закрывается командой перелёта, interstitial `travel` решает ядро (spec). */
  private travelTo(sector: number): void {
    if (this.closing) return;
    this.closing = true;
    void closeScreen(this, this.deps, 'atlas', { command: (core) => core.travelToSector(sector) });
  }

  private applyTab(tab: TabIndex, rebind: boolean): void {
    const leavingMusic = this.tab === 2 && tab !== 2;
    if (leavingMusic) this.music?.stopPreview();
    this.tab = tab;
    this.chrome.setTab(tab);
    if (tab === 2) this.ensureMusic();
    this.setTabVisibility(tab);
    if (tab === 1) {
      this.galaxy.open();
      // карта выше области (ландшафт): открывается на текущем секторе; позиция между открытиями не хранится
      this.sectorsScroll.scrollTo(this.galaxy.focusOffset());
    } else this.galaxy.leave();
    if (tab === 2) {
      this.music?.refresh();
      this.music?.ensureRows(this.musicScroll?.offset ?? 0);
    }
    if (tab === 0 && rebind) this.syncCards(true);
    this.updateGoal();
  }

  /**
   * Слот под заголовком (y 96): на «Секторах» при всех купленных — «Новые галактики скоро» (Ф25), строка цели
   * ui.hint.goal там не показывается; на остальных вкладках — строка цели при первом открытии.
   */
  private updateGoal(): void {
    const status = this.deps.session.core.status();
    if (this.tab === 1) this.chrome.setGoal(status.nextSector === null ? t('ui.jump.soon') : '');
    else this.chrome.setGoal(this.showGoalLine ? t('ui.hint.goal', { m: status.atlas.total }) : '');
  }

  private setTabVisibility(tab: number): void {
    const cards = tab === 0;
    this.cardsKit.layer.setVisible(cards);
    this.sectorsKit.layer.setVisible(tab === 1);
    this.musicKit?.layer.setVisible(tab === 2);
    this.cardsScroll.setActive(cards);
    this.sectorsScroll.setActive(tab === 1);
    this.musicScroll?.setActive(tab === 2);
    for (const chip of this.chips) {
      chip.baked.image.setVisible(cards);
      chip.text.object.setVisible(cards);
      chip.icon?.setVisible(cards);
      if (chip.zone.input) chip.zone.input.enabled = cards;
    }
  }

  private onCardTap(x: number, y: number): void {
    const gridSpec = this.sl.cards.grid;
    for (const [index, card] of this.active) {
      const pos = cellPos(index, gridSpec);
      if (x >= pos.x && x <= pos.x + gridSpec.cellWidth && y >= pos.y && y <= pos.y + gridSpec.cellHeight && card.id !== null) {
        if (this.markSeen(card.id)) this.paintChips(this.atlasData());
      }
    }
  }

  /** Кнопка плашки: те же команды, что у строки сектора (spec «Экраны → Атлас»). */
  private onPlateAction(a: PlateAction): void {
    const { session } = this.deps;
    if (a.action === 'buy') {
      session.run((core) => core.buySector(a.sector));
    } else if (a.action === 'go') {
      session.uiTap();
      this.flyToBought();
    } else {
      session.uiTap();
      this.travelTo(a.sector);
    }
  }

  private onEvents(events: readonly GameEvent[]): void {
    // спрятанный экран данные не пересчитывает: при открытии всё читается заново
    if (this.hidden || !this.warm.done) return;
    if (events.some((e) => e.type === 'SectorBought' || e.type === 'DustChanged' || e.type === 'CardSeen')) this.refresh(false);
    const bought = events.find((e) => e.type === 'SectorBought');
    if (bought) this.updateGoal();
    if (bought?.type === 'SectorBought') {
      this.galaxy.onCoreChanged(bought.sector);
      if (this.tab === 1) this.sectorsScroll.glideTo(this.galaxy.edgeFocusOffset());
    }
    else if (events.some((e) => e.type === 'DustChanged')) this.galaxy.onCoreChanged(null);
    if (events.some((e) => e.type === 'DustChanged' || e.type === 'TrackUnlocked' || e.type === 'TrackChanged')) {
      this.music?.refresh();
      this.refreshDot();
    }
  }

  private onLayout(view: ViewRect): void {
    this.view = view;
    // спрятанный или недостроенный экран перерисуется при открытии (show сверяет appliedView): resize не перепекает невидимое
    if (this.hidden || !this.warm.done) return;
    this.applyLayout(view);
  }

  private applyLayout(view: ViewRect): void {
    this.appliedView = view;
    this.chrome.layout(view);
    const sl = this.sl;
    for (const kit of [this.cardsKit, this.sectorsKit, this.musicKit]) kit?.layout(view);
    this.cardsScroll.setRect(sl.cards.area, view);
    this.sectorsScroll.setRect(sl.sectors.area, view);
    this.layoutChips();
    this.galaxy.relayout(sl.sectors);
    this.sectorsScroll.setContentHeight(sl.sectors.mapHeight, false);
    if (this.music && this.musicScroll) {
      this.musicScroll.setRect(sl.music.area, view);
      this.music.setGeometry(this.musicGeometry(), sl.music.area.height);
      this.musicScroll.setContentHeight(this.music.contentHeight, false);
      this.music.ensureRows(this.musicScroll.offset);
    }
    this.paintChips(this.atlasData());
    this.cardsScroll.setContentHeight(gridContentHeight(this.cards.length, sl.cards.grid), false);
    this.syncCards(true);
  }
}
