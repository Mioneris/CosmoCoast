// Раскладки по ориентации (Ф26): портрет — прежние числа (снимок Ф25), ландшафт — без пересечений и в пределах HUD-зоны.
import { describe, expect, it } from 'vitest';
import snapshot from '../fixtures/portrait-layout-f25.json';
import { MIN_BUTTON_PX, boxesOverlap, hudFitFor, centered, discoveryLabelBox, hudButtonBoxes, layoutFor, type Box } from '../../src/game/layout';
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

const FITS = [1, 0.75, 0.5, 0.4];

/** Видимые коробки HUD ландшафта (как нарисованы): кнопки по их размеру, таблетки, чип, подпись, тост. */
function visualBoxes(width: number, fit = 1): Record<string, Box> {
  const h = layoutFor('landscape', width, fit).hud;
  const chip = h.sectorChip;
  const round = (b: { cx: number; cy: number; size: number }): Box => centered(b.cx, b.cy, b.size, b.size);
  return {
    pause: round(h.pause),
    sound: round(h.sound),
    atlas: round(h.atlas),
    themes: round(h.themes),
    discovery: round(h.discovery),
    jumpBar: centered(h.jumpBar.cx, h.jumpBar.cy, h.jumpBar.width, h.jumpBar.height),
    double: centered(h.double.cx, h.double.cy, h.double.width, h.double.height),
    dust: centered(h.dust.cx, h.dust.cy, h.dust.width, h.dust.height),
    chip: { x: chip.x, y: chip.y, width: chip.width, height: chip.height },
    label: discoveryLabelBox(h, h.discovery.labelWrap ?? 150, Math.round(h.discovery.labelFontSize * 2.4)),
    toast: centered(h.toast.cx, h.toast.cy, h.toast.maxWidth, h.toast.height),
  };
}

describe('layoutFor(landscape): HUD', () => {
  for (const fit of FITS) {
    for (const w of WIDTHS) {
      it(`сжатие ${fit}, ширина зоны ${w}: видимые коробки не пересекаются и лежат внутри зоны с отступом ${margin}`, () => {
        const set = layoutFor('landscape', w, fit);
        const entries = Object.entries(visualBoxes(w, fit));
        for (let i = 0; i < entries.length; i++) {
          const [na, a] = entries[i] as [string, Box];
          if (na !== 'toast') {
            expect(a.x, na).toBeGreaterThanOrEqual(margin);
            expect(a.x + a.width, na).toBeLessThanOrEqual(w - margin);
            expect(a.y, na).toBeGreaterThanOrEqual(0);
            expect(a.y + a.height, na).toBeLessThanOrEqual(set.zoneHeight);
          }
          for (let j = i + 1; j < entries.length; j++) {
            const [nb, b] = entries[j] as [string, Box];
            // тост показывается поверх свободной полосы поля и не делит место с кнопками
            expect(boxesOverlap(a, b), `${na} × ${nb}`).toBe(false);
          }
        }
      });

      it(`сжатие ${fit}, ширина зоны ${w}: тап-зоны кнопок не меньше ${MIN_BUTTON_PX}, не пересекаются, внутри окна`, () => {
        const set = layoutFor('landscape', w, fit);
        const b = hudButtonBoxes(set.hud);
        const buttons = ['pause', 'sound', 'atlas', 'themes', 'discovery'] as const;
        for (const name of buttons) {
          const box = b[name];
          expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(MIN_BUTTON_PX);
          expect(box.x, name).toBeGreaterThanOrEqual(0);
          expect(box.y, name).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width, name).toBeLessThanOrEqual(w);
          expect(box.y + box.height, name).toBeLessThanOrEqual(set.zoneHeight);
        }
        for (let i = 0; i < buttons.length; i++) {
          for (let j = i + 1; j < buttons.length; j++) expect(boxesOverlap(b[buttons[i] as (typeof buttons)[number]], b[buttons[j] as (typeof buttons)[number]]), `${buttons[i]} × ${buttons[j]}`).toBe(false);
        }
        expect(b.discovery.x + b.discovery.width / 2).toBe(w / 2);
        expect(b.double.x + b.double.width).toBe(w - margin);
        expect(Math.min(b.double.height, b.double.width)).toBeGreaterThanOrEqual(48);
      });
    }
  }

  it('сжатие HUD: на телефоне 1, на больших окнах меньше, пол 0,4, шаг 0,05', () => {
    expect(hudFitFor(0.72)).toBe(1);
    expect(hudFitFor(1)).toBe(1);
    expect(hudFitFor(1.33)).toBe(0.75);
    expect(hudFitFor(1.65)).toBe(0.6);
    expect(hudFitFor(2)).toBe(0.5);
    expect(hudFitFor(10)).toBe(0.4);
  });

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
      // сжатие: иконки на 1920×1080 (fit 0,5) вдвое меньше логически
      expect(layoutFor('landscape', w, 0.5).hud.pause.size).toBeLessThan(h.pause.size);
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
