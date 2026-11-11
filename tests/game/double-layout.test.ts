// Ф17: неактивная «Реклама ×2» — значок, «Реклама», иконка пыли, «×2» одной группой по центру; влезает в таблетку.
import { describe, expect, it } from 'vitest';
import en from '../../locales/en.json';
import ru from '../../locales/ru.json';
import { HUD_LAYOUT, hudButtonBoxes } from '../../src/game/layout';
import { doubleOfferLayout, splitDoubleLabel } from '../../src/game/model/double-layout';
import { groupFits } from '../../src/game/model/group-layout';

const d = HUD_LAYOUT.double;
// Ширины живым Nunito 800 в S (20 px), замер Ф17 (Playwright, canvas measureText): «Реклама» 84.9, «Ad» 27.2, «×2» 24.0
const WIDTH = { ru: { head: 84.9, tail: 24.0 }, en: { head: 27.2, tail: 24.0 } } as const;
const spec = { cx: d.cx, badgePx: d.badgePx, gemPx: d.gemPx, gap: d.gemGap };

describe('splitDoubleLabel', () => {
  it('иконка встаёт перед последним словом', () => {
    expect(splitDoubleLabel(ru['ui.rewarded.doubleShort'])).toEqual({ head: 'Реклама', tail: '×2' });
    expect(splitDoubleLabel(en['ui.rewarded.doubleShort'])).toEqual({ head: 'Ad', tail: '×2' });
    expect(splitDoubleLabel('×2')).toEqual({ head: '', tail: '×2' });
  });
});

describe('неактивная «×2»: группа в таблетке', () => {
  for (const lang of ['ru', 'en'] as const) {
    it(`${lang}: порядок значок → текст → пыль → «×2», группа по центру, влезает с полями ${d.padding}`, () => {
      const w = WIDTH[lang];
      const l = doubleOfferLayout(spec, w.head, w.tail);
      expect(l.head).not.toBeNull();
      expect(l.badge).toBeLessThan(l.head ?? 0);
      expect(l.head ?? 0).toBeLessThan(l.gem);
      expect(l.gem).toBeLessThan(l.tail);
      expect(l.group.left + l.group.width / 2).toBeCloseTo(d.cx, 9);
      expect(groupFits(l.group, d.width, d.padding)).toBe(true);
    });
  }
  it('в 176 русская группа с полями 12 не влезает (поэтому таблетка 208)', () => {
    const l = doubleOfferLayout(spec, WIDTH.ru.head, WIDTH.ru.tail);
    expect(groupFits(l.group, 176, 12)).toBe(false);
    expect(d.width).toBe(208);
  });
  it('правый край 516 и высота прежние; одно слово — без подписи', () => {
    const b = hudButtonBoxes().double;
    expect(b.x + b.width).toBe(516);
    expect(b.height).toBe(56);
    expect(doubleOfferLayout(spec, 0, 24).head).toBeNull();
  });
});
