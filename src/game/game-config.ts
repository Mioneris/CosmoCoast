// Конфиг Phaser: игровая зона 540×960 (config.json → canvas), Scale.EXPAND с автоцентром,
// холст в renderScale раз крупнее (резкость на HiDPI), камера сцены зумится обратно (view/viewport.ts).
import Phaser from 'phaser';
import { ZONE } from './layout';

export interface GameConfigInput {
  readonly parent: string;
  readonly renderScale: number;
  readonly backgroundColor: string;
  readonly scenes: Phaser.Scene[];
}

export function createGameConfig({ parent, renderScale, backgroundColor, scenes }: GameConfigInput): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    backgroundColor,
    transparent: false,
    banner: false,
    disableContextMenu: true,
    // Клавиатура не нужна (только тап/клик), Esc нигде не используется (Playgama 1.5.2).
    input: { keyboard: false, gamepad: false },
    // Звук подключает Ф8 (AudioPort); до этого Phaser не создаёт AudioContext.
    audio: { noAudio: true },
    scale: {
      mode: Phaser.Scale.EXPAND,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: ZONE.width * renderScale,
      height: ZONE.height * renderScale,
    },
    scene: scenes,
  };
}
