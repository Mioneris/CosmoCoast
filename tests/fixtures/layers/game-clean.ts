// Разрешённое: игровой слой берёт Phaser, ядро и строки через t(); пустая строка-заготовка допустима.
import type Phaser from 'phaser';
import { t } from '../../i18n';

export function label(scene: Phaser.Scene, n: number): Phaser.GameObjects.Text {
  return scene.add.text(0, 0, '').setText(t('ui.hud.atlasCount', { n, m: 50 }));
}
