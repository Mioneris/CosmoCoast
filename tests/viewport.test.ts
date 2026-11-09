// Холст пиксель в пиксель с экраном, зона 540×960 по центру окна любой формы, фон на всё окно,
// привязка к целому пикселю для чёткого текста.
import { describe, expect, it } from 'vitest';
import { ZONE } from '../src/game/layout';
import { config } from '../src/data';
import { MAX_DEVICE_PIXEL_RATIO, canvasPixelSize, clampDevicePixelRatio } from '../src/game/render-scale';
import { snapToPixel, visibleWorld } from '../src/game/view/viewport';

const WINDOWS: Record<string, [number, number, number]> = {
  'телефон 360×780, DPR 3': [360, 780, 3],
  'телефон 412×915, DPR 2.625': [412, 915, 2.625],
  '640×640': [640, 640, 1],
  '1280×720': [1280, 720, 1],
  '1880×935 (окно браузера)': [1880, 935, 1],
  '1920×1080, DPR 1.25': [1920, 1080, 1.25],
  '2560×1440, DPR 1.5': [2560, 1440, 1.5],
  '9:21 (412×961)': [412, 961, 2],
  '21:9 (2520×1080)': [2520, 1080, 1],
};

describe('окна разной формы', () => {
  for (const [name, [w, h, dpr]] of Object.entries(WINDOWS)) {
    const canvas = canvasPixelSize(w, h, dpr);
    const ratio = clampDevicePixelRatio(dpr);

    it(`${name}: холст = окно × min(DPR, потолок), целые пиксели`, () => {
      expect(Number.isInteger(canvas.width) && Number.isInteger(canvas.height)).toBe(true);
      expect(Math.abs(canvas.width - w * ratio)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(canvas.height - h * ratio)).toBeLessThanOrEqual(0.5);
    });

    it(`${name}: зона целиком видна и по центру, видимая область повторяет пропорции холста`, () => {
      const view = visibleWorld(canvas.width, canvas.height);
      expect(view.x).toBeLessThanOrEqual(1e-9);
      expect(view.y).toBeLessThanOrEqual(1e-9);
      expect(view.x + view.width).toBeGreaterThanOrEqual(ZONE.width - 1e-9);
      expect(view.y + view.height).toBeGreaterThanOrEqual(ZONE.height - 1e-9);
      expect(view.x + view.width / 2).toBeCloseTo(ZONE.centerX);
      expect(view.y + view.height / 2).toBeCloseTo(ZONE.centerY);
      expect(view.width * view.scale).toBeCloseTo(canvas.width);
      expect(view.height * view.scale).toBeCloseTo(canvas.height);
    });

    it(`${name}: snapToPixel ставит координату на целый пиксель холста, сдвиг не больше полпикселя`, () => {
      const view = visibleWorld(canvas.width, canvas.height);
      for (const world of [0, 123.456, ZONE.centerX, 777.7]) {
        const snapped = snapToPixel(world, view.x, view.scale);
        const px = (snapped - view.x) * view.scale;
        expect(Math.abs(px - Math.round(px))).toBeLessThan(1e-6);
        expect(Math.abs(snapped - world) * view.scale).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    });
  }
});

describe('DPR и размер холста', () => {
  it('потолок DPR берётся из config.render.maxDevicePixelRatio', () => {
    expect(MAX_DEVICE_PIXEL_RATIO).toBe(config.render.maxDevicePixelRatio);
  });

  it('DPR ограничен сверху потолком (подменяется для замера), мусорный DPR считается 1', () => {
    expect(clampDevicePixelRatio(5)).toBe(MAX_DEVICE_PIXEL_RATIO);
    expect(clampDevicePixelRatio(3, 3)).toBe(3);
    expect(canvasPixelSize(360, 780, 3, 3)).toEqual({ width: 1080, height: 2340 });
    expect(clampDevicePixelRatio(1.5)).toBe(1.5);
    expect(clampDevicePixelRatio(Number.NaN)).toBe(1);
    expect(clampDevicePixelRatio(0)).toBe(1);
  });

  it('холст не бывает нулевым (окно ещё не измерено)', () => {
    expect(canvasPixelSize(0, 0, 1)).toEqual({ width: 1, height: 1 });
    expect(canvasPixelSize(Number.NaN, 100, 2)).toEqual({ width: 1, height: 200 });
  });
});
