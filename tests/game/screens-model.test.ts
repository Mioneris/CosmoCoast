// Модели экранов «Атлас» и «Темы» (src/game/model): скролл, фильтры и счётчики, ленивая сетка, строки сектора,
// плитки тем и строки треков. Считаются без Phaser, на данных ядра.
import { describe, expect, it } from 'vitest';
import { makeCore, catalog, config, must, ofType, saveJson, speciesUpTo, popBody, withConfig } from '../core/helpers';
import type { GameEvent } from '../../src/core/events';
import { atlasTotals, cardViews, chipViews, FILTERS, orderedSpecies, type AtlasData } from '../../src/game/model/atlas-model';
import { Fade } from '../../src/game/model/fade';
import { cellPos, gridContentHeight, visibleIndices, visibleRows, type GridSpec } from '../../src/game/model/grid-model';
import { edgeAlpha, SCROLL, ScrollModel } from '../../src/game/model/scroll-model';
import { itemView, sectorRowView } from '../../src/game/model/shop-model';
import { ATLAS_LAYOUT, ZONE } from '../../src/game/layout';

const grid: GridSpec = ATLAS_LAYOUT.grid;
const FRAME = SCROLL.frameMs;
const spawnedBody = (ev: readonly GameEvent[]) => must(ofType(ev, 'BodySpawned')[0], 'BodySpawned').body;

describe('ScrollModel: перетаскивание и инерция', () => {
  it('до порога 12 px это тап: контент не двигается, release даёт tap', () => {
    const m = new ScrollModel(620, 3048);
    m.press(500, 0);
    m.move(500 - (SCROLL.dragThresholdPx - 1), 16);
    expect(m.position).toBe(0);
    expect(m.release(32)).toBe('tap');
  });

  it('после порога контент идёт за пальцем, release даёт drag', () => {
    const m = new ScrollModel(620, 3048);
    m.press(500, 0);
    m.move(480, 16);
    m.move(400, 32);
    expect(m.isDragging).toBe(true);
    // палец сместился с 500 до 400 (порог пройден на 480): контент идёт за пальцем от точки порога
    expect(m.position).toBe(80);
    expect(m.release(48)).toBe('drag');
  });

  it('инерция затухает как 0.94 за кадр независимо от fps', () => {
    const run = (dt: number): number => {
      const m = new ScrollModel(620, 100000);
      m.press(500, 0);
      m.move(400, 50);
      m.move(300, 100);
      m.release(100);
      const start = m.position;
      for (let t = 0; t < 1000; t += dt) m.tick(dt);
      return m.position - start;
    };
    const at60 = run(FRAME);
    const at30 = run(FRAME * 2);
    const at144 = run(1000 / 144);
    expect(at60).toBeGreaterThan(0);
    expect(at30 / at60).toBeGreaterThan(0.97);
    expect(at30 / at60).toBeLessThan(1.03);
    expect(at144 / at60).toBeGreaterThan(0.97);
    expect(at144 / at60).toBeLessThan(1.03);
  });

  it('скорость за кадр ×0.94 при 60 fps', () => {
    const m = new ScrollModel(620, 100000);
    m.press(500, 0);
    m.move(400, 50);
    m.move(300, 100);
    m.release(100);
    const p0 = m.position;
    m.tick(FRAME);
    const step1 = m.position - p0;
    const p1 = m.position;
    m.tick(FRAME);
    const step2 = m.position - p1;
    expect(step2 / step1).toBeCloseTo(SCROLL.frictionPerFrame, 3);
  });

  it('палец постоял перед отпусканием — инерции нет; границы 0..max', () => {
    const m = new ScrollModel(620, 1000);
    m.press(500, 0);
    m.move(300, 50);
    expect(m.release(500)).toBe('drag');
    const p = m.position;
    m.tick(100);
    expect(m.position).toBe(p);
    m.wheel(-10000);
    expect(m.position).toBe(0);
    m.wheel(10000);
    expect(m.position).toBe(380);
  });

  it('колесо мыши листает, смена фильтра (setContent reset) прокручивает вверх', () => {
    const m = new ScrollModel(620, 3048);
    m.wheel(300);
    expect(m.position).toBe(300);
    m.setContent(1000, true);
    expect(m.position).toBe(0);
  });

  it('индикатор: нет, если прокручивать нечего; длина ∝ видимой доле', () => {
    expect(new ScrollModel(748, 708).indicator()).toBeNull();
    const m = new ScrollModel(600, 3000);
    expect(m.indicator()).toEqual({ top: 0, length: 120 });
    m.wheel(10000);
    const ind = m.indicator();
    expect(ind && ind.top + ind.length).toBeCloseTo(600, 5);
  });

  it('края затухают на 24 px', () => {
    expect(edgeAlpha(100, 268, 620)).toBe(1);
    expect(edgeAlpha(-300, 12, 620)).toBeCloseTo(0.5, 5);
    expect(edgeAlpha(-300, -1, 620)).toBe(0);
    expect(edgeAlpha(608, 776, 620)).toBeCloseTo(0.5, 5);
    expect(edgeAlpha(700, 868, 620)).toBe(0);
  });
});

describe('ScrollModel: ползунок на ПК (полоса захвата)', () => {
  const TOP = 188;
  const VIEW = 748;
  const CONTENT = 3000;
  const GRIP_X = ZONE.width - SCROLL.gripWidthPx;
  const make = (content = CONTENT) => new ScrollModel(VIEW, content, { top: TOP, gripLeft: GRIP_X });
  const inGrip = ZONE.width - 10;

  it('полоса — 32 px у правого края (x 508..540)', () => {
    expect(SCROLL.gripWidthPx).toBe(32);
    expect(GRIP_X).toBe(508);
  });

  it('схватил ползунок и потянул вниз — содержимое едет вниз (позиция растёт)', () => {
    const m = make();
    const ind = m.indicator();
    expect(ind).not.toBeNull();
    const y0 = TOP + (ind?.top ?? 0) + 10; // схватили на 10 px ниже верха ползунка
    m.press(y0, 0, inGrip);
    expect(m.isGripping).toBe(true);
    expect(m.position).toBe(0);
    m.move(y0 + 100, 16);
    const p1 = m.position;
    expect(p1).toBeGreaterThan(0);
    m.move(y0 + 200, 32);
    expect(m.position).toBeGreaterThan(p1);
    // 1 px ползунка = (max / (view − length)) px содержимого
    const length = ind?.length ?? 0;
    expect(m.position).toBeCloseTo((200 / (VIEW - length)) * m.maxOffset, 5);
  });

  it('индикатор идёт за указателем: смещение захвата внутри ползунка сохраняется', () => {
    const m = make();
    const ind = m.indicator();
    const y0 = TOP + (ind?.top ?? 0) + 20;
    m.press(y0, 0, inGrip);
    m.move(y0 + 150, 16);
    expect(m.indicator()?.top).toBeCloseTo(150, 5);
  });

  it('верх и низ клампятся', () => {
    const m = make();
    m.press(TOP + 5, 0, inGrip);
    m.move(TOP + 5 + 5000, 16);
    expect(m.position).toBe(m.maxOffset);
    m.move(TOP - 5000, 32);
    expect(m.position).toBe(0);
  });

  it('захват мимо ползунка: ползунок встаёт под указатель центром, дальше тянется', () => {
    const m = make();
    const length = m.indicator()?.length ?? 0;
    const y = TOP + 400;
    m.press(y, 0, inGrip);
    expect(m.indicator()?.top).toBeCloseTo(400 - length / 2, 5);
    m.move(y + 50, 16);
    expect(m.indicator()?.top).toBeCloseTo(450 - length / 2, 5);
  });

  it('отпускание: не тап, без инерции', () => {
    const m = make();
    m.press(TOP + 100, 0, inGrip);
    m.move(TOP + 200, 10);
    m.move(TOP + 300, 20);
    const at = m.position;
    expect(m.release(25)).toBe('drag');
    expect(m.isGripping).toBe(false);
    m.tick(500);
    expect(m.position).toBe(at);
    expect(m.isMoving).toBe(false);
  });

  it('тап в полосе не тап: onTap не вызовется', () => {
    const m = make();
    m.press(TOP + 300, 0, inGrip);
    expect(m.release(30)).toBe('drag');
  });

  it('вне полосы — прежнее поведение: порог 12 px, перетаскивание тянет содержимое, инерция, тап', () => {
    const m = make();
    m.press(TOP + 300, 0, 200);
    expect(m.isGripping).toBe(false);
    m.move(TOP + 305, 10);
    expect(m.position).toBe(0);
    expect(m.release(20)).toBe('tap');
    m.press(TOP + 300, 100, GRIP_X - 1);
    m.move(TOP + 200, 110); // порог пройден, содержимое начинает ехать со следующего движения
    m.move(TOP + 100, 120);
    expect(m.position).toBe(100);
    expect(m.release(125)).toBe('drag');
    m.tick(16);
    expect(m.position).toBeGreaterThan(100);
  });

  it('контент не длиннее области: индикатора нет, полоса — обычная область', () => {
    const m = make(VIEW - 40);
    m.press(TOP + 100, 0, inGrip);
    expect(m.isGripping).toBe(false);
    expect(m.release(10)).toBe('tap');
  });

  it('без геометрии (старые вызовы press(y, t)) полосы нет; колесо работает как раньше', () => {
    const m = new ScrollModel(VIEW, CONTENT);
    m.press(100, 0, inGrip);
    expect(m.isGripping).toBe(false);
    m.cancel();
    const g = make();
    g.wheel(300);
    expect(g.position).toBe(300);
  });

  it('inGrip: границы полосы и области', () => {
    const m = make();
    expect(m.inGrip(GRIP_X, TOP)).toBe(true);
    expect(m.inGrip(GRIP_X - 1, TOP + 10)).toBe(false);
    expect(m.inGrip(inGrip, TOP - 1)).toBe(false);
    expect(m.inGrip(inGrip, TOP + VIEW + 1)).toBe(false);
  });
});

describe('ленивая сетка карточек', () => {
  it('17 рядов при «Все» дают 3048 px (STYLE) и 50 карточек — 17 рядов', () => {
    expect(gridContentHeight(50, grid)).toBe(3048);
    expect(gridContentHeight(0, grid)).toBe(0);
  });

  it('в окне 620 px на старте видно 4 ряда (≤ 12 карточек), в середине — не больше 5 рядов', () => {
    expect(visibleRows(0, 620, 50, grid)).toEqual({ first: 0, last: 3 });
    expect(visibleIndices(0, 620, 50, grid)).toHaveLength(12);
    const mid = visibleRows(1000, 620, 50, grid);
    expect(mid && mid.last - mid.first + 1).toBeLessThanOrEqual(5);
  });

  it('ряд виден, пока его низ хотя бы на пиксель в окне; последний ряд заканчивает список', () => {
    // ряд 0 уходит, когда offset ≥ высота ряда (168)
    expect(visibleRows(167, 620, 50, grid)?.first).toBe(0);
    expect(visibleRows(168, 620, 50, grid)?.first).toBe(1);
    const end = visibleIndices(3048 - 620, 620, 50, grid);
    expect(end[end.length - 1]).toBe(49);
    expect(visibleIndices(0, 620, 0, grid)).toEqual([]);
  });

  it('позиции ячеек: 3 в ряд, поля 24, зазор 12', () => {
    expect(cellPos(0, grid)).toEqual({ x: 24, y: 0 });
    expect(cellPos(1, grid)).toEqual({ x: 192, y: 0 });
    expect(cellPos(2, grid)).toEqual({ x: 360, y: 0 });
    expect(cellPos(3, grid)).toEqual({ x: 24, y: 180 });
  });
});

describe('фильтры и счётчики чипов', () => {
  const data = (counts: Record<string, number>, unseen: string[] = [], released = catalog.released): AtlasData => ({
    released,
    counts,
    unseen: new Set(unseen),
  });

  it('9 чипов: «Все» + 8 типов; счётчики «открыто/всего» по выпущенным видам', () => {
    expect(FILTERS).toHaveLength(9);
    const chips = chipViews(data(speciesUpTo(1)));
    const all = chips.find((c) => c.id === 'all');
    expect(all).toMatchObject({ opened: 8, total: 73 });
    expect(chips.filter((c) => c.id !== 'all').reduce((n, c) => n + c.total, 0)).toBe(73);
    expect(chips.find((c) => c.id === 'comet')?.opened).toBe(2);
  });

  it('красная точка — только у типа с NEW; сокращённый релиз меняет знаменатель', () => {
    const rock = catalog.byId('planet-rock');
    expect(rock?.kind).toBe('planet');
    const chips = chipViews(data({ 'planet-rock': 1 }, ['planet-rock']));
    expect(chips.filter((c) => c.hasNew).map((c) => c.id).sort()).toEqual(['all', 'planet']);
    const three = catalog.all.filter((s) => s.sector <= 3);
    expect(atlasTotals(data({}, [], three)).m).toBe(32);
  });

  it('порядок карточек — по сектору, затем по каталогу; фильтр оставляет один тип', () => {
    const order = orderedSpecies(catalog.released);
    for (let i = 1; i < order.length; i++) expect(order[i]?.sector ?? 0).toBeGreaterThanOrEqual(order[i - 1]?.sector ?? 0);
    const planets = cardViews(data({}), 'planet');
    expect(planets.every((c) => c.kind === 'planet')).toBe(true);
    expect(planets).toHaveLength(20);
    expect(cardViews(data({}), 'all')).toHaveLength(73);
  });

  it('карточка: открыта, NEW до просмотра, счётчик ×N; закрытая сохраняет тир', () => {
    const cards = cardViews(data({ 'planet-rock': 3 }, ['planet-rock']), 'all');
    const rock = cards.find((c) => c.id === 'planet-rock');
    expect(rock).toMatchObject({ opened: true, isNew: true, count: 3 });
    const rare = cards.find((c) => c.tier === 'rare');
    expect(rare).toMatchObject({ opened: false, isNew: false });
    expect(cards.some((c) => c.tier === 'legend' && !c.opened)).toBe(true);
  });

  it('данные ядра: unseenIds и snapshot дают то же, что читает экран', () => {
    const core = makeCore();
    popBody(core, spawnedBody(core.tick(16)).id);
    const d: AtlasData = { released: core.catalog.released, counts: core.snapshot().species, unseen: new Set(core.unseenIds()) };
    expect(cardViews(d, 'all').filter((c) => c.isNew)).toHaveLength(1);
    expect(atlasTotals(d)).toEqual({ n: 1, m: 73 });
  });
});

describe('строка сектора', () => {
  it('«Купить» с α .5, пока пыли не хватает; «Здесь», «Открыт», замок', () => {
    const poor = makeCore(saveJson({ dust: 0 }));
    const rows = poor.sectorRows().map(sectorRowView);
    expect(rows.map((r) => r.action)).toEqual(['here', 'buy', 'locked', 'locked', 'locked']);
    expect(rows[1]).toMatchObject({ dimmed: true, price: config.sectors[1]?.price });
    const rich = makeCore(saveJson({ dust: 200 }));
    expect(rich.sectorRows().map(sectorRowView)[1]).toMatchObject({ action: 'buy', dimmed: false });
    const open = makeCore(saveJson({ sectors: [1, 2], sector: 1 })).sectorRows().map(sectorRowView);
    expect(open.map((r) => r.action)).toEqual(['here', 'fly', 'buy', 'locked', 'locked']);
  });

  it('прогресс «N/K»: при N = K — complete (зелёный); строки вне релиза скрыты', () => {
    const all1 = makeCore(saveJson({ species: speciesUpTo(1) })).sectorRows().map(sectorRowView);
    expect(all1[0]?.progress).toEqual({ n: 8, k: 8, complete: true });
    expect(all1[1]?.progress).toEqual({ n: 0, k: 10, complete: false });
  });

  it('при release.sectors = 3 строки 4 и 5 скрыты', () => {
    const core = makeCore(null, 1, withConfig((c) => ({ ...c, release: { ...c.release, sectors: 3 } })));
    expect(core.sectorRows().map((r) => r.id)).toEqual([1, 2, 3]);
  });
});

describe('плитки тем и строки треков по данным ядра', () => {
  it('тема: бесплатные открыты, выбранная — current; закрытая — цена и rewarded только при доступной рекламе', () => {
    const core = makeCore(saveJson({ dust: 100 }));
    const views = core.themeItems().map((i) => itemView(i, core.status().dust, true));
    expect(views[0]).toMatchObject({ state: 'current', showBuy: false, showRewarded: false });
    expect(views[1]).toMatchObject({ state: 'owned' });
    expect(views[2]).toMatchObject({ state: 'buy', price: 300, canAfford: false, showBuy: true, showRewarded: true });
    const noAds = core.themeItems().map((i) => itemView(i, 100, false));
    expect(noAds[2]?.showRewarded).toBe(false);
  });

  it('трек: «Открыть за рекламу» только при цене ≤ adUnlockMaxPrice', () => {
    const core = makeCore(saveJson({ dust: 100000 }));
    const views = core.trackItems().map((i) => itemView(i, core.status().dust, true));
    expect(views[0]).toMatchObject({ state: 'current' });
    const limit = config.music.adUnlockMaxPrice;
    views.slice(1).forEach((v) => expect(v.showRewarded).toBe(v.price <= limit));
    expect(views.some((v) => v.showRewarded)).toBe(true);
    expect(views.some((v) => !v.showRewarded && v.state === 'buy')).toBe(true);
    expect(views[1]?.canAfford).toBe(true);
  });

  it('купленная тема применяется и отражается в плитках; выбор трека пишет поле music в сейв', () => {
    const core = makeCore(saveJson({ dust: 5000 }));
    core.buyTheme('aurora');
    expect(core.themeItems().find((i) => i.id === 'aurora')?.current).toBe(true);
    core.buyTrack('space-echo');
    core.selectTrack('calm-ambient');
    expect(core.snapshot().music).toMatchObject({ current: 'calm-ambient' });
    expect(core.snapshot().music?.owned).toContain('space-echo');
  });
});

describe('Fade: переход по времени игры', () => {
  it('идёт от 0 до 1 за заданное время и стоит, пока dt не приходит', () => {
    const f = new Fade();
    expect(f.progress).toBe(1);
    f.start(400);
    expect(f.active).toBe(true);
    expect(f.progress).toBe(0);
    f.tick(200);
    expect(f.progress).toBe(0.5);
    f.tick(1000);
    expect(f.progress).toBe(1);
    expect(f.active).toBe(false);
  });

  it('нулевая длительность — мгновенно', () => {
    const f = new Fade();
    f.start(0);
    expect(f.active).toBe(false);
    expect(f.progress).toBe(1);
  });
});
