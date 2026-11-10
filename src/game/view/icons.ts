// Иконки UI и эмблемы секторов из SVG (assets/icons, assets/emblems) — спрайтами из общих текстур
// (model/texture-plan.ts, собираются на загрузке). Цвет состояния — tint: белая заливка type-* красится целиком,
// остальные иконки несут свои цвета и меняются подменой текстуры (sound-on/off) или tintFill.
import type Phaser from 'phaser';
import { emblemKey, iconKey } from '../model/texture-plan';
import { hexToInt } from '../model/color';

export interface IconPaint {
  /** Цвет (hex) для tint: type-* и lock красятся умножением. */
  readonly tint?: string;
  /** Залить силуэт цветом целиком («?» кнопки «Новый вид», ★★ золотом). */
  readonly fill?: string;
}

export function paintImage(img: Phaser.GameObjects.Image, paint: IconPaint = {}): Phaser.GameObjects.Image {
  img.clearTint();
  if (paint.fill) img.setTintFill(hexToInt(paint.fill));
  else if (paint.tint) img.setTint(hexToInt(paint.tint));
  return img;
}

/** Иконка по центру (cx, cy), сторона size (логические px). */
export function addIcon(scene: Phaser.Scene, name: string, cx: number, cy: number, size: number, paint: IconPaint = {}): Phaser.GameObjects.Image {
  return paintImage(scene.add.image(cx, cy, iconKey(name)).setDisplaySize(size, size), paint);
}

/** Эмблема сектора (assets/emblems/<config.sectors[].emblem>.svg). */
export function addEmblem(scene: Phaser.Scene, emblem: string, cx: number, cy: number, size: number): Phaser.GameObjects.Image {
  return scene.add.image(cx, cy, emblemKey(emblem)).setDisplaySize(size, size);
}

/** Сменить иконку на месте (состояние кнопки). */
export function setIcon(img: Phaser.GameObjects.Image, name: string, paint: IconPaint = {}): void {
  img.setTexture(iconKey(name));
  paintImage(img, paint);
}

export function setEmblem(img: Phaser.GameObjects.Image, emblem: string): void {
  img.setTexture(emblemKey(emblem));
}

/** Иконка вида тела: type-<kind>. */
export const kindIconName = (kind: string): string => `type-${kind}`;
