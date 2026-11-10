// Composition root: собирает адаптеры, GameCore и сцены, запускает Phaser.
// Ф4: Rng на Math.random, Clock на performance.now, сейв в памяти (MemoryStorage; Bridge storage — Ф9),
// реклама и звук — заглушки портов (Ф6–Ф9). Dev-параметры читаются только под import.meta.env.DEV.
import './styles.css';
import Phaser from 'phaser';
import { GameCore } from './core/game-core';
import { config, defaultTheme, gameData, musicFile, species, themesFile } from './data';
import { benchFillParticles } from './dev/bench';
import { benchConfig, devSaveForSector } from './dev/dev-save';
import { installFrameTimer } from './dev/frame-timer';
import { readDevParams } from './dev/params';
import { createGameConfig } from './game/game-config';
import { createPerfStats } from './game/perf-stats';
import { MAX_DEVICE_PIXEL_RATIO } from './game/render-scale';
import { BootScene } from './game/scenes/boot-scene';
import { GameScene } from './game/scenes/game-scene';
import { HudScene } from './game/scenes/hud-scene';
import { AtlasScene } from './game/scenes/atlas-scene';
import { JumpScene } from './game/scenes/jump-scene';
import { PauseScene } from './game/scenes/pause-scene';
import { ThemesScene } from './game/scenes/themes-scene';
import { GameSession } from './game/session';
import { ASSET_NAMES } from './game/textures/svg-sources';
import { TextureStore } from './game/textures/texture-store';
import { cssZoom, initialCanvasSize, keepCanvasFitted } from './game/view/screen-fit';
import { getLanguage, setLanguage } from './i18n';
import { PerformanceClock } from './services/clock/perf-clock';
import { MemoryStorage } from './services/local/memory-storage';
import type { AudioPort, PlatformPort } from './services/ports';
import { StubPlatform } from './services/platform/stub';
import { MathRng } from './services/random/math-rng';
import { StubAds } from './services/stub/ads-stub';
import { SilentAudio } from './services/stub/audio-stub';

const GAME_PARENT_ID = 'game';

/** Регистраций текстур за кадр на загрузке: быстрее бюджета игры, но так, чтобы полоса прогресса двигалась. */
const BOOT_TEXTURES_PER_FRAME = 8;

/** Где bench рождает всплески: зона конечных точек тел. */
const benchArea = (c: typeof config): { x: number; y: number; width: number; height: number } => {
  const z = c.flight.endZone;
  return { x: z.xMin, y: z.yMin, width: z.xMax - z.xMin, height: z.yMax - z.yMin };
};

function blockContextMenu(): void {
  // Долгое нажатие и правый клик не открывают меню (Playgama 1.4.5).
  document.addEventListener('contextmenu', (event) => event.preventDefault());
}

async function main(): Promise<void> {
  const platform: PlatformPort = new StubPlatform();
  const dev = import.meta.env.DEV ? readDevParams(window.location.search, config.sectors.length) : null;

  setLanguage(dev?.lang ?? platform.language());
  document.documentElement.lang = getLanguage();

  const theme = defaultTheme();
  document.documentElement.style.background = theme.top;
  document.body.style.background = theme.top;
  blockContextMenu();

  const parent = document.getElementById(GAME_PARENT_ID);
  if (!parent) throw new Error(`Нет контейнера #${GAME_PARENT_ID} в index.html`);

  // Сейв: пока в памяти (новый игрок на каждой загрузке); dev ?sector=N / ?bench=1 подкладывают свой.
  const bench = dev?.bench ?? false;
  const devSector = bench ? config.sectors.length : (dev?.sector ?? (dev?.dust != null || dev?.bar != null || dev?.charge != null ? 1 : null));
  const storage = new MemoryStorage(devSector !== null ? devSaveForSector(devSector, config, dev?.dust ?? 0, dev?.bar ?? 0, dev?.charge ?? 0) : null);
  const rng = new MathRng();
  const core = new GameCore({
    data: bench ? { ...gameData, config: benchConfig(config) } : gameData,
    rng,
    save: await storage.load(),
  });
  const session = new GameSession(core, new PerformanceClock(), config.input.guardMs);
  const audio: AudioPort = new SilentAudio();
  audio.setMuted(!core.status().sound);
  const stats = createPerfStats();
  const random = (): number => rng.next();

  let game: Phaser.Game | null = null;
  const store = new TextureStore(() => {
    if (!game) throw new Error('Менеджер текстур доступен только после создания игры');
    return game.textures;
  });
  const texturesPerFrame = config.jump.texturesPerFrame;
  const gameBudget = { perFrame: texturesPerFrame, background: Math.max(1, Math.floor(texturesPerFrame / 2)) };
  store.setBudget(gameBudget.perFrame, gameBudget.background);
  const ads = new StubAds(dev?.adsOk ?? false);
  const hud = new HudScene({ session, config, audio, ads, stats, showFps: dev?.fps ?? false });
  const gameTheme = themesFile.themes.find((th) => th.id === core.status().theme) ?? theme;
  const scenes: Phaser.Scene[] = [
    new BootScene({ theme, holdBoot: dev?.holdBoot ?? false, store, species, assetNames: ASSET_NAMES, bootPerFrame: BOOT_TEXTURES_PER_FRAME, gameBudget }),
    new GameScene({
      session,
      config,
      themes: themesFile,
      theme: gameTheme,
      random,
      hudHit: (p) => hud.hitsPointer(p),
      stats,
      store,
      species,
      onReady: () => platform.gameReady(),
      ...(bench ? { devFrame: (fx) => benchFillParticles(fx, benchArea(config), random) } : {}),
    }),
    hud,
    new PauseScene({ session }),
    new AtlasScene({ session, config, ads, store }),
    new ThemesScene({ session, config, themes: themesFile.themes, tracks: musicFile.tracks, ads, audio }),
    new JumpScene({ session, config, ads }),
  ];

  const maxDpr = dev?.maxDpr ?? MAX_DEVICE_PIXEL_RATIO;
  game = new Phaser.Game(
    createGameConfig({
      parent: GAME_PARENT_ID,
      canvasSize: initialCanvasSize(parent, window, maxDpr),
      cssZoom: cssZoom(window, maxDpr),
      backgroundColor: theme.top,
      scenes,
    }),
  );
  const phaser = game;
  // таймер кадра ставится первым: в замер шага входит и сборка текстур store.tick()
  if (dev?.fps) installFrameTimer(phaser, window as Parameters<typeof installFrameTimer>[1], stats);
  phaser.events.on(Phaser.Core.Events.PRE_STEP, () => {
    store.tick();
    const { count, bytes } = store.stats();
    stats.textures = count;
    stats.textureBytes = bytes;
  });
  phaser.events.once(Phaser.Core.Events.READY, () => keepCanvasFitted(phaser, parent, window, maxDpr));
  // dev: доступ к игре для e2e-проверок (tests/e2e/smoke.mjs); в продакшн-сборку не попадает
  if (dev) (window as unknown as { __cosmoGame?: Phaser.Game; __cosmoStore?: TextureStore }).__cosmoGame = phaser;
  if (dev) (window as unknown as { __cosmoStore?: TextureStore }).__cosmoStore = store;
}

void main();
