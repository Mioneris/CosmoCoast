// Масштаб отрисовки (render scale): сколько пикселей холста приходится на 1 логический px зоны 540×960.
// Чтобы картинка и текст были резкими, холст должен совпадать с физическими пикселями экрана 1:1:
// k = (во сколько раз зона вписывается в окно) × devicePixelRatio, где DPR не выше 2
// (вес и fill-rate на телефонах с DPR 3; Playgama-гайд и промт Ф2).
import { ZONE } from './layout';

export const MAX_DEVICE_PIXEL_RATIO = 2;

export function clampDevicePixelRatio(devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(dpr, MAX_DEVICE_PIXEL_RATIO);
}

/** k для окна cssWidth×cssHeight (CSS px). Холст EXPAND при этом k = окно × min(DPR, 2) пикселей. */
export function renderScale(cssWidth: number, cssHeight: number, devicePixelRatio: number): number {
  const fit = Math.min(cssWidth / ZONE.width, cssHeight / ZONE.height);
  const safeFit = Number.isFinite(fit) && fit > 0 ? fit : 1;
  return safeFit * clampDevicePixelRatio(devicePixelRatio);
}

/** Масштаб, уже применённый к игре: в EXPAND одна сторона игры равна зоне × k, другая больше. */
export function scaleFromGameSize(gameWidth: number, gameHeight: number): number {
  return Math.min(gameWidth / ZONE.width, gameHeight / ZONE.height);
}
