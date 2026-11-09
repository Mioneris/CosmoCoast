// Холст на всё окно, пиксель в пиксель с экраном. Режим Phaser Scale.NONE и свой контроллер вместо EXPAND:
// EXPAND считает дробный размер холста и отбрасывает дробную часть (холст на 1 px меньше окна → весь кадр
// пересэмплируется) и не замечает смену devicePixelRatio при переносе окна на другой монитор.
// Поведение для игры то же: зона 540×960 по центру (view/viewport.ts), за её пределами — фон.
// maxRatio — потолок DPR (config.render.maxDevicePixelRatio или dev-подмена ?maxdpr).
import type Phaser from 'phaser';
import { canvasPixelSize, clampDevicePixelRatio, type PixelSize } from '../render-scale';

function measure(parent: HTMLElement, win: Window, maxRatio: number): PixelSize {
  const rect = parent.getBoundingClientRect();
  return canvasPixelSize(rect.width, rect.height, win.devicePixelRatio, maxRatio);
}

/** Начальный размер холста для конфига Phaser. */
export function initialCanvasSize(parent: HTMLElement, win: Window, maxRatio: number): PixelSize {
  return measure(parent, win, maxRatio);
}

/** Масштаб CSS: Phaser рисует холст в пикселях экрана, на странице он занимает окно в CSS px. */
export function cssZoom(win: Window, maxRatio: number): number {
  return 1 / clampDevicePixelRatio(win.devicePixelRatio, maxRatio);
}

/**
 * Пересчитывает холст на изменение окна, поворот и масштаб браузера (resize), а также на смену
 * devicePixelRatio без resize — перенос окна на монитор с другим DPR. Для DPR — сверка раз в кадр:
 * событие matchMedia('(resolution: …)') приходит не во всех браузерах, а чтение свойства ничего не стоит.
 */
export function keepCanvasFitted(game: Phaser.Game, parent: HTMLElement, win: Window, maxRatio: number): void {
  const scale = game.scale;
  let lastRatio = win.devicePixelRatio;

  const fit = (): void => {
    lastRatio = win.devicePixelRatio;
    const { width, height } = measure(parent, win, maxRatio);
    scale.setZoom(cssZoom(win, maxRatio));
    if (scale.width !== width || scale.height !== height) scale.setGameSize(width, height);
  };

  win.addEventListener('resize', fit);
  game.events.on('prestep', () => {
    if (win.devicePixelRatio !== lastRatio) fit();
  });
  fit();
}
