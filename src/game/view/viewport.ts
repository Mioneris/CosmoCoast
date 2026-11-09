// Камера и видимая область: зона 540×960 всегда по центру окна, а холст (Scale.EXPAND)
// расширяется по одной из осей. Всё, что видно за пределами зоны, должно закрывать фон.
import type Phaser from 'phaser';
import { ZONE } from '../layout';

export interface ViewRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Видимая часть мира (в логических px) при размере игры gameWidth×gameHeight и зуме renderScale. */
export function visibleWorld(gameWidth: number, gameHeight: number, renderScale: number): ViewRect {
  const width = gameWidth / renderScale;
  const height = gameHeight / renderScale;
  return { x: ZONE.centerX - width / 2, y: ZONE.centerY - height / 2, width, height };
}

/**
 * Держит главную камеру сцены на центре зоны и сообщает видимую область при старте и на каждый resize.
 * Подписка снимается при остановке сцены.
 */
export function attachViewport(scene: Phaser.Scene, renderScale: number, onLayout: (view: ViewRect) => void): void {
  const layout = (gameSize: Phaser.Structs.Size): void => {
    const camera = scene.cameras.main;
    camera.setSize(gameSize.width, gameSize.height);
    camera.setZoom(renderScale);
    camera.centerOn(ZONE.centerX, ZONE.centerY);
    onLayout(visibleWorld(gameSize.width, gameSize.height, renderScale));
  };
  layout(scene.scale.gameSize);
  scene.scale.on('resize', layout);
  scene.events.once('shutdown', () => scene.scale.off('resize', layout));
}
