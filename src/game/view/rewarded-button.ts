// Кнопка rewarded в плитке темы и строке трека: фон-кнопка, значок рекламы и (у плитки) подпись.
import type Phaser from 'phaser';
import type { Box } from '../layout';
import { UI_COLOR } from '../style';
import type { ContentKit } from './content-kit';
import { drawButton } from './screen-art';

export interface RewardedButton {
  readonly objects: Phaser.GameObjects.GameObject[];
  setVisible(visible: boolean): void;
}

export function rewardedButton(kit: ContentKit, box: Box, caption: string | null): RewardedButton {
  const bg = kit.image(`rw:${box.width}x${box.height}`, box.width, box.height, (g) => drawButton(g, box.width, box.height, false), box.x, box.y);
  const badge = kit.icon('rewarded-badge', box.x + (caption ? 28 : box.width / 2), box.y + box.height / 2, 28);
  const label = caption ? kit.text(caption, { x: box.x + 14 + 28 + 8, y: box.y + box.height / 2, fontSize: 20, color: UI_COLOR.text, originX: 0, align: 'left', wrapWidth: box.width - 14 - 28 - 8 - 10 }) : null;
  const objects: Phaser.GameObjects.GameObject[] = label ? [bg, badge, label.object] : [bg, badge];
  return { objects, setVisible: (v) => objects.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(v)) };
}
