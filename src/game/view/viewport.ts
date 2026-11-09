// Камера и видимая область: зона 540×960 всегда по центру окна, а холст (Scale.EXPAND)
// расширяется по одной из осей. Всё, что видно за пределами зоны, должно закрывать фон.
import type Phaser from 'phaser';
import { ZONE } from '../layout';
import { scaleFromGameSize } from '../render-scale';

export interface ViewRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Пикселей холста на 1 логический px (зум камеры; разрешение текста). */
  readonly scale: number;
}

/** Видимая часть мира (в логических px) при размере игры gameWidth×gameHeight. */
export function visibleWorld(gameWidth: number, gameHeight: number): ViewRect {
  const scale = scaleFromGameSize(gameWidth, gameHeight);
  const width = gameWidth / scale;
  const height = gameHeight / scale;
  return { x: ZONE.centerX - width / 2, y: ZONE.centerY - height / 2, width, height, scale };
}

/**
 * Держит главную камеру сцены на центре зоны и сообщает видимую область при старте и на каждый resize.
 * Подписка снимается при остановке сцены.
 */
export function attachViewport(scene: Phaser.Scene, onLayout: (view: ViewRect) => void): void {
  const layout = (gameSize: Phaser.Structs.Size): void => {
    const view = visibleWorld(gameSize.width, gameSize.height);
    const camera = scene.cameras.main;
    camera.setSize(gameSize.width, gameSize.height);
    camera.setZoom(view.scale);
    camera.centerOn(ZONE.centerX, ZONE.centerY);
    onLayout(view);
  };
  layout(scene.scale.gameSize);
  scene.scale.on('resize', layout);
  scene.events.once('shutdown', () => scene.scale.off('resize', layout));
}
