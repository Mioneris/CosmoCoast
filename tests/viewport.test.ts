// Видимая область: зона 540×960 по центру окна любой формы, фон закрывает всё окно.
import { describe, expect, it } from 'vitest';
import { ZONE } from '../src/game/layout';
import { MAX_RENDER_SCALE, renderScale } from '../src/game/render-scale';
import { visibleWorld } from '../src/game/view/viewport';

/** Размер игры в режиме Scale.EXPAND (как в Phaser ScaleManager): база растягивается по одной оси. */
function expandedGameSize(windowW: number, windowH: number, baseW: number, baseH: number): [number, number] {
  const sx = windowW / baseW;
  const sy = windowH / baseH;
  return sx < sy ? [baseW, windowH / sx] : [windowW / sy, baseH];
}

const WINDOWS: Record<string, [number, number]> = {
  'телефон 360×780': [360, 780],
  '640×640': [640, 640],
  '1280×720': [1280, 720],
  '1920×1080': [1920, 1080],
  '9:21 (412×961)': [412, 961],
  '21:9 (2520×1080)': [2520, 1080],
};

describe('visibleWorld', () => {
  for (const [name, [w, h]] of Object.entries(WINDOWS)) {
    for (const scale of [1, 2]) {
      it(`${name}, renderScale ${scale}: зона целиком видна и по центру, видимая область повторяет пропорции окна`, () => {
        const [gw, gh] = expandedGameSize(w, h, ZONE.width * scale, ZONE.height * scale);
        const view = visibleWorld(gw, gh, scale);
        expect(view.x).toBeLessThanOrEqual(0);
        expect(view.y).toBeLessThanOrEqual(0);
        expect(view.x + view.width).toBeGreaterThanOrEqual(ZONE.width);
        expect(view.y + view.height).toBeGreaterThanOrEqual(ZONE.height);
        expect(view.x + view.width / 2).toBeCloseTo(ZONE.centerX);
        expect(view.y + view.height / 2).toBeCloseTo(ZONE.centerY);
        expect(view.width / view.height).toBeCloseTo(w / h);
      });
    }
  }
});

describe('renderScale', () => {
  it('следует devicePixelRatio в пределах 1..2', () => {
    expect(renderScale(1)).toBe(1);
    expect(renderScale(1.5)).toBe(1.5);
    expect(renderScale(3)).toBe(MAX_RENDER_SCALE);
    expect(renderScale(0.5)).toBe(1);
    expect(renderScale(Number.NaN)).toBe(1);
  });
});
