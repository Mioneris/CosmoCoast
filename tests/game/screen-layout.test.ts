// Раскладка экранов Ф27: портрет — прежние числа, ландшафт — числа STYLE «Экраны в ландшафте (Ф27)», без пересечений и внутри зоны.
import { describe, expect, it } from 'vitest';
import { ATLAS_LAYOUT, GALAXY_MAP, SCREEN_LAYOUT, THEMES_LAYOUT, boxesOverlap, type Box } from '../../src/game/layout';
import { centeredLeft, contentWidth, gridColumns, musicColumns, musicRowWidth, themeColumns } from '../../src/game/model/screen-columns';
import { FILTERS } from '../../src/game/model/atlas-model';
import { landscapeBoxes, screenLayoutFor, themeTilePos, themeTilesHeight } from '../../src/game/screen-layout';

const WIDTHS = [702, 760, 800, 900, 960, 1056, 1100, 1170, 1260] as const;
const inside = (b: Box, w: number, h: number): boolean => b.x >= 0 && b.y >= 0 && b.x + b.width <= w && b.y + b.height <= h;

describe('screenLayoutFor(portrait): прежние числа Ф25', () => {
  const p = screenLayoutFor('portrait');

  it('шапка, вкладки, чипы', () => {
    expect(p.header.title).toEqual(SCREEN_LAYOUT.title);
    expect(p.header.close).toEqual(SCREEN_LAYOUT.close);
    expect(p.header.goal).toMatchObject({ x: 32, y: 96, afterCounter: false });
    expect(p.tabs.boxes).toEqual([
      { x: 24, y: 116, width: 156, height: 56 },
      { x: 192, y: 116, width: 156, height: 56 },
      { x: 360, y: 116, width: 156, height: 56 },
    ]);
    expect(p.chips.boxes.all).toEqual({ x: 24, y: 188, width: 192, height: 52 });
    expect(p.chips.boxes.comet).toEqual({ x: 224, y: 188, width: 92, height: 52 });
    expect(p.chips.boxes.planet).toEqual({ x: 424, y: 188, width: 92, height: 52 });
    expect(p.chips.boxes.asteroid).toEqual({ x: 24, y: 248, width: 92, height: 52 });
    expect(p.chips.boxes.ship).toEqual({ x: 424, y: 248, width: 92, height: 52 });
    expect(p.chips).toMatchObject({ iconPx: 24, iconX: 7, textGap: 4, dotSize: 12, fontSize: 18 });
  });

  it('области, сетка, музыка, карта, плашка и «Темы» равны прежним константам', () => {
    expect(p.cards.area).toEqual(ATLAS_LAYOUT.cardsArea);
    expect(p.cards.grid).toEqual(ATLAS_LAYOUT.grid);
    expect(p.music.area).toEqual(ATLAS_LAYOUT.musicArea);
    expect(p.music).toMatchObject({ columns: 1, rowWidth: 496, left: 22, gap: 12 });
    expect(p.sectors.area).toEqual(ATLAS_LAYOUT.sectorsArea);
    expect(p.sectors).toMatchObject({ mapLeft: 0, mapHeight: 748, plateTopInArea: 612 });
    expect(p.sectors.plate).toEqual({ x: 22, y: 800, width: 496, height: 132 });
    expect(p.themes.area).toEqual(THEMES_LAYOUT.area);
    expect(p.themes.tile).toMatchObject({ columns: 2, left: 24, width: 240, height: 300, gap: 12, bodyPx: 100, bodyCy: 62, lockY: 40, footerHeight: 96, nameSize: 30, nameDy: 28, statusSize: 24, statusDy: 28 });
    expect(p.themes.tile.rewarded).toEqual({ y: 124, height: 56, margin: 16 });
    expect(GALAXY_MAP.top).toBe(p.sectors.area.y);
  });

  it('плитки «Тем» в портрете: две колонки, высота 3 рядов по 300', () => {
    expect(themeTilePos(3, p.themes.tile)).toEqual({ x: 276, y: 312 });
    expect(themeTilesHeight(5, p.themes.tile)).toBe(3 * 300 + 2 * 12);
  });

  it('тост экрана как в HUD', () => {
    expect(p.toast).toEqual({ atlasCx: 270, themesCx: 270, cy: 258, cyPlate: 258 });
  });
});

describe('колонки ландшафта (STYLE)', () => {
  it('карточки: 3 / 3 / 4 / 5 / 6 при W 702 / 800 / 960 / 1170 / 1260', () => {
    expect([702, 800, 960, 1056, 1170, 1260].map(gridColumns)).toEqual([3, 3, 4, 5, 5, 6]);
  });
  it('музыка: 2 колонки с W 1056, ширина строки зажата 420..560', () => {
    expect([702, 800, 960, 1055, 1056, 1170, 1260].map(musicColumns)).toEqual([1, 1, 1, 1, 2, 2, 2]);
    for (const w of WIDTHS) {
      const rw = musicRowWidth(w);
      expect(rw).toBeGreaterThanOrEqual(420);
      expect(rw).toBeLessThanOrEqual(560);
    }
    expect(musicRowWidth(1056)).toBe(420);
    expect(musicRowWidth(1260)).toBe(522);
    expect(musicRowWidth(702)).toBe(498);
  });
  it('«Темы»: 2 / 3 / 4 / 4 колонки при W 702 / 960 / 1170 / 1260', () => {
    expect([702, 800, 960, 1170, 1260].map(themeColumns)).toEqual([2, 3, 3, 4, 4]);
  });
  it('centeredLeft целый и держит группу внутри ширины', () => {
    expect(centeredLeft(188, 498, 492)).toBe(191);
    expect(contentWidth(702)).toBe(498);
  });
});

describe('screenLayoutFor(landscape): числа STYLE, без пересечений и внутри зоны', () => {
  it('шапка, рейка, чипы', () => {
    const l = screenLayoutFor('landscape', 1000);
    expect(l.zoneHeight).toBe(540);
    expect(l.header.title).toMatchObject({ x: 24, y: 40 });
    expect(l.header.close).toMatchObject({ cx: 944, cy: 40, size: 64 });
    expect(l.header.goal).toMatchObject({ afterCounter: true, maxRight: 896 });
    expect(l.tabs.boxes).toEqual([
      { x: 24, y: 84, width: 152, height: 50 },
      { x: 24, y: 140, width: 152, height: 50 },
      { x: 24, y: 196, width: 152, height: 50 },
    ]);
    expect(l.chips.boxes.all).toEqual({ x: 24, y: 258, width: 152, height: 44 });
    expect(l.chips.boxes.comet).toEqual({ x: 24, y: 308, width: 73, height: 44 });
    expect(l.chips.boxes.star).toEqual({ x: 103, y: 308, width: 73, height: 44 });
    expect(l.chips.boxes.ship).toEqual({ x: 103, y: 458, width: 73, height: 44 });
    expect(l.chips).toMatchObject({ iconPx: 20, iconX: 5, fontSize: 16 });
  });

  it('область x 176..W, y 84..516; низ рейки (502) выше низа зоны', () => {
    for (const w of WIDTHS) {
      const l = screenLayoutFor('landscape', w);
      expect(l.cards.area).toEqual({ x: 176, y: 84, width: w - 176, height: 432 });
      expect(l.music.area).toEqual(l.cards.area);
      expect(l.sectors.area).toEqual(l.cards.area);
      expect(l.themes.area).toEqual({ x: 0, y: 84, width: w, height: 432 });
    }
  });

  for (const w of WIDTHS) {
    it(`W ${w}: коробки шапки, рейки, чипов и области не пересекаются и лежат в зоне`, () => {
      const l = screenLayoutFor('landscape', w);
      const boxes = Object.entries(landscapeBoxes(l));
      for (const [name, b] of boxes) expect(inside(b, w, 540), name).toBe(true);
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const [na, a] = boxes[i] as [string, Box];
          const [nb, b] = boxes[j] as [string, Box];
          expect(boxesOverlap(a, b), `${na} × ${nb}`).toBe(false);
        }
      }
      // «Все» и 8 типов — ровно набор фильтров
      expect(Object.keys(l.chips.boxes).sort()).toEqual([...FILTERS].sort());
    });

    it(`W ${w}: сетка карточек, строки музыки, плитки «Тем» и плашка внутри своих областей`, () => {
      const l = screenLayoutFor('landscape', w);
      const g = l.cards.grid;
      const gridRight = g.marginX + g.columns * g.cellWidth + (g.columns - 1) * g.gap;
      expect(g.marginX).toBeGreaterThanOrEqual(188);
      expect(gridRight).toBeLessThanOrEqual(w - 16);
      const m = l.music;
      const musicRight = m.left + m.columns * m.rowWidth + (m.columns - 1) * m.gap;
      expect(m.left).toBeGreaterThanOrEqual(188);
      expect(musicRight).toBeLessThanOrEqual(w - 16);
      const t = l.themes.tile;
      const tilesRight = t.left + t.columns * t.width + (t.columns - 1) * t.gap;
      expect(t.left).toBeGreaterThanOrEqual(0);
      expect(tilesRight).toBeLessThanOrEqual(w);
      // плашка карты: 132 высотой, низ на 12 px выше низа области (y 372..504), шире 496 не бывает
      const p = l.sectors.plate;
      expect(p.y + p.height).toBe(504);
      expect(p.width).toBe(Math.min(496, w - 208));
      expect(p.x).toBeGreaterThanOrEqual(l.sectors.area.x);
      expect(p.x + p.width).toBeLessThanOrEqual(w);
      expect(l.sectors.plateTopInArea).toBe(288);
      // карта 540 по центру области
      expect(l.sectors.mapLeft).toBe(Math.floor((176 + w) / 2 - 270));
      // тосты: центр области и выше плашки
      expect(l.toast.cy).toBe(486);
      expect(l.toast.cyPlate).toBeLessThan(p.y);
    });
  }

  it('плитки «Тем» и сетка перекладываются: каждая плитка в своей колонке и ряду', () => {
    const l = screenLayoutFor('landscape', 1260);
    const t = l.themes.tile;
    expect(t.columns).toBe(4);
    expect(themeTilePos(4, t)).toEqual({ x: t.left, y: 208 + 12 });
    expect(themeTilesHeight(5, t)).toBe(2 * 208 + 12);
  });
});
