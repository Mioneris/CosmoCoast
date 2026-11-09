// Рука-подсказка «Тапни» — перчатка скафандра assets/icons/hand.svg одной текстурой (STYLE, «UI»: hand 96 px).
// Файл подключается через Vite (?url: в сборке уходит отдельным файлом с хэшем в имени) и растеризуется
// загрузчиком Phaser в BootScene в пикселях холста, чтобы на экране он был 1:1. Остальные SVG — Ф7.
import type Phaser from 'phaser';
import handUrl from '../../../assets/icons/hand.svg?url';
import { HAND_HINT } from '../style';

export const HAND_TEXTURE = 'icon-hand';

/** Сторона растра, px холста: 96 логических × масштаб холста, не меньше исходных 96. */
export function handRasterPx(canvasScale: number): number {
  return Math.max(HAND_HINT.sizePx, Math.ceil(HAND_HINT.sizePx * canvasScale));
}

/** Поставить загрузку текстуры в очередь загрузчика сцены (звать из preload). */
export function loadHandTexture(scene: Phaser.Scene, canvasScale: number): void {
  const px = handRasterPx(canvasScale);
  scene.load.svg(HAND_TEXTURE, handUrl, { width: px, height: px });
}
