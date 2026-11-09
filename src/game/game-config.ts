// Конфиг Phaser: игровая зона 540×960 (config.json → canvas), Scale.EXPAND с автоцентром.
// База холста = зона × renderScale (пиксели экрана 1:1, view/sharp-canvas.ts), камера сцены зумится обратно (view/viewport.ts).
import Phaser from 'phaser';

export interface GameConfigInput {
  readonly parent: string;
  /** Начальная база холста в пикселях (зона × renderScale). */
  readonly baseSize: { readonly width: number; readonly height: number };
  readonly backgroundColor: string;
  readonly scenes: Phaser.Scene[];
}

export function createGameConfig({ parent, baseSize, backgroundColor, scenes }: GameConfigInput): Phaser.Types.Core.GameConfig {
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
    // Текстуры (в том числе текст) — по целым пикселям холста, без полупиксельного размытия.
    render: { roundPixels: true },
    scale: {
      mode: Phaser.Scale.EXPAND,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: baseSize.width,
      height: baseSize.height,
    },
    scene: scenes,
  };
}
