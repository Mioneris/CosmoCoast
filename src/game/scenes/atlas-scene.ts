// Атлас поверх игры (docs/STYLE.md, «Атлас»; spec «Экраны и флоу»). Игра на паузе, HUD спрятан.
// Экран ничего не считает: карточки, счётчики и строки секторов приходят из ядра (status, snapshot, unseenIds,
// sectorRows), покупка — core.buySector, «просмотрено» — core.markCardSeen, закрытие — core.closeAtlas.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { Config, Species } from '../../data/types';
import { t } from '../../i18n';
import type { AdsPort } from '../../services/ports';
import { ATLAS_LAYOUT, type Box } from '../layout';
import { atlasTotals, cardViews, chipViews, FILTER_ROWS, type AtlasData, type CardView, type FilterId } from '../model/atlas-model';
import { edgeAlpha } from '../model/scroll-model';
import { cellPos, gridContentHeight, visibleIndices, type GridSpec } from '../model/grid-model';
import { closeScreen } from '../screen-flow';
import type { GameSession } from '../session';
import { CARD_SEEN_DWELL_MS, UI_COLOR } from '../style';
import { AtlasCard } from '../view/atlas-card';
import { ContentKit } from '../view/content-kit';
import { addIcon, kindIconName, paintImage } from '../view/icons';
import type { TextureStore } from '../textures/texture-store';
import { GalaxyMap, type PlateAction } from '../view/galaxy-map';
import { ScreenChrome } from '../view/screen-chrome';
import { ScrollArea } from '../view/scroll-area';
import { attachViewport, type ViewRect } from '../view/viewport';
import type { CrispText } from '../view/crisp-text';
import { SceneKey } from './keys';

export interface AtlasSceneDeps {
  readonly session: GameSession;
  readonly config: Config;
  readonly ads: AdsPort;
  readonly store: TextureStore;
}

interface ChipWidget {
  readonly id: FilterId;
  readonly box: Box;
  readonly baked: ReturnType<ScreenChrome['bake']>;
  /** Иконка типа (type-*), у «Все» нет. */
  readonly icon: Phaser.GameObjects.Image | null;
  readonly text: CrispText;
}

const A = ATLAS_LAYOUT;
const gridSpec: GridSpec = A.grid;

export class AtlasScene extends Phaser.Scene {
  private chrome!: ScreenChrome;
  private cardsKit!: ContentKit;
  private sectorsKit!: ContentKit;
  private cardsScroll!: ScrollArea;
  private sectorsScroll!: ScrollArea;
  private chips: ChipWidget[] = [];
  private pool: AtlasCard[] = [];
  private active = new Map<number, AtlasCard>();
  private cards: CardView[] = [];
  private speciesById = new Map<string, Species>();
  private filter: FilterId = 'all';
  private tab = 0;
  private newIds = new Set<string>();
  private dwell = new Map<string, number>();
  private galaxy!: GalaxyMap;
  private showGoalLine = false;
  private closing = false;

  constructor(private readonly deps: AtlasSceneDeps) {
    super(SceneKey.Atlas);
  }

  init(data?: { showGoalLine?: boolean }): void {
    this.showGoalLine = data?.showGoalLine ?? false;
  }

  create(): void {
    const { session } = this.deps;
    this.closing = false;
    this.filter = 'all';
    this.tab = 0;
    this.chips = [];
    this.pool = [];
    this.active = new Map();
    this.dwell = new Map();
    this.speciesById = new Map(session.core.catalog.all.map((s) => [s.id, s]));
    this.newIds = new Set(session.core.unseenIds());

    this.chrome = new ScreenChrome(this, { session, title: t('ui.atlas.title'), tabLabels: [t('ui.atlas.tab.cards'), t('ui.atlas.tab.sectors')], onButton: (id) => this.onButton(id) });
    const screenView = this.chrome.view;
    this.buildChips();

    const cardsHeight = gridContentHeight(session.core.catalog.released.length, gridSpec);
    this.cardsKit = new ContentKit(this, screenView, Math.max(cardsHeight, A.cardsArea.height));
    this.cardsScroll = new ScrollArea(this, { rect: A.cardsArea, nowMs: () => session.nowMs(), onTap: (x, y) => this.onCardTap(x, y) }, cardsHeight, screenView);
    this.sectorsKit = new ContentKit(this, screenView, A.sectorsArea.height);
    this.sectorsScroll = new ScrollArea(this, { rect: A.sectorsArea, nowMs: () => session.nowMs(), onTap: (x, y) => this.onSectorTap(x, y) }, 0, screenView);
    this.buildSectors();
    for (const area of [this.cardsScroll, this.sectorsScroll]) {
      area.contentCamera.ignore(this.chrome.fixed);
      this.chrome.fixed.add(area.indicatorObject);
    }
    this.cardsScroll.contentCamera.ignore(this.sectorsKit.layer);
    this.sectorsScroll.contentCamera.ignore(this.cardsKit.layer);
    this.sectorsScroll.contentCamera.ignore(this.cardsKit.layer);

    if (this.showGoalLine) this.chrome.setGoal(t('ui.hint.goal', { m: session.core.status().atlas.total }));
    this.applyTab(0);
    this.refresh(true);

    attachViewport(this, (v) => this.onLayout(v));
    const unsubscribe = session.subscribe((events) => this.onEvents(events));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
  }

  override update(_time: number, delta: number): void {
    this.chrome.update(delta);
    if (this.tab === 1) this.galaxy.update(delta);
    const area = this.tab === 0 ? this.cardsScroll : this.sectorsScroll;
    const moved = area.update(delta);
    if (this.tab === 0) {
      if (moved) this.syncCards();
      for (const card of this.active.values()) if (card.isWaiting) card.sync();
      this.trackSeen(delta);
    }
  }

  // ---------- построение ----------

  private chipBox(rowIndex: number, col: number): Box {
    const c = A.chips;
    let x = c.marginX;
    const row = FILTER_ROWS[rowIndex] ?? [];
    for (let i = 0; i < col; i++) x += (row[i] === 'all' ? c.widthAll : c.width) + c.gap;
    return { x, y: c.rowsY[rowIndex] ?? 0, width: row[col] === 'all' ? c.widthAll : c.width, height: c.height };
  }

  private buildChips(): void {
    FILTER_ROWS.forEach((row, r) => {
      row.forEach((id, col) => {
        const box = this.chipBox(r, col);
        const baked = this.chrome.bake(box, () => undefined);
        const text = this.chrome.text('', { x: box.x + box.width / 2, y: box.y + box.height / 2, fontSize: A.chips.fontSize, color: UI_COLOR.text, originX: id === 'all' ? 0.5 : 0 });
        this.chrome.button(`chip:${id}`, box);
        const icon = id === 'all' ? null : addIcon(this, kindIconName(id), box.x + A.chips.iconX + A.chips.iconPx / 2, box.y + box.height / 2, A.chips.iconPx);
        if (icon) this.chrome.fixed.add(icon);
        this.chips.push({ id, box, baked, text, icon });
      });
    });
  }

  /** Вкладка «Сектора» — карта галактики (view/galaxy-map.ts); прокрутки нет, область нужна для клипа и тапа. */
  private buildSectors(): void {
    const { session, store, config } = this.deps;
    this.sectorsScroll.setContentHeight(A.sectorsArea.height, true);
    this.galaxy = new GalaxyMap({
      scene: this,
      kit: this.sectorsKit,
      store,
      config,
      rows: () => session.core.sectorRows(),
      released: session.core.catalog.releasedSectors,
      onAction: (a) => this.onPlateAction(a),
      onTapSound: () => session.uiTap(),
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.galaxy.release());
  }

  // ---------- данные ----------

  private atlasData(): AtlasData {
    const { core } = this.deps.session;
    return { released: core.catalog.released, counts: core.snapshot().species, unseen: this.newIds };
  }

  /** Перечитать ядро: заголовок, чипы, список карточек, строки секторов. */
  private refresh(resetScroll: boolean): void {
    const data = this.atlasData();
    const totals = atlasTotals(data);
    this.chrome.setCounter(t('ui.hud.atlasCount', { n: totals.n, m: totals.m }));
    this.paintChips(data);
    this.cards = cardViews(data, this.filter);
    this.cardsScroll.setContentHeight(gridContentHeight(this.cards.length, gridSpec), resetScroll);
    this.rebindAll();
  }

  private paintChips(data: AtlasData): void {
    const views = chipViews(data);
    for (const chip of this.chips) {
      const v = views.find((c) => c.id === chip.id);
      if (!v) continue;
      const active = chip.id === this.filter;
      const { box } = chip;
      const c = A.chips;
      chip.baked.redraw((g) => {
        g.fillStyle(active ? 0x7ee8ff : 0x161b3f, active ? 1 : 0.85).fillRoundedRect(box.x, box.y, box.width, box.height, box.height / 2);
        g.lineStyle(3, 0xffffff, 0.25).strokeRoundedRect(box.x, box.y, box.width, box.height, box.height / 2);
        if (v.hasNew) {
          g.fillStyle(0x0b1026, 1).fillCircle(box.x + box.width - 10, box.y + 10, c.dotSize / 2 + 3);
          g.fillStyle(0xff5a5a, 1).fillCircle(box.x + box.width - 10, box.y + 10, c.dotSize / 2);
        }
      });
      if (chip.icon) paintImage(chip.icon, { tint: active ? UI_COLOR.textOnAccent : UI_COLOR.text });
      const counter = t('ui.sector.progress', { n: v.opened, k: v.total });
      chip.text.setContent(chip.id === 'all' ? `${t('ui.atlas.filter.all')} ${counter}` : counter, this.chrome.view);
      chip.text.setColor(active ? UI_COLOR.textOnAccent : UI_COLOR.text, this.chrome.view);
      if (chip.id !== 'all') chip.text.moveTo(box.x + c.iconX + c.iconPx + c.textGap, box.y + box.height / 2, this.chrome.view);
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
    const wanted = new Set(visibleIndices(offset, A.cardsArea.height, this.cards.length, gridSpec));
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
    const h = A.cardsArea.height;
    for (const [index, card] of this.active) {
      const top = cellPos(index, gridSpec).y - offset;
      card.setAlpha(edgeAlpha(top, top + gridSpec.cellHeight, h));
    }
  }

  /** NEW гаснет, когда карточка полностью на экране дольше CARD_SEEN_DWELL_MS: тогда ядро получает markCardSeen. */
  private trackSeen(dtMs: number): void {
    const offset = this.cardsScroll.offset;
    let changed = false;
    for (const [index, card] of this.active) {
      if (!card.isNew || card.id === null) continue;
      const top = cellPos(index, gridSpec).y - offset;
      const fully = top >= 0 && top + gridSpec.cellHeight <= A.cardsArea.height;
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
    if (this.closing) return;
    if (id === 'close') {
      this.closing = true;
      void closeScreen(this, this.deps, 'atlas');
    } else if (id === 'tab0' || id === 'tab1') {
      this.applyTab(id === 'tab0' ? 0 : 1);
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

  private applyTab(tab: number): void {
    this.tab = tab;
    this.chrome.setTab(tab);
    const cards = tab === 0;
    this.cardsKit.layer.setVisible(cards);
    this.sectorsKit.layer.setVisible(!cards);
    this.cardsScroll.setActive(cards);
    this.sectorsScroll.setActive(!cards);
    if (cards) this.galaxy?.leave();
    else this.galaxy?.open();
    for (const chip of this.chips) chip.baked.image.setVisible(cards);
    for (const chip of this.chips) chip.text.object.setVisible(cards);
    for (const chip of this.chips) chip.icon?.setVisible(cards);
    for (const chip of this.chips) {
      const zone = this.children.getByName(`chip:${chip.id}`) as Phaser.GameObjects.Zone | null;
      if (zone?.input) zone.input.enabled = cards;
    }
    if (cards) this.syncCards(true);
  }

  private onCardTap(x: number, y: number): void {
    for (const [index, card] of this.active) {
      const pos = cellPos(index, gridSpec);
      if (x >= pos.x && x <= pos.x + gridSpec.cellWidth && y >= pos.y && y <= pos.y + gridSpec.cellHeight && card.id !== null) {
        if (this.markSeen(card.id)) this.paintChips(this.atlasData());
      }
    }
  }

  private onSectorTap(x: number, y: number): void {
    this.galaxy.tap(x, y);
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
    if (events.some((e) => e.type === 'SectorBought' || e.type === 'DustChanged' || e.type === 'CardSeen')) this.refresh(false);
    const bought = events.find((e) => e.type === 'SectorBought');
    if (bought?.type === 'SectorBought') this.galaxy.onCoreChanged(bought.sector);
    else if (events.some((e) => e.type === 'DustChanged')) this.galaxy.onCoreChanged(null);
  }

  private onLayout(view: ViewRect): void {
    this.chrome.layout(view);
    this.cardsKit?.layout(view);
    this.sectorsKit?.layout(view);
    this.cardsScroll?.fit(view);
    this.sectorsScroll?.fit(view);
    if (this.cardsKit) this.syncCards(true);
  }
}

