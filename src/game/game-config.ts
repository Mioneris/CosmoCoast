// Конфиг Phaser: холст на всё окно в пикселях экрана (view/screen-fit.ts, Scale.NONE + свой контроллер),
// игровая зона 540×960 (config.json → canvas) по центру — камерой сцены (view/viewport.ts).
import Phaser from 'phaser';
import type { LatencyHint } from '../data/types';
import { createAudioContext } from '../services/audio/audio-context';

export interface GameConfigInput {
  readonly parent: string;
  /** Начальный размер холста в пикселях экрана. */
  readonly canvasSize: { readonly width: number; readonly height: number };
  /** CSS-масштаб холста: 1 / min(DPR, потолок). */
  readonly cssZoom: number;
  readonly backgroundColor: string;
  readonly scenes: Phaser.Scene[];
  /** Размер буфера Web Audio (config.audio.latencyHint, dev ?latency=). */
  readonly latencyHint: LatencyHint;
}

export function createGameConfig({ parent, canvasSize, cssZoom, backgroundColor, scenes, latencyHint }: GameConfigInput): Phaser.Types.Core.GameConfig {
  const context = createAudioContext(latencyHint);
  return {
    type: Phaser.AUTO,
    parent,
    backgroundColor,
    transparent: false,
    banner: false,
    disableContextMenu: true,
    // Клавиатура не нужна (только тап/клик), Esc нигде не используется (Playgama 1.5.2).
    input: { keyboard: false, gamepad: false },
    // Web Audio: менеджер звука Phaser отдаёт AudioContext адаптеру services/audio (эффекты и музыка, Ф8).
    // Контекст создаётся здесь с latencyHint (Phaser сам его не задаёт).
    audio: { disableWebAudio: false, ...(context ? { context } : {}) },
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.NO_CENTER,
      width: canvasSize.width,
      height: canvasSize.height,
      zoom: cssZoom,
    },
    scene: scenes,
  };
}
