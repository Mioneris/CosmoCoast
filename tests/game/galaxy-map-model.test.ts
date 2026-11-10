// Карта галактики: состояния областей, край тумана, hit-тест, выбор и плашка, кадры покупки (STYLE «Карта галактики»).
import { describe, expect, it } from 'vitest';
import { GALAXY_MAP } from '../../src/game/layout';
import { breathAlpha, flickerAlpha, fogEdge, fogEdgeAfter, galaxyMapView, hitRegion, plateOffset, plateView, purchaseFrame, selectOnTap } from '../../src/game/model/galaxy-map-model';
import { sectorRowView } from '../../src/game/model/shop-model';
import { makeCore, saveJson } from '../core/helpers';

const M = GALAXY_MAP;
const price = (id: number): number => makeCore(saveJson({ species: { 'comet-ice': 1 } })).sectorRows().find((r) => r.id === id)?.price ?? 0;

function rowOf(core: ReturnType<typeof makeCore>, id: number) {
  const row = core.sectorRows().find((r) => r.id === id);
  if (!row) throw new Error(`нет строки сектора ${id}`);
  return row;
}

function viewFor(sectors: number[], current: number, dust = 0) {
  const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors, sector: current, dust }));
  return { core, view: galaxyMapView(core.sectorRows(), 5) };
}
const states = (v: ReturnType<typeof galaxyMapView>) => v.regions.map((r) => r.state);

describe('состояния областей', () => {
  it('открыт только сектор 1: он текущий, 2 — следующий, 3–5 закрыты', () => {
    expect(states(viewFor([1], 1).view)).toEqual(['current', 'next', 'closed', 'closed', 'closed']);
  });

  it('открыты 1–2: текущий может быть не максимальный', () => {
    expect(states(viewFor([1, 2], 2).view)).toEqual(['open', 'current', 'next', 'closed', 'closed']);
    expect(states(viewFor([1, 2], 1).view)).toEqual(['current', 'open', 'next', 'closed', 'closed']);
  });

  it('открыты 1–3 и все пять; при всех — следующей нет', () => {
    expect(states(viewFor([1, 2, 3], 3).view)).toEqual(['open', 'open', 'current', 'next', 'closed']);
    expect(states(viewFor([1, 2, 3, 4, 5], 5).view)).toEqual(['open', 'open', 'open', 'open', 'current']);
  });

  it('невыпущенные (release < 5) — notReleased: без свечения, подписи и сцены', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2] }));
    const v = galaxyMapView(core.sectorRows(), 3);
    const r4 = v.regions[3];
    expect(r4).toMatchObject({ state: 'notReleased', label: null, glow: null, sceneVisible: false });
  });
});

describe('подписи и свечения', () => {
  it('открытая — название N/K (текущая отмечена); следующая — цена с признаком «хватает пыли»; прочие закрытые без подписи', () => {
    const poor = viewFor([1, 2], 2, 0).view.regions;
    expect(poor[0]?.label).toMatchObject({ kind: 'open', sector: 1, current: false });
    expect(poor[1]?.label).toMatchObject({ kind: 'open', sector: 2, current: true });
    expect(poor[2]?.label).toEqual({ kind: 'price', price: price(3), affordable: false });
    expect(poor[3]?.label).toBeNull();
    const rich = viewFor([1, 2], 2, price(3)).view.regions;
    expect(rich[2]?.label).toEqual({ kind: 'price', price: price(3), affordable: true });
  });

  it('свечение: закрытые ×1, следующая ×1,8, открытые и текущая без свечения; подсветка только у текущей', () => {
    const v = viewFor([1, 2], 2).view.regions;
    expect(v.map((r) => r.glow)).toEqual([null, null, M.glow.nextBoost, 1, 1]);
    expect(v.map((r) => r.highlighted)).toEqual([false, true, false, false, false]);
    expect(v.map((r) => r.sceneVisible)).toEqual([true, true, false, false, false]);
  });
});

describe('край тумана', () => {
  it('edge = y центра максимального открытого − 70: 652 / 534 / 416 / 298; куплено всё — тумана нет', () => {
    expect(viewFor([1], 1).view.edge).toBe(652);
    expect(viewFor([1, 2], 1).view.edge).toBe(534);
    expect(viewFor([1, 2, 3], 3).view.edge).toBe(416);
    expect(viewFor([1, 2, 3, 4], 2).view.edge).toBe(298);
    expect(viewFor([1, 2, 3, 4, 5], 5).view.edge).toBeNull();
  });

  it('при release < 5 туман кончается, когда куплены все выпущенные', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors: [1, 2, 3] }));
    expect(galaxyMapView(core.sectorRows(), 3).edge).toBeNull();
    expect(fogEdge(galaxyMapView(core.sectorRows(), 5).regions, 5)).toBe(416);
  });

  it('fogEdgeAfter: край для максимального N; после последнего сектора — за верхом области', () => {
    expect(fogEdgeAfter(2, 5)).toBe(534);
    expect(fogEdgeAfter(4, 5)).toBe(298);
    expect(fogEdgeAfter(5, 5)).toBe(M.top - M.edgeGone);
    expect(fogEdgeAfter(3, 3)).toBeLessThan(M.top);
  });
});

describe('hit-тест', () => {
  it('круг r 64 вокруг центра; вне кругов — null; зоны не пересекаются (между центрами > 2r; у STYLE «≈187», фактически 186,9)', () => {
    for (const r of M.regions) {
      expect(hitRegion(r.x, r.y)).toBe(r.id);
      expect(hitRegion(r.x + 63, r.y)).toBe(r.id);
      expect(hitRegion(r.x + 65, r.y)).toBeNull();
    }
    for (const a of M.regions) for (const b of M.regions) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2 * M.hitRadius);
    expect(hitRegion(270, 880)).toBeNull();
  });

  it('область под туманом тоже ловит тап (подпись не нужна)', () => {
    const { view } = viewFor([1], 1);
    expect(hitRegion(M.regions[2]?.x ?? 0, M.regions[2]?.y ?? 0)).toBe(3);
    expect(view.regions[2]?.state).toBe('closed');
  });
});

describe('выбор области и плашка', () => {
  const { view } = viewFor([1, 2], 2);
  it('тап открывает; по той же — закрывает; по другой — переключает; по пустому — закрывает', () => {
    expect(selectOnTap(null, 3, view.regions)).toBe(3);
    expect(selectOnTap(3, 3, view.regions)).toBeNull();
    expect(selectOnTap(3, 1, view.regions)).toBe(1);
    expect(selectOnTap(3, null, view.regions)).toBeNull();
  });

  it('невыпущенный сектор плашки не открывает', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 } }));
    const v = galaxyMapView(core.sectorRows(), 3);
    expect(selectOnTap(null, 5, v.regions)).toBeNull();
  });

  it('кнопка плашки = кнопка строки сектора во всех состояниях', () => {
    const cases: [number[], number, number][] = [[[1], 1, 0], [[1, 2], 2, 0], [[1, 2], 1, 9999], [[1, 2, 3], 1, 0]];
    for (const [sectors, cur, dust] of cases) {
      const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, sectors, sector: cur, dust }));
      for (const row of core.sectorRows()) expect(plateView(row)).toEqual(sectorRowView(row));
    }
  });

  it('после покупки (fresh) плашка показывает «Поехали!»', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price(2) }));
    expect(plateView(rowOf(core, 2)).action).toBe('buy');
    core.buySector(2);
    expect(plateView(rowOf(core, 2)).action).toBe('go');
  });
});

describe('кадры анимации', () => {
  it('покупка: край sineInOut за 1,2 с; свечение гаснет за 0,6 с; сцена проявляется за последние 0,8 с', () => {
    const at = (ms: number) => purchaseFrame(652, 534, ms);
    expect(at(0)).toMatchObject({ edge: 652, glowAlpha: 1, sceneAlpha: 0, done: false });
    expect(at(600).edge).toBeCloseTo(593);
    expect(at(600).glowAlpha).toBe(0);
    expect(at(399).sceneAlpha).toBe(0);
    expect(at(800).sceneAlpha).toBeCloseTo(0.5);
    expect(at(1200)).toMatchObject({ edge: 534, glowAlpha: 0, sceneAlpha: 1, done: true });
    // монотонно, без выхода за концы
    let prev = 652;
    for (let t = 0; t <= 1200; t += 40) {
      const e = at(t).edge;
      expect(e).toBeLessThanOrEqual(prev + 1e-9);
      prev = e;
    }
  });

  it('дыхание подсветки .55↔.85 (4 с); мерцание закрытых .85↔1 (6 с), фазы у областей разные', () => {
    expect(breathAlpha(0)).toBeCloseTo(M.current.breathMin);
    expect(breathAlpha(2000)).toBeCloseTo(M.current.breathMax);
    for (let t = 0; t < 12000; t += 123) {
      expect(flickerAlpha(t, 3)).toBeGreaterThanOrEqual(M.glow.flickerMin - 1e-9);
      expect(flickerAlpha(t, 3)).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(flickerAlpha(1000, 3)).not.toBeCloseTo(flickerAlpha(1000, 4));
  });

  it('плашка: выезд 200 мс ease-out от высоты до 0, скрытие 150 мс до высоты', () => {
    const h = M.plate.height;
    expect(plateOffset('showing', 0, h)).toBe(h);
    expect(plateOffset('showing', M.plate.slideMs, h)).toBe(0);
    expect(plateOffset('showing', 50, h)).toBeLessThan(h * 0.5 + h * 0.2);
    expect(plateOffset('hiding', 0, h)).toBe(0);
    expect(plateOffset('hiding', M.plate.hideMs, h)).toBe(h);
  });
});
