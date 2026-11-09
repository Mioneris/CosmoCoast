// Намеренное нарушение: строки интерфейса мимо t().
import type Phaser from 'phaser';

export function leak(scene: Phaser.Scene, label: Phaser.GameObjects.Text, n: number): void {
  scene.add.text(0, 0, 'Atlas');
  label.setText(`${n} dust`);
}
