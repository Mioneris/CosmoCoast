// Видимая область и резкость: зона 540×960 по центру окна любой формы, фон закрывает всё окно,
// холст совпадает с пикселями экрана (окно × min(DPR, 2)).
import { describe, expect, it } from 'vitest';
import { ZONE } from '../src/game/layout';
import { MAX_DEVICE_PIXEL_RATIO, clampDevicePixelRatio, renderScale } from '../src/game/render-scale';
import { visibleWorld } from '../src/game/view/viewport';

/** Размер игры в режиме Scale.EXPAND (как в Phaser ScaleManager): база растягивается по одной оси. */
function expandedGameSize(windowW: number, windowH: number, baseW: number, baseH: number): [number, number] {
  const sx = windowW / baseW;
  const sy = windowH / baseH;
  return sx < sy ? [baseW, windowH / sx] : [windowW / sy, baseH];
}

const WINDOWS: Record<string, [number, number, number]> = {
  'телефон 360×780, DPR 3': [360, 780, 3],
  'телефон 412×915, DPR 2.625': [412, 915, 2.625],
  '640×640': [640, 640, 1],
  '1280×720': [1280, 720, 1],
  '1880×935 (окно браузера)': [1880, 935, 1],
  '1920×1080, DPR 1.25': [1920, 1080, 1.25],
  '9:21 (412×961)': [412, 961, 2],
  '21:9 (2520×1080)': [2520, 1080, 1],
};

describe('окна разной формы', () => {
  for (const [name, [w, h, dpr]] of Object.entries(WINDOWS)) {
    const k = renderScale(w, h, dpr);
    const [gw, gh] = expandedGameSize(w, h, ZONE.width * k, ZONE.height * k);

    it(`${name}: холст = окно × min(DPR, 2) — пиксели экрана 1:1`, () => {
      const pixelRatio = clampDevicePixelRatio(dpr);
      expect(gw).toBeCloseTo(w * pixelRatio, 6);
      expect(gh).toBeCloseTo(h * pixelRatio, 6);
    });

    it(`${name}: зона целиком видна и по центру, видимая область повторяет пропорции окна`, () => {
      const view = visibleWorld(gw, gh);
      expect(view.scale).toBeCloseTo(k, 6);
      expect(view.x).toBeLessThanOrEqual(1e-9);
      expect(view.y).toBeLessThanOrEqual(1e-9);
      expect(view.x + view.width).toBeGreaterThanOrEqual(ZONE.width - 1e-9);
      expect(view.y + view.height).toBeGreaterThanOrEqual(ZONE.height - 1e-9);
      expect(view.x + view.width / 2).toBeCloseTo(ZONE.centerX);
      expect(view.y + view.height / 2).toBeCloseTo(ZONE.centerY);
      expect(view.width / view.height).toBeCloseTo(w / h);
    });
  }
});

describe('renderScale', () => {
  it('DPR ограничен сверху двойкой, мусорный DPR считается 1', () => {
    expect(clampDevicePixelRatio(3)).toBe(MAX_DEVICE_PIXEL_RATIO);
    expect(clampDevicePixelRatio(1.5)).toBe(1.5);
    expect(clampDevicePixelRatio(Number.NaN)).toBe(1);
    expect(clampDevicePixelRatio(0)).toBe(1);
  });

  it('зона вписывается в окно: решает более тесная сторона', () => {
    expect(renderScale(540, 960, 1)).toBe(1);
    expect(renderScale(1920, 960, 1)).toBe(1); // упор в высоту
    expect(renderScale(270, 2000, 2)).toBe(1); // упор в ширину: 0.5 × 2
    expect(renderScale(0, 0, 1)).toBe(1); // окно ещё не измерено
  });
});
