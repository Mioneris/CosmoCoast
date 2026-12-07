// Камера и видимая область: игровая зона всегда по центру холста, холст — на всё окно.
// Портрет — зона 540×960; ландшафт (Ф26) — зона высотой 540 и шириной по окну в [702, 1260], ось x от её левого края.
// Всё, что видно за пределами зоны, должно закрывать фон.
import type Phaser from 'phaser';
import { config } from '../../data';
import type { Insets } from '../../services/ports';
import { ZONE, hudFitFor } from '../layout';
import type { Orientation } from '../model/orientation';
import { scaleFromGameSize } from '../render-scale';
import { layoutStateOf } from './layout-state';

export interface ViewRect {
  /** Левый верхний угол видимой части мира, логические px. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Пикселей холста на 1 логический px (зум камеры). */
  readonly scale: number;
  readonly orientation: Orientation;
  /** Ширина игровой зоны (HUD-зоны), логические px: 540 в портрете, 702..1260 в ландшафте. */
  readonly zoneWidth: number;
  readonly zoneHeight: number;
  /** Сжатие HUD ландшафта на больших окнах (layout.hudFitFor); 1 в портрете и на телефоне. Ставит viewOf: нужен зум CSS. */
  readonly hudFit: number;
}

const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
const clampTo = (center: number, min: number, max: number): number => (min > max ? (min + max) / 2 : Math.max(min, Math.min(max, center)));

/** Ландшафт: зона высотой 540, ширина — окно в [minWidth, maxWidth] за вычетом вырезов; камера по центру зоны. */
function landscapeWorld(gameWidth: number, gameHeight: number, insets: Insets): ViewRect {
  const L = config.orientation.landscape;
  const safeWidth = Math.max(1, gameWidth - insets.left - insets.right);
  const safeHeight = Math.max(1, gameHeight - insets.top - insets.bottom);
  // узкое окно у порога гистерезиса (1,25) уменьшает масштаб так, чтобы зона minWidth влезла по ширине
  const scale = Math.min(gameHeight / L.height, safeHeight / L.height, safeWidth / L.minWidth);
  const zoneWidth = Math.max(L.minWidth, Math.min(L.maxWidth, safeWidth / scale));
  const centerX = clampTo(gameWidth / 2, insets.left + (zoneWidth * scale) / 2, gameWidth - insets.right - (zoneWidth * scale) / 2);
  const centerY = clampTo(gameHeight / 2, insets.top + (L.height * scale) / 2, gameHeight - insets.bottom - (L.height * scale) / 2);
  return {
    x: zoneWidth / 2 - centerX / scale,
    y: L.height / 2 - centerY / scale,
    width: gameWidth / scale,
    height: gameHeight / scale,
    scale,
    orientation: 'landscape',
    zoneWidth,
    zoneHeight: L.height,
    hudFit: 1,
  };
}

/** Видимая часть мира (в логических px) при холсте gameWidth×gameHeight пикселей. */
export function visibleWorld(gameWidth: number, gameHeight: number, orientation: Orientation = 'portrait'): ViewRect {
  if (orientation === 'landscape') return landscapeWorld(gameWidth, gameHeight, NO_INSETS);
  const scale = scaleFromGameSize(gameWidth, gameHeight);
  const width = gameWidth / scale;
  const height = gameHeight / scale;
  return { x: ZONE.centerX - width / 2, y: ZONE.centerY - height / 2, width, height, scale, orientation: 'portrait', zoneWidth: ZONE.width, zoneHeight: ZONE.height, hudFit: 1 };
}

/**
 * Видимая часть мира, когда зона 540×960 должна целиком лежать внутри безопасной области экрана
 * (device.safeArea платформы; insets — в пикселях холста). Зона остаётся по центру холста, пока её края
 * не заходят в отступ: тогда она сдвигается внутрь, а если не помещается — уменьшается. Нулевые отступы
 * дают ровно visibleWorld.
 */
export function safeWorld(gameWidth: number, gameHeight: number, insets: Insets, orientation: Orientation = 'portrait'): ViewRect {
  if (orientation === 'landscape') return landscapeWorld(gameWidth, gameHeight, insets);
  const safeWidth = Math.max(1, gameWidth - insets.left - insets.right);
  const safeHeight = Math.max(1, gameHeight - insets.top - insets.bottom);
  const scale = Math.min(scaleFromGameSize(gameWidth, gameHeight), scaleFromGameSize(safeWidth, safeHeight));
  const clamp = clampTo;
  const halfW = (ZONE.width * scale) / 2;
  const halfH = (ZONE.height * scale) / 2;
  const centerX = clamp(gameWidth / 2, insets.left + halfW, gameWidth - insets.right - halfW);
  const centerY = clamp(gameHeight / 2, insets.top + halfH, gameHeight - insets.bottom - halfH);
  return { x: ZONE.centerX - centerX / scale, y: ZONE.centerY - centerY / scale, width: gameWidth / scale, height: gameHeight / scale, scale, orientation: 'portrait', zoneWidth: ZONE.width, zoneHeight: ZONE.height, hudFit: 1 };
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

export interface ViewportOptions {
  /** Сцена следует раскладке окна (портрет / ландшафт); без этого — всегда портретная колонка (атлас, «Темы»). */
  readonly follow?: boolean;
  /** Безопасная область платформы в портрете, CSS px (HUD): зона сдвигается внутрь неё. В ландшафте отступы берёт состояние раскладки. */
  readonly portraitInsets?: () => Insets;
}

/** Видимая область сцены по размеру холста, раскладке окна и безопасной области. */
export function viewOf(scene: Phaser.Scene, gameWidth: number, gameHeight: number, opts: ViewportOptions = {}): ViewRect {
  const state = opts.follow ? layoutStateOf(scene.game) : null;
  const zoom = scene.scale.zoom;
  if (state?.orientation === 'landscape') {
    const world = safeWorld(gameWidth, gameHeight, canvasInsets(state.insets(), zoom), 'landscape');
    // экранный масштаб: пикселей холста на логический px × CSS px на пиксель холста
    return { ...world, hudFit: hudFitFor(world.scale * zoom) };
  }
  return opts.portraitInsets ? safeWorld(gameWidth, gameHeight, canvasInsets(opts.portraitInsets(), zoom)) : visibleWorld(gameWidth, gameHeight);
}

/** Центр зоны в мировых координатах: сюда смотрит камера. */
export const zoneCenter = (view: ViewRect): { readonly x: number; readonly y: number } => ({ x: view.x + view.width / 2, y: view.y + view.height / 2 });

/**
 * Держит главную камеру сцены на центре зоны и сообщает видимую область при старте и на каждый resize
 * (смена окна, поворот, смена раскладки: раскладка в состоянии уже новая, когда приходит resize).
 * Подписка снимается при остановке сцены. Отступы безопасной области читаются заново на каждый resize.
 */
export function attachViewport(scene: Phaser.Scene, onLayout: (view: ViewRect) => void, opts: ViewportOptions = {}): void {
  const layout = (gameSize: Phaser.Structs.Size): void => {
    const view = viewOf(scene, gameSize.width, gameSize.height, opts);
    const camera = scene.cameras.main;
    camera.setSize(gameSize.width, gameSize.height);
    camera.setZoom(view.scale);
    const c = zoneCenter(view);
    camera.centerOn(c.x, c.y);
    onLayout(view);
  };
  layout(scene.scale.gameSize);
  scene.scale.on('resize', layout);
  scene.events.once('shutdown', () => scene.scale.off('resize', layout));
}
