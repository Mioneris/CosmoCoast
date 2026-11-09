// Резкий холст: в режиме Scale.EXPAND Phaser берёт базовый размер из game.config.width/height
// и растягивает холст CSS-ом до окна. Если база не совпадает с пикселями экрана, браузер
// пересэмплирует каждый кадр и текст «мылится». Поэтому на каждый resize (размер окна, поворот,
// масштаб браузера, перенос на монитор с другим DPR) база пересчитывается как зона × renderScale.
import type Phaser from 'phaser';
import { ZONE } from '../layout';
import { renderScale } from '../render-scale';

/** Начальный размер базы для конфига Phaser (до создания игры). */
export function initialBaseSize(win: Window): { width: number; height: number } {
  const k = renderScale(win.innerWidth, win.innerHeight, win.devicePixelRatio);
  return { width: ZONE.width * k, height: ZONE.height * k };
}

export function keepCanvasSharp(game: Phaser.Game, win: Window): void {
  const scale = game.scale;
  // Config Phaser типизирован как readonly, но EXPAND читает именно эти поля на каждом refresh.
  const base = game.config as unknown as { width: number; height: number };

  const sync = (): void => {
    const k = renderScale(scale.parentSize.width, scale.parentSize.height, win.devicePixelRatio);
    const width = ZONE.width * k;
    const height = ZONE.height * k;
    if (Math.abs(base.width - width) < 0.5 && Math.abs(base.height - height) < 0.5) return;
    base.width = width;
    base.height = height;
    scale.refresh(); // вызовет 'resize' ещё раз; размер уже совпадёт, и цикл остановится
  };

  scale.on('resize', sync);
  sync();
}
