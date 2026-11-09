// Composition root: собирает адаптеры, выбирает язык и тему, запускает Phaser.
// В Ф2: заглушка платформы, пустая сцена. GameCore — Ф3, Bridge — Ф9.
import './styles.css';
import Phaser from 'phaser';
import { defaultTheme } from './data';
import { readDevParams } from './dev/params';
import { createGameConfig } from './game/game-config';
import { BootScene } from './game/scenes/boot-scene';
import { EmptyScene } from './game/scenes/empty-scene';
import { initialBaseSize, keepCanvasSharp } from './game/view/sharp-canvas';
import { getLanguage, setLanguage } from './i18n';
import type { PlatformPort } from './services/ports';
import { StubPlatform } from './services/platform/stub';

const GAME_PARENT_ID = 'game';

function blockContextMenu(): void {
  // Долгое нажатие и правый клик не открывают меню (Playgama 1.4.5).
  document.addEventListener('contextmenu', (event) => event.preventDefault());
}

function main(): void {
  const platform: PlatformPort = new StubPlatform();
  const dev = import.meta.env.DEV ? readDevParams(window.location.search) : null;

  setLanguage(dev?.lang ?? platform.language());
  document.documentElement.lang = getLanguage();

  const theme = defaultTheme();
  document.documentElement.style.background = theme.top;
  document.body.style.background = theme.top;
  blockContextMenu();

  const game = new Phaser.Game(
    createGameConfig({
      parent: GAME_PARENT_ID,
      baseSize: initialBaseSize(window),
      backgroundColor: theme.top,
      scenes: [new BootScene({ theme, holdBoot: dev?.holdBoot ?? false }), new EmptyScene({ theme })],
    }),
  );
  game.events.once(Phaser.Core.Events.READY, () => keepCanvasSharp(game, window));
}

main();
