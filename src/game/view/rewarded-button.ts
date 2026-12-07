// Кнопка rewarded в плитке темы и строке трека: фон-кнопка, значок рекламы и (у плитки) подпись.
import type Phaser from 'phaser';
import type { Box } from '../layout';
import { UI_COLOR } from '../style';
import type { ContentKit } from './content-kit';
import { drawButton } from './screen-art';

export interface RewardedButton {
  readonly objects: Phaser.GameObjects.GameObject[];
  setVisible(visible: boolean): void;
  /** Кнопка на новом месте и, возможно, другого размера (смена раскладки «Тем»): тот же набор объектов. */
  place(box: Box): void;
}

const ICON_PX = 28;

export function rewardedButton(kit: ContentKit, box: Box, caption: string | null): RewardedButton {
  const bg = kit.image(`rw:${box.width}x${box.height}`, box.width, box.height, (g) => drawButton(g, box.width, box.height, false), box.x, box.y);
  const badge = kit.icon('rewarded-badge', box.x + (caption ? 28 : box.width / 2), box.y + box.height / 2, ICON_PX);
  const label = caption ? kit.text(caption, { x: box.x + 14 + 28 + 8, y: box.y + box.height / 2, fontSize: 20, color: UI_COLOR.text, originX: 0, align: 'left', wrapWidth: box.width - 14 - 28 - 8 - 10 }) : null;
  const objects: Phaser.GameObjects.GameObject[] = label ? [bg, badge, label.object] : [bg, badge];
  const place = (b: Box): void => {
    const key = kit.textures.ensure(`rw:${b.width}x${b.height}`, b.width, b.height, (g) => drawButton(g, b.width, b.height, false));
    bg.setTexture(key).setPosition(b.x - 4, b.y - 4).setDisplaySize(b.width + 8, b.height + 8);
    badge.setPosition(b.x + (caption ? 28 : b.width / 2), b.y + b.height / 2);
    label?.reconfigure({ x: b.x + 14 + 28 + 8, y: b.y + b.height / 2, wrapWidth: b.width - 14 - 28 - 8 - 10 }, kit.contentView);
  };
  return { objects, setVisible: (v) => objects.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(v)), place };
}
