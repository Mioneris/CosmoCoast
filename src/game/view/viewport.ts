// Камера и видимая область: зона 540×960 всегда по центру холста, холст — на всё окно.
// Всё, что видно за пределами зоны, должно закрывать фон.
import type Phaser from 'phaser';
import type { Insets } from '../../services/ports';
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
 * Видимая часть мира, когда зона 540×960 должна целиком лежать внутри безопасной области экрана
 * (device.safeArea платформы; insets — в пикселях холста). Зона остаётся по центру холста, пока её края
 * не заходят в отступ: тогда она сдвигается внутрь, а если не помещается — уменьшается. Нулевые отступы
 * дают ровно visibleWorld.
 */
export function safeWorld(gameWidth: number, gameHeight: number, insets: Insets): ViewRect {
  const safeWidth = Math.max(1, gameWidth - insets.left - insets.right);
  const safeHeight = Math.max(1, gameHeight - insets.top - insets.bottom);
  const scale = Math.min(scaleFromGameSize(gameWidth, gameHeight), scaleFromGameSize(safeWidth, safeHeight));
  const clamp = (center: number, min: number, max: number): number => (min > max ? (min + max) / 2 : Math.max(min, Math.min(max, center)));
  const halfW = (ZONE.width * scale) / 2;
  const halfH = (ZONE.height * scale) / 2;
  const centerX = clamp(gameWidth / 2, insets.left + halfW, gameWidth - insets.right - halfW);
  const centerY = clamp(gameHeight / 2, insets.top + halfH, gameHeight - insets.bottom - halfH);
  return { x: ZONE.centerX - centerX / scale, y: ZONE.centerY - centerY / scale, width: gameWidth / scale, height: gameHeight / scale, scale };
}

/** Отступы безопасной области из CSS px в пиксели холста (cssZoom — CSS px на пиксель холста). */
export function canvasInsets(insets: Insets, cssZoom: number): Insets {
  const k = cssZoom > 0 ? 1 / cssZoom : 1;
  return { top: insets.top * k, bottom: insets.bottom * k, left: insets.left * k, right: insets.right * k };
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
 * Подписка снимается при остановке сцены. safeInsets (CSS px, только HUD) — безопасная область платформы:
 * зона сцены сдвигается внутрь неё; отступы читаются заново на каждый resize (поворот, смена окна).
 */
export function attachViewport(scene: Phaser.Scene, onLayout: (view: ViewRect) => void, safeInsets?: () => Insets): void {
  const layout = (gameSize: Phaser.Structs.Size): void => {
    const view = safeInsets ? safeWorld(gameSize.width, gameSize.height, canvasInsets(safeInsets(), scene.scale.zoom)) : visibleWorld(gameSize.width, gameSize.height);
    const camera = scene.cameras.main;
    camera.setSize(gameSize.width, gameSize.height);
    camera.setZoom(view.scale);
    camera.centerOn(view.x + view.width / 2, view.y + view.height / 2);
    onLayout(view);
  };
  layout(scene.scale.gameSize);
  scene.scale.on('resize', layout);
  scene.events.once('shutdown', () => scene.scale.off('resize', layout));
}
