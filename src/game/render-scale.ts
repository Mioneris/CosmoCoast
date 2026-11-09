// Масштаб отрисовки. Холст совпадает с физическими пикселями экрана 1:1 (иначе браузер пересэмплирует
// кадр и всё мылится): холст = окно (CSS px) × min(devicePixelRatio, потолок), в целых пикселях.
// Потолок — config.json → render.maxDevicePixelRatio (вес и fill-rate на телефонах с DPR 3);
// в dev его подменяет ?maxdpr=N для замера fps.
import { config } from '../data';
import { ZONE } from './layout';

export const MAX_DEVICE_PIXEL_RATIO = config.render.maxDevicePixelRatio;

export function clampDevicePixelRatio(devicePixelRatio: number, maxRatio: number = MAX_DEVICE_PIXEL_RATIO): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(dpr, maxRatio);
}

export interface PixelSize {
  readonly width: number;
  readonly height: number;
}

/** Размер холста в пикселях для окна cssWidth×cssHeight: целые, не меньше 1. */
export function canvasPixelSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  maxRatio: number = MAX_DEVICE_PIXEL_RATIO,
): PixelSize {
  const ratio = clampDevicePixelRatio(devicePixelRatio, maxRatio);
  const px = (css: number): number => Math.max(1, Math.round((Number.isFinite(css) ? css : 0) * ratio));
  return { width: px(cssWidth), height: px(cssHeight) };
}

/** Пикселей холста на 1 логический px: зона 540×960 вписывается в холст по более тесной стороне. */
export function scaleFromGameSize(gameWidth: number, gameHeight: number): number {
  return Math.min(gameWidth / ZONE.width, gameHeight / ZONE.height);
}
