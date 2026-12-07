// Composition root: поднимает Playgama Bridge, собирает адаптеры, GameCore и сцены, запускает Phaser.
// Порядок старта (SDK Required steps 2–5): bridge.initialize() → язык платформы → один storage.get → ядро →
// Phaser и загрузка ассетов. Платформа, сейв, реклама и аналитика — адаптеры services/playgama (сбой Bridge —
// безопасные значения); звук — services/audio с единым контроллером громкости; Rng на Math.random, Clock на
// performance.now. Dev-параметры читаются только под import.meta.env.DEV и подменяют отдельные порты.
import './styles.css';
import Phaser from 'phaser';
import { version as GAME_VERSION } from '../package.json';
import { GameCore } from './core/game-core';
import { createSeededRng } from './core/random';
import { config, defaultTheme, gameData, musicFile, species, themesFile } from './data';
import { benchFillParticles } from './dev/bench';
import { benchConfig, devSaveForSector } from './dev/dev-save';
import { installFrameTimer } from './dev/frame-timer';
import { CALM_FAST, readDevParams } from './dev/params';
import { AnalyticsDirector } from './game/analytics-director';
import { AudioDirector } from './game/audio-map/audio-director';
import { GameHost } from './game/game-host';
import { wirePlatformSignals } from './game/platform-wiring';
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
import { ScreenWarmup } from './game/screen-warmup';
import { SceneKey } from './game/scenes/keys';
import { GameSession } from './game/session';
import { ASSET_NAMES } from './game/textures/svg-sources';
import { TextureStore } from './game/textures/texture-store';
import { LayoutState } from './game/view/layout-state';
import { cssZoom, initialCanvasSize, keepCanvasFitted } from './game/view/screen-fit';
import { getLanguage, setLanguage, t } from './i18n';
import { AdFlow } from './services/ads/ad-flow';
import { MUSIC_URLS, SFX_URLS } from './services/audio/audio-files';
import { GameAudio } from './services/audio/game-audio';
import { PerformanceClock } from './services/clock/perf-clock';
import { MemoryStorage } from './services/local/memory-storage';
import { AdsJournal } from './services/playgama/ads-journal';
import { bridgeFromWindow } from './services/playgama/bridge-api';
import { connectBridge, safeServices } from './services/playgama/connect';
import { StubPlatform } from './services/platform/stub';
import { MathRng } from './services/random/math-rng';
import { SaveScheduler } from './services/save/save-scheduler';
import { StubAds } from './services/stub/ads-stub';
import type { PlayOptions, SoundSlot } from './services/ports';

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
  const nowMs = (): number => performance.now();
  const journal = new AdsJournal(nowMs);

  // Bridge: скрипт уже выполнен (первый в <head>), initialize завершается до движка и ассетов.
  // Dev ?bridge=0 — старт без него, как при сбое initialize.
  const services =
    dev && !dev.bridge
      ? safeServices('off')
      : await connectBridge({ bridge: bridgeFromWindow(), gameVersion: GAME_VERSION, lateRewardMs: config.ads.lateRewardMs, adWaitMs: config.ads.waitMs, maxEventsPerMinute: config.analytics.maxEventsPerMinute, journal, location: window.location, nowMs });
  const { analytics } = services;
  analytics.send('load_stage', { stage: 'bridge', ms: Math.round(nowMs()) });
  // ?mute=1: платформа «выключила звук» ещё до первого звука — заглушка платформы вместо Bridge
  const platform = dev?.mute ? new StubPlatform(false) : services.platform;

  // язык читается один раз: ru → RU, всё остальное → EN (navigator.language игра не читает)
  setLanguage(dev?.lang ?? platform.language());
  document.documentElement.lang = getLanguage();

  const theme = defaultTheme();
  document.documentElement.style.background = theme.top;
  document.body.style.background = theme.top;
  blockContextMenu();

  const parent = document.getElementById(GAME_PARENT_ID);
  if (!parent) throw new Error(`Нет контейнера #${GAME_PARENT_ID} в index.html`);

  // Сейв: один storage.get до показа геймплея. Dev ?sector / ?dust / ?bar / ?charge / ?bench подкладывают
  // свой сейв в память и настоящий не трогают.
  const bench = dev?.bench ?? false;
  const devSector = bench ? config.sectors.length : (dev?.sector ?? (dev?.dust != null || dev?.bar != null || dev?.charge != null ? 1 : null));
  const storage = devSector !== null ? new MemoryStorage(devSaveForSector(devSector, config, dev?.dust ?? 0, dev?.bar ?? 0, dev?.charge ?? 0)) : services.storage;
  const loadedSave = await storage.load();
  analytics.send('load_stage', { stage: 'save', ms: Math.round(nowMs()) });
  const rng = dev?.seed != null ? createSeededRng(dev.seed) : new MathRng();
  const core = new GameCore({
    data: bench ? { ...gameData, config: benchConfig(config) } : gameData,
    rng,
    save: loadedSave,
  });
  const saver = new SaveScheduler(core, storage, config.save.autosaveSec * 1000, loadedSave);
  // случайность вида (частицы, фон, колода фраз) — отдельно от ядра: ?seed=N делает детерминированным только ядро
  const viewRng = new MathRng();
  const random = (): number => viewRng.next();
  const calmTiming = dev?.calmFast ? { ...config.calm, ...CALM_FAST } : config.calm;
  const session = new GameSession(core, new PerformanceClock(), config.input.guardMs, new CalmModel(calmTiming, new CalmDeck(calmTiming.count, random)));
  const stats = createPerfStats();

  // Звук: один адаптер и один контроллер громкости; причины тишины приходят сюда же
  // (игрок — режиссёр по SoundChanged, платформа — порт, пауза — экран паузы, реклама — AdFlow, вкладка — ниже).
  const audio = new GameAudio({ config: config.audio, tracks: musicFile.tracks, sfxUrls: SFX_URLS, musicUrls: MUSIC_URLS });
  const director = new AudioDirector({ audio, config, tracks: musicFile.tracks, rng: viewRng, nowMs: () => session.nowMs() });
  let game: Phaser.Game | null = null;
  const host = new GameHost({ game: () => game, audio, saver, armGuard: () => session.armGuard() });
  audio.setMuted(!core.status().sound);
  // сигналы платформы (звук, пауза, окно рекламы) — одним местом: game/platform-wiring.ts
  wirePlatformSignals({ platform, audio, saver, gate: host.gate, armGuard: () => session.armGuard() });
  // ?lab=1 (Ф23): скрытое окно не глушит звук — слушать при перекрытой игре; кадры браузер всё равно остановит
  const hiddenSilences = !(dev?.lab ?? false);
  const syncHidden = (): void => {
    journal.log(`visibility ${document.hidden ? 'hidden' : 'visible'}`);
    if (document.hidden && hiddenSilences) audio.pauseAll('hidden');
    else audio.resumeAll('hidden');
    host.gate.hold('hidden', document.hidden);
  };
  document.addEventListener('visibilitychange', syncHidden);
  syncHidden();
  // реклама: Bridge (или заглушка ?ads=ok) внутри общего хода — сейв, тишина, самобудка, фильтр ввода
  const ads = new AdFlow({ ads: dev?.adsOk ? new StubAds(true) : services.ads, audio, saver, host, analytics });
  const analyticsDirector = new AnalyticsDirector(analytics, () => ads.isRewardedAvailable());
  session.subscribe((events) => {
    director.handle(events);
    analyticsDirector.handle(events);
    // ключевые события пишутся сразу, остальное — автосейвом (spec «Сохранения»)
    if (events.some((e) => e.type === 'SaveRequested')) saver.request();
  });
  session.onUiTap(() => director.uiTap());
  session.onHyperjumpStart(() => director.hyperjumpStarted());

  const store = new TextureStore(() => {
    if (!game) throw new Error('Менеджер текстур доступен только после создания игры');
    return game.textures;
  });
  const texturesPerFrame = config.jump.texturesPerFrame;
  const gameBudget = { perFrame: texturesPerFrame, background: Math.max(1, Math.floor(texturesPerFrame / 2)) };
  store.setBudget(gameBudget.perFrame, gameBudget.background);
  const hud = new HudScene({ session, config, ads, stats, showFps: dev?.fps ?? false, safeArea: () => platform.safeArea(), journal: () => journal.tail() });
  const gameTheme = themesFile.themes.find((th) => th.id === core.status().theme) ?? theme;
  const atlas = new AtlasScene({ session, config, ads, audio, store, tracks: musicFile.tracks });
  const themes = new ThemesScene({ session, config, themes: themesFile.themes, ads });
  let warmup: ScreenWarmup | null = null;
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
        // первый играбельный кадр: game_ready платформе (адаптер шлёт его один раз)
        platform.gameReady();
        analytics.send('load_stage', { stage: 'ready', ms: Math.round(nowMs()) });
        // музыка грузится стримом после первого играбельного кадра и в стартовую загрузку не входит (spec)
        director.start(core.status());
        // экраны атлас / «Темы» собираются в фоне после game_ready, порциями (spec «Экраны без подвисания»)
        warmup?.start();
      },
      ...(bench ? { devFrame: (fx) => benchFillParticles(fx, benchArea(config), random) } : {}),
    }),
    hud,
    new PauseScene({ session, audio, calm: calmTiming }),
    atlas,
    themes,
    new JumpScene({ session, config, ads }),
  ];

  const maxDpr = dev?.maxDpr ?? MAX_DEVICE_PIXEL_RATIO;
  const latencyHint = dev?.latency ?? config.audio.latencyHint;
  // раскладка окна (Ф26): выбирается по размеру окна до создания сцен; обновляется keepCanvasFitted на каждый resize
  const layoutState = new LayoutState(config.orientation, dev?.orient ?? null, () => platform.safeArea());
  const parentRect = parent.getBoundingClientRect();
  layoutState.init(parentRect.width, parentRect.height);
  game = new Phaser.Game(
    createGameConfig({
      parent: GAME_PARENT_ID,
      canvasSize: initialCanvasSize(parent, window, maxDpr),
      cssZoom: cssZoom(window, maxDpr),
      backgroundColor: theme.top,
      scenes,
      latencyHint,
      layout: layoutState,
    }),
  );
  const phaser = game;
  warmup = new ScreenWarmup({
    manager: phaser.scene,
    screens: [
      { key: SceneKey.Atlas, scene: atlas },
      { key: SceneKey.Themes, scene: themes },
    ],
    bodiesLoaded: () => store.pending === 0,
    nowMs,
  });
  const screenWarmup = warmup;
  // таймер кадра ставится первым: в замер шага входит и сборка текстур store.tick()
  if (dev?.fps) installFrameTimer(phaser, window as Parameters<typeof installFrameTimer>[1], stats);
  const sampleEveryMs = config.analytics.performanceSampleSec * 1000;
  let sampleMs = 0;
  phaser.events.on(Phaser.Core.Events.PRE_STEP, (_time: number, delta: number) => {
    host.enforce();
    audio.tick(delta);
    store.tick();
    screenWarmup.tick();
    saver.tick(delta);
    // подгрузка после game_ready (прогрев нового сектора, фоновая догрузка пула): пара in_game_loading_*
    platform.setInGameLoading(store.pending > 0);
    const { count, bytes } = store.stats();
    stats.textures = count;
    stats.textureBytes = bytes;
    sampleMs += delta;
    if (sampleMs >= sampleEveryMs) {
      sampleMs = 0;
      analytics.send('performance_sample', { fps: Math.round(phaser.loop.actualFps), bodies: stats.bodies, particles: stats.particles });
    }
  });
  phaser.events.once(Phaser.Core.Events.READY, () => {
    keepCanvasFitted(phaser, parent, window, maxDpr, layoutState);
    // аудио-контекст стартует по первому pointerdown (автоплей браузера); эффекты грузятся фоном
    audio.attach(phaser.sound, window, (mime) => document.createElement('audio').canPlayType(mime));
  });
  // dev: доступ к игре для e2e-проверок (tests/e2e/smoke.mjs); в продакшн-сборку не попадает
  if (dev) {
    const hooks = window as unknown as Record<string, unknown>;
    hooks.__cosmoGame = phaser;
    hooks.__cosmoStore = store;
    hooks.__cosmoWarmup = screenWarmup;
    let lab: { debug: () => unknown } | null = null;
    hooks.__cosmoAudio = { debug: () => ({ ...audio.debug(), lab: lab?.debug() ?? null }), platform, play: (slot: SoundSlot, opts?: PlayOptions) => audio.play(slot, opts) };
    // аудио-лаборатория (Ф23): модуль грузится только при ?lab=1 и только в dev — в сборку не попадает
    if (import.meta.env.DEV && dev.lab) {
      void import('./dev/audio-lab').then(({ startAudioLab }) => {
        lab = startAudioLab({ audio, labTrack: (id) => director.labTrack(id), gameTrack: () => core.status().track, config: config.audio, tracks: musicFile.tracks, game: phaser, stats, latency: latencyHint });
      });
    }
    hooks.__cosmoBridge = { status: services.bridge, journal: () => journal.tail(), saver, host };
  }
}

void main();
