// Раскладки по ориентации (Ф26): портрет — прежние числа (снимок Ф25), ландшафт — без пересечений и в пределах HUD-зоны.
import { describe, expect, it } from 'vitest';
import snapshot from '../fixtures/portrait-layout-f25.json';
import { MIN_BUTTON_PX, boxesOverlap, centered, discoveryLabelBox, hudButtonBoxes, layoutFor, type Box } from '../../src/game/layout';
import { config } from '../../src/data';

const WIDTHS = [702, 800, 960, 1170, 1260];
const margin = config.orientation.landscape.margin;

describe('layoutFor(portrait)', () => {
  it('те же числа, что и до Ф26 (снимок констант Ф25)', () => {
    const set = layoutFor('portrait');
    expect(set.hud).toEqual(snapshot.HUD_LAYOUT);
    expect(set.jump).toEqual(snapshot.JUMP_LAYOUT);
    expect(set.pause).toEqual(snapshot.PAUSE_LAYOUT);
    expect(set.boot).toEqual(snapshot.BOOT_LAYOUT);
    expect([set.zoneWidth, set.zoneHeight]).toEqual([snapshot.ZONE.width, snapshot.ZONE.height]);
  });

  it('ширина зоны на портрет не влияет', () => {
    expect(layoutFor('portrait', 1260)).toEqual(layoutFor('portrait'));
  });
});

/** Все коробки HUD ландшафта, которые не должны пересекаться: кнопки, таблетки, чип, подпись, тост. */
function hudBoxes(width: number): Record<string, Box> {
  const set = layoutFor('landscape', width);
  const h = set.hud;
  const boxes = hudButtonBoxes(h);
  const chip = h.sectorChip;
  const label = discoveryLabelBox(h, h.discovery.labelWrap ?? 150, 52);
  return {
    ...boxes,
    dust: centered(h.dust.cx, h.dust.cy, h.dust.width, h.dust.height),
    chip: { x: chip.x, y: chip.y, width: chip.width, height: chip.height },
    label,
    toast: centered(h.toast.cx, h.toast.cy, h.toast.maxWidth, h.toast.height),
  };
}

describe('layoutFor(landscape): HUD', () => {
  for (const w of WIDTHS) {
    it(`ширина зоны ${w}: ни одной пары перекрывающихся коробок`, () => {
      const boxes = hudBoxes(w);
      const entries = Object.entries(boxes);
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const [na, a] = entries[i] as [string, Box];
          const [nb, b] = entries[j] as [string, Box];
          // тост показывается поверх свободной полосы поля и не делит место с кнопками
          expect(boxesOverlap(a, b), `${na} × ${nb}`).toBe(false);
        }
      }
    });

    it(`ширина зоны ${w}: коробки внутри HUD-зоны с отступом ${margin} (кроме кнопок паузы и звука с отступом ≥ 30)`, () => {
      const set = layoutFor('landscape', w);
      for (const [name, b] of Object.entries(hudBoxes(w))) {
        if (name === 'toast') continue;
        expect(b.x, name).toBeGreaterThanOrEqual(margin);
        expect(b.x + b.width, name).toBeLessThanOrEqual(w - margin);
        expect(b.y, name).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height, name).toBeLessThanOrEqual(set.zoneHeight);
      }
    });

    it(`ширина зоны ${w}: кнопки не меньше ${MIN_BUTTON_PX}, привязаны к краям и центру`, () => {
      const set = layoutFor('landscape', w);
      const b = hudButtonBoxes(set.hud);
      for (const [name, box] of Object.entries(b)) {
        if (name === 'jumpBar' || name === 'double') continue; // полоска и таблетка «×2» (56) — не круглые кнопки
        expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(MIN_BUTTON_PX);
      }
      expect(b.pause.x + b.pause.width / 2).toBe(56);
      expect(b.sound.x + b.sound.width / 2).toBe(w - 56);
      expect(b.discovery.x + b.discovery.width / 2).toBe(w / 2);
      expect(b.atlas.x + b.atlas.width / 2).toBe(60);
      expect(b.themes.x + b.themes.width / 2).toBe(w - 60);
      expect(b.double.x + b.double.width).toBe(w - margin);
    });
  }

  it('рейки: слева пауза → чип → «Атлас», справа звук → «×2» → «Темы», по центру пыль сверху и «Новый вид» снизу', () => {
    for (const w of WIDTHS) {
      const h = layoutFor('landscape', w).hud;
      expect(h.pause.cy).toBeLessThan(h.sectorChip.y);
      expect(h.sectorChip.y + h.sectorChip.height).toBeLessThan(h.atlas.cy - h.atlas.size / 2);
      expect(h.sound.cy).toBeLessThan(h.double.cy);
      expect(h.double.cy + h.double.height / 2).toBeLessThan(h.themes.cy - h.themes.size / 2);
      expect(h.dust.cy).toBeLessThan(h.jumpBar.cy);
      expect(h.discovery.cx).toBe(w / 2);
      // место под центральную кнопку «Новое тело»: нижняя полоса между «Атласом» и «Темами» свободна, кроме «Нового вида» и его подписи
      expect(h.discovery.cy - h.discovery.size / 2).toBeGreaterThan(h.jumpBar.cy + 100);
    }
  });

  it('иконки мельче портретных, тап-зоны не меньше 64', () => {
    const h = layoutFor('landscape', 960).hud;
    expect(h.pause.size).toBeLessThan(layoutFor('portrait').hud.pause.size);
    expect(h.atlas.size).toBeLessThan(layoutFor('portrait').hud.atlas.size);
    expect(h.discovery.size).toBeLessThan(layoutFor('portrait').hud.discovery.size);
    const z = hudButtonBoxes(h);
    expect(z.pause.width).toBe(MIN_BUTTON_PX);
    expect(z.sound.width).toBe(MIN_BUTTON_PX);
  });

  it('карточка оверлея и колонки внутри зоны, колонки не пересекаются, «×» в углу карточки', () => {
    for (const w of WIDTHS) {
      const { jump, zoneWidth } = layoutFor('landscape', w);
      const card = centered(jump.card.cx, jump.card.cy, jump.card.width, jump.card.height);
      expect(card.x).toBeGreaterThanOrEqual(24);
      expect(card.x + card.width).toBeLessThanOrEqual(zoneWidth - 24);
      const left = centered(jump.title.cx ?? 0, jump.title.cy, jump.title.maxWidth, 100);
      const goBox = centered(jump.go.cx, jump.go.cy, jump.go.width, jump.go.height);
      const rare = centered(jump.rare.cx, jump.rare.cy, jump.rare.width, jump.rare.height);
      const close = centered(jump.close.cx, jump.close.cy, jump.close.zone, jump.close.zone);
      expect(boxesOverlap(left, goBox), `${w}`).toBe(false);
      expect(boxesOverlap(left, rare), `${w}`).toBe(false);
      expect(boxesOverlap(goBox, rare)).toBe(false);
      expect(boxesOverlap(close, goBox)).toBe(false);
      expect(close.x + close.width).toBeCloseTo(card.x + card.width);
      for (const b of [goBox, rare, left]) {
        expect(b.x).toBeGreaterThanOrEqual(card.x);
        expect(b.x + b.width).toBeLessThanOrEqual(card.x + card.width);
        expect(b.y + b.height).toBeLessThanOrEqual(card.y + card.height);
      }
    }
  });

  it('при 960 карточка и колонки как в STYLE: 720, левая колонка в +190, правая в −190', () => {
    const { jump } = layoutFor('landscape', 960);
    expect(jump.card.width).toBe(720);
    const left = jump.card.cx - jump.card.width / 2;
    expect(jump.emblem.cx).toBe(left + 190);
    expect(jump.go.cx).toBe(left + jump.card.width - 190);
    expect([jump.go.width, jump.go.height, jump.rare.width, jump.rare.height]).toEqual([300, 88, 300, 72]);
  });
});
