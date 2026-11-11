import { describe, expect, it } from 'vitest';
import { centeredGroup, groupFits } from '../../src/game/model/group-layout';
import { HUD_LAYOUT } from '../../src/game/layout';

describe('centeredGroup', () => {
  it('группа симметрична относительно cx, зазор между элементами', () => {
    const g = centeredGroup(100, [28, 60], 8);
    expect(g.width).toBe(96);
    expect(g.left).toBe(52);
    expect(g.slots.map((s) => s.center)).toEqual([66, 118]);
    // левый край первого и правый край последнего равноудалены от центра
    expect(100 - g.left).toBe(g.left + g.width - 100);
  });

  it('одиночный элемент стоит в центре', () => {
    expect(centeredGroup(50, [20], 8).slots[0]?.center).toBe(50);
  });

  it('иконка 28 + самый длинный текст «×2 m:ss» влезает в таблетку 176 (запас на RU и EN — e2e f14 замеряет живой шрифт)', () => {
    const d = HUD_LAYOUT.double;
    // грубая оценка: «×2 3:00» в S (20 px), цифра ≈ 0,62 em, 7 знаков — с запасом 0,7 em
    const textWidth = 7 * 0.7 * d.fontSize;
    expect(groupFits(centeredGroup(d.cx, [d.gemPx, textWidth], d.gemGap), d.width, d.padding)).toBe(true);
  });

  it('не влезает — groupFits говорит нет', () => {
    expect(groupFits(centeredGroup(0, [28, 200], 8), 176, 14)).toBe(false);
  });
});
