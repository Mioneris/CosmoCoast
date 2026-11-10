// Атлас поверх игры (docs/STYLE.md, «Атлас»; spec «Экраны и флоу»). Игра на паузе, HUD спрятан.
// Экран ничего не считает: карточки, счётчики и строки секторов приходят из ядра (status, snapshot, unseenIds,
// sectorRows), покупка — core.buySector, «просмотрено» — core.markCardSeen, закрытие — core.closeAtlas.
import Phaser from 'phaser';
import type { GameEvent } from '../../core/events';
import type { SectorRow } from '../../core/game-core';
import type { Config, Species } from '../../data/types';
import { t } from '../../i18n';
import type { AdsPort } from '../../services/ports';
import { ATLAS_LAYOUT, type Box } from '../layout';
import { atlasTotals, cardViews, chipViews, FILTER_ROWS, type AtlasData, type CardView, type FilterId } from '../model/atlas-model';
import { edgeAlpha } from '../model/scroll-model';
import { cellPos, gridContentHeight, visibleIndices, type GridSpec } from '../model/grid-model';
import { pulseScale } from '../model/anim';
import { sectorRowView } from '../model/shop-model';
import { closeScreen } from '../screen-flow';
import type { GameSession } from '../session';
import { CARD_SEEN_DWELL_MS, GO_PULSE, UI_COLOR } from '../style';
import { AtlasCard } from '../view/atlas-card';
import { ContentKit } from '../view/content-kit';
import { addIcon, kindIconName, paintImage } from '../view/icons';
import type { TextureStore } from '../textures/texture-store';
import { drawButton, drawRow, drawSecondaryButton } from '../view/screen-art';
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

interface SectorItem {
  readonly id: number;
  readonly objects: Phaser.GameObjects.GameObject[];
  readonly refresh: (row: SectorRow) => void;
  /** Область кнопки в координатах контента. */
  readonly button: Box;
  /** Кнопка «Поехали!» показана (купленный и не посещённый сектор). */
  goVisible: () => boolean;
  /** Пульс кнопки «Поехали!»: масштаб вокруг центра. */
  readonly pulse: (scale: number) => void;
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
  private sectorItems: SectorItem[] = [];
  private showGoalLine = false;
  private closing = false;
  private goMs = 0;

  constructor(private readonly deps: AtlasSceneDeps) {
    super(SceneKey.Atlas);
  }

  init(data?: { showGoalLine?: boolean }): void {
    this.showGoalLine = data?.showGoalLine ?? false;
  }

  create(): void {
    const { session } = this.deps;
    this.closing = false;
    this.goMs = 0;
    this.filter = 'all';
    this.tab = 0;
    this.chips = [];
    this.pool = [];
    this.active = new Map();
    this.dwell = new Map();
    this.sectorItems = [];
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
    this.goMs += delta;
    if (this.tab === 1) {
      const k = pulseScale(this.goMs, Number.POSITIVE_INFINITY, GO_PULSE.periodMs, GO_PULSE.amplitude);
      for (const item of this.sectorItems) if (item.goVisible()) item.pulse(k);
    }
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

  private buildSectors(): void {
    const rows = this.deps.session.core.sectorRows();
    const R = A.sectorRow;
    rows.forEach((row, i) => {
      const y = i * (R.height + R.gap);
      this.sectorItems.push(this.buildSectorRow(row, R.marginX, y));
    });
    this.sectorsScroll.setContentHeight(rows.length * R.height + Math.max(0, rows.length - 1) * R.gap, true);
  }

  private buildSectorRow(row: SectorRow, x: number, y: number): SectorItem {
    const kit = this.sectorsKit;
    const R = A.sectorRow;
    const sector = this.deps.config.sectors.find((s) => s.id === row.id);
    const bg = kit.image('row', R.width, R.height, (g) => drawRow(g, R.width, R.height, R.radius, UI_COLOR.surface, false), x, y);
    const bgHere = kit.image('row:here', R.width, R.height, (g) => drawRow(g, R.width, R.height, R.radius, UI_COLOR.surface, true), x, y);
    const emblem = kit.emblem(sector?.emblem ?? '', x + R.emblem.x + R.emblem.size / 2, y + R.height / 2, R.emblem.size);
    const name = kit.text(t(`sector.${row.id}`), { x: x + R.text.x, y: y + R.text.nameY, fontSize: R.text.nameSize, color: UI_COLOR.text, originX: 0 });
    const species = kit.text('', { x: x + R.text.x, y: y + R.text.speciesY, fontSize: R.text.smallSize, color: UI_COLOR.textMuted, originX: 0 });
    const progress = kit.text('', { x: x + R.text.x, y: y + R.text.progressY, fontSize: R.text.smallSize, color: UI_COLOR.accent, originX: 0 });
    const bx = x + R.width - R.button.right - R.button.width;
    const by = y + (R.height - R.button.height) / 2;
    const buttonBox: Box = { x: bx, y: by, width: R.button.width, height: R.button.height };
    const button = kit.image('btn:accent', R.button.width, R.button.height, (g) => drawButton(g, R.button.width, R.button.height, true), bx, by);
    const gem = kit.icon('dust-gem', bx + 20 + R.gemPx / 2, by + R.button.height / 2, R.gemPx);
    const price = kit.text('', { x: bx + 28 + R.gemPx + 6 + 36, y: by + R.button.height / 2, fontSize: R.text.smallSize + 4, color: UI_COLOR.textOnAccent });
    const lock = kit.icon('lock', bx + R.button.width / 2, by + R.button.height / 2, 40, { tint: UI_COLOR.textMuted });
    const label = kit.text('', { x: bx + R.button.width / 2, y: by + R.button.height / 2, fontSize: R.text.smallSize + 4, color: UI_COLOR.textMuted });
    // «Поехали!» (вариант B): акцентная кнопка с пульсом 1→1.06 за 0.9 с; пульсирует подложка, подпись на месте
    // «Лететь» (перелёт): вторичная кнопка, без пульса
    const flyBg = kit.image('btn:secondary', R.button.width, R.button.height, (g) => drawSecondaryButton(g, R.button.width, R.button.height), bx, by);
    const flyLabel = kit.text(t('ui.sector.fly'), { x: bx + R.button.width / 2, y: by + R.button.height / 2, fontSize: R.text.smallSize + 4, color: UI_COLOR.text });
    const goBg = kit.image('btn:accent', R.button.width, R.button.height, (g) => drawButton(g, R.button.width, R.button.height, true), bx, by);
    const goLabel = kit.text(t('ui.jump.go'), { x: bx + R.button.width / 2, y: by + R.button.height / 2, fontSize: R.text.smallSize + 4, color: UI_COLOR.textOnAccent });
    let goOn = false;
    const baseW = R.button.width + 8;
    const baseH = R.button.height + 8;
    const pulse = (k: number): void => {
      goBg.setDisplaySize(baseW * k, baseH * k).setPosition(bx + R.button.width / 2 - (baseW * k) / 2, by + R.button.height / 2 - (baseH * k) / 2);
    };

    const refresh = (r: SectorRow): void => {
      const v = sectorRowView(r);
      bg.setVisible(v.action !== 'here');
      bgHere.setVisible(v.action === 'here');
      species.setContent(t('ui.sector.species', { n: v.progress.k }), kit.contentView);
      progress.setContent(t('ui.sector.progress', { n: v.progress.n, k: v.progress.k }), kit.contentView);
      progress.setColor(v.progress.complete ? UI_COLOR.success : UI_COLOR.accent, kit.contentView);
      const buy = v.action === 'buy';
      goOn = v.action === 'go';
      goBg.setVisible(goOn);
      goLabel.object.setVisible(goOn);
      if (!goOn) pulse(1);
      button.setVisible(buy);
      button.setAlpha(v.dimmed ? 0.5 : 1);
      gem.setVisible(buy || v.action === 'locked');
      gem.setAlpha(v.dimmed ? 0.5 : 1);
      price.object.setVisible(buy);
      price.object.setAlpha(v.dimmed ? 0.5 : 1);
      price.setContent(t('ui.price', { n: v.price }), kit.contentView);
      lock.setVisible(v.action === 'locked');
      gem.setVisible(buy);
      label.object.setVisible(v.action === 'here');
      label.setContent(t('ui.sector.here'), kit.contentView);
      label.setColor(UI_COLOR.accent, kit.contentView);
      flyBg.setVisible(v.action === 'fly');
      flyLabel.object.setVisible(v.action === 'fly');
    };
    refresh(row);
    return { id: row.id, objects: [bg, bgHere, emblem, name.object, species.object, progress.object, button, gem, price.object, lock, label.object, flyBg, flyLabel.object, goBg, goLabel.object], refresh, button: buttonBox, goVisible: () => goOn, pulse };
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
    const rows = this.deps.session.core.sectorRows();
    for (const item of this.sectorItems) {
      const row = rows.find((r) => r.id === item.id);
      if (row) item.refresh(row);
    }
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
    for (const item of this.sectorItems) {
      const b = item.button;
      if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) continue;
      const row = this.deps.session.core.sectorRows().find((r) => r.id === item.id);
      const action = row ? sectorRowView(row).action : null;
      if (action === 'buy') this.deps.session.run((core) => core.buySector(item.id));
      else if (action === 'go') {
        this.deps.session.uiTap();
        this.flyToBought();
      } else if (action === 'fly') {
        this.deps.session.uiTap();
        this.travelTo(item.id);
      }
    }
  }

  private onEvents(events: readonly GameEvent[]): void {
    if (events.some((e) => e.type === 'SectorBought' || e.type === 'DustChanged' || e.type === 'CardSeen')) this.refresh(false);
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

