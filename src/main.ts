// Composition root: собирает адаптеры, выбирает язык и тему, запускает Phaser.
// В Ф2: заглушка платформы, пустая сцена. GameCore — Ф3, Bridge — Ф9.
import './styles.css';
import Phaser from 'phaser';
import { defaultTheme } from './data';
import { readDevParams } from './dev/params';
import { createGameConfig } from './game/game-config';
import { BootScene } from './game/scenes/boot-scene';
import { EmptyScene } from './game/scenes/empty-scene';
import { cssZoom, initialCanvasSize, keepCanvasFitted } from './game/view/screen-fit';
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

  const parent = document.getElementById(GAME_PARENT_ID);
  if (!parent) throw new Error(`Нет контейнера #${GAME_PARENT_ID} в index.html`);

  const game = new Phaser.Game(
    createGameConfig({
      parent: GAME_PARENT_ID,
      canvasSize: initialCanvasSize(parent, window),
      cssZoom: cssZoom(window),
      backgroundColor: theme.top,
      scenes: [new BootScene({ theme, holdBoot: dev?.holdBoot ?? false }), new EmptyScene({ theme })],
    }),
  );
  game.events.once(Phaser.Core.Events.READY, () => keepCanvasFitted(game, parent, window));
}

main();
