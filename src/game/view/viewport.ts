// Камера и видимая область: зона 540×960 всегда по центру холста, холст — на всё окно.
// Всё, что видно за пределами зоны, должно закрывать фон.
import type Phaser from 'phaser';
import { ZONE } from '../layout';
import { scaleFromGameSize } from '../render-scale';

export interface ViewRect {
  /** Левый верхний угол видимой части мира, логические px. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Пикселей холста на 1 логический px (зум камеры). */
  readonly scale: number;
}

/** Видимая часть мира (в логических px) при холсте gameWidth×gameHeight пикселей. */
export function visibleWorld(gameWidth: number, gameHeight: number): ViewRect {
  const scale = scaleFromGameSize(gameWidth, gameHeight);
  const width = gameWidth / scale;
  const height = gameHeight / scale;
  return { x: ZONE.centerX - width / 2, y: ZONE.centerY - height / 2, width, height, scale };
}

/**
 * Ближайшая к world координата, которая на холсте попадает ровно на границу пикселя.
 * Камера центрирована на зоне, поэтому пиксель холста = (world − view.x) × scale.
 */
export function snapToPixel(world: number, viewOrigin: number, scale: number): number {
  return viewOrigin + Math.round((world - viewOrigin) * scale) / scale;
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
