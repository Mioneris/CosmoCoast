// Composition root: собирает адаптеры, GameCore и сцены, запускает Phaser.
// Rng на Math.random, Clock на performance.now, сейв в памяти (MemoryStorage; Bridge storage — Ф9),
// реклама и платформа — заглушки портов (Ф9), звук — адаптер services/audio (Ф8): эффекты, музыка и единый
// контроллер громкости. Dev-параметры читаются только под import.meta.env.DEV.
import './styles.css';
import Phaser from 'phaser';
import { GameCore } from './core/game-core';
import { config, defaultTheme, gameData, musicFile, species, themesFile } from './data';
import { benchFillParticles } from './dev/bench';
import { benchConfig, devSaveForSector } from './dev/dev-save';
import { installFrameTimer } from './dev/frame-timer';
import { CALM_FAST, readDevParams } from './dev/params';
import { AudioDirector } from './game/audio-map/audio-director';
import { CalmDeck, CalmModel } from './game/model/calm-model';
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
import { getLanguage, setLanguage, t } from './i18n';
import { AudioPausedAds } from './services/ads/audio-paused-ads';
import { MUSIC_URLS, SFX_URLS } from './services/audio/audio-files';
import { GameAudio } from './services/audio/game-audio';
import { PerformanceClock } from './services/clock/perf-clock';
import { MemoryStorage } from './services/local/memory-storage';
import type { PlatformPort } from './services/ports';
import { StubPlatform } from './services/platform/stub';
import { MathRng } from './services/random/math-rng';
import { StubAds } from './services/stub/ads-stub';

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
  const dev = import.meta.env.DEV ? readDevParams(window.location.search, config.sectors.length) : null;
  // ?mute=1: платформа «выключила звук» ещё до первого звука (в Ф9 — platform.isAudioEnabled Bridge)
  const stubPlatform = new StubPlatform(!(dev?.mute ?? false));
  const platform: PlatformPort = stubPlatform;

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
  const random = (): number => rng.next();
  const calmTiming = dev?.calmFast ? { ...config.calm, ...CALM_FAST } : config.calm;
  const session = new GameSession(core, new PerformanceClock(), config.input.guardMs, new CalmModel(calmTiming, new CalmDeck(calmTiming.count, random)));
  const stats = createPerfStats();

  // Звук: один адаптер и один контроллер громкости; причины тишины приходят сюда же
  // (игрок — режиссёр по SoundChanged, платформа — порт, пауза — экран паузы, реклама — обёртка, вкладка — ниже).
  const audio = new GameAudio({ config: config.audio, tracks: musicFile.tracks, sfxUrls: SFX_URLS, musicUrls: MUSIC_URLS });
  const director = new AudioDirector({ audio, config, nowMs: () => session.nowMs() });
  audio.setMuted(!core.status().sound);
  audio.setPlatformAudio(platform.isAudioEnabled());
  platform.onAudioStateChanged((enabled) => audio.setPlatformAudio(enabled));
  platform.onPauseStateChanged((paused) => (paused ? audio.pauseAll('platform') : audio.resumeAll('platform')));
  const syncHidden = (): void => (document.hidden ? audio.pauseAll('hidden') : audio.resumeAll('hidden'));
  document.addEventListener('visibilitychange', syncHidden);
  syncHidden();
  session.subscribe((events) => director.handle(events));
  session.onUiTap(() => director.uiTap());
  session.onHyperjumpStart(() => director.hyperjumpStarted());

  let game: Phaser.Game | null = null;
  const store = new TextureStore(() => {
    if (!game) throw new Error('Менеджер текстур доступен только после создания игры');
    return game.textures;
  });
  const texturesPerFrame = config.jump.texturesPerFrame;
  const gameBudget = { perFrame: texturesPerFrame, background: Math.max(1, Math.floor(texturesPerFrame / 2)) };
  store.setBudget(gameBudget.perFrame, gameBudget.background);
  const ads = new AudioPausedAds(new StubAds(dev?.adsOk ?? false), audio);
  const hud = new HudScene({ session, config, ads, stats, showFps: dev?.fps ?? false });
  const gameTheme = themesFile.themes.find((th) => th.id === core.status().theme) ?? theme;
  const scenes: Phaser.Scene[] = [
    new BootScene({ theme, holdBoot: dev?.holdBoot ?? false, store, species, assetNames: ASSET_NAMES, bootPerFrame: BOOT_TEXTURES_PER_FRAME, gameBudget, calm: { text: () => t(`calm.${session.calm.moment(false)}`), fadeMs: calmTiming.fadeMs } }),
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
      onReady: () => {
        platform.gameReady();
        // музыка грузится стримом после первого играбельного кадра и в стартовую загрузку не входит (spec)
        director.start(core.status());
      },
      ...(bench ? { devFrame: (fx) => benchFillParticles(fx, benchArea(config), random) } : {}),
    }),
    hud,
    new PauseScene({ session, audio, calm: calmTiming }),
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
  phaser.events.on(Phaser.Core.Events.PRE_STEP, (_time: number, delta: number) => {
    audio.tick(delta);
    store.tick();
    const { count, bytes } = store.stats();
    stats.textures = count;
    stats.textureBytes = bytes;
  });
  phaser.events.once(Phaser.Core.Events.READY, () => {
    keepCanvasFitted(phaser, parent, window, maxDpr);
    // аудио-контекст стартует по первому pointerdown (автоплей браузера); эффекты грузятся фоном
    audio.attach(phaser.sound, window, (mime) => document.createElement('audio').canPlayType(mime));
  });
  // dev: доступ к игре для e2e-проверок (tests/e2e/smoke.mjs); в продакшн-сборку не попадает
  if (dev) (window as unknown as { __cosmoGame?: Phaser.Game; __cosmoStore?: TextureStore }).__cosmoGame = phaser;
  if (dev) (window as unknown as { __cosmoStore?: TextureStore }).__cosmoStore = store;
  if (dev) (window as unknown as { __cosmoAudio?: unknown }).__cosmoAudio = { debug: () => audio.debug(), platform: stubPlatform };
}

void main();
