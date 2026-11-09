// Намеренное нарушение: ядро тянет Phaser.
import Phaser from 'phaser';

export const leak = Phaser.Math.Clamp(2, 0, 1);
