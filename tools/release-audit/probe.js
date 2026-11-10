// Зонд release-audit: выполняется в странице до всех скриптов (Playwright addInitScript). Сборку не меняет.
// Считает обращения к Web Storage / IndexedDB / cookies (со стеком: игра или Bridge), кадры requestAnimationFrame,
// запуски звуковых буферов и состояние аудиоэлементов; ставит анализатор перед выходом аудиоконтекста (RMS);
// по опциям подменяет на объекте Bridge звук платформы (isAudioEnabled = false) и рекламу (mock-показы).
// Опции приходят аргументом: { audioDisabled, mockAds }.
export function installProbe(options) {
  const probe = {
    storage: [],
    frames: 0,
    sfxStarts: 0,
    media: [],
    analysers: [],
    ads: [],
    /** Вызовы bridge.storage.set (время, ключи): запись сейва во время рекламы недопустима. */
    sets: [],
    /** Задержки mock-показа, мс от вызова: opened, closed, rewarded (после closed). Аудит меняет их для долгого окна. */
    adTimings: { opened: 80, closed: 500, rewarded: 650 },
    bridgePatched: false,
    visibility: null,
  };
  window.__audit = probe;
  const note = (what) => probe.storage.push({ what, stack: String(new Error().stack) });

  // --- Web Storage, IndexedDB, cookies ---
  for (const method of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
    const original = Storage.prototype[method];
    Storage.prototype[method] = function (...args) {
      note(`storage.${method}`);
      return original.apply(this, args);
    };
  }
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) {
    note('indexedDB.open');
    return open.apply(this, args);
  };
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  Object.defineProperty(Document.prototype, 'cookie', {
    configurable: true,
    get() {
      note('cookie.get');
      return cookie.get.call(this);
    },
    set(value) {
      note('cookie.set');
      cookie.set.call(this, value);
    },
  });

  // --- кадры игры: цикл Phaser просит кадр через requestAnimationFrame ---
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      probe.frames += 1;
      callback(time);
    });

  // --- звук: анализатор перед выходом, запуски буферов, аудиоэлементы музыки ---
  const connect = AudioNode.prototype.connect;
  const byContext = new Map();
  AudioNode.prototype.connect = function (destination, ...rest) {
    if (destination instanceof AudioDestinationNode) {
      let analyser = byContext.get(destination.context);
      if (!analyser) {
        analyser = destination.context.createAnalyser();
        analyser.fftSize = 2048;
        connect.call(analyser, destination);
        byContext.set(destination.context, analyser);
        probe.analysers.push(analyser);
      }
      connect.call(this, analyser, ...rest);
      return destination;
    }
    return connect.call(this, destination, ...rest);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    probe.sfxStarts += 1;
    return start.apply(this, args);
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (!probe.media.includes(this)) probe.media.push(this);
    return play.apply(this, args);
  };
  /** Уровень на выходе (RMS по окну анализатора); 0 — цифровая тишина. */
  probe.rms = () => {
    let max = 0;
    for (const analyser of probe.analysers) {
      const data = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      max = Math.max(max, Math.sqrt(sum / data.length));
    }
    return max;
  };
  probe.audio = () => ({
    rms: probe.rms(),
    sfxStarts: probe.sfxStarts,
    contexts: probe.analysers.map((a) => a.context.state),
    media: probe.media.map((m) => ({ paused: m.paused, time: m.currentTime })),
    playing: probe.media.some((m) => !m.paused),
  });

  // --- видимость вкладки (в headless страницу не свернуть): подмена состояния и событие ---
  probe.setVisibility = (state) => {
    probe.visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => probe.visibility ?? 'visible' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => (probe.visibility ?? 'visible') === 'hidden' });

  // --- Bridge: подмены ставятся сразу после initialize(), до того как игра прочитает платформу ---
  const patchModules = (bridge) => {
    // initialize() зовут и игра, и сам скрипт Bridge: подмены ставятся один раз, иначе вторая затрёт подписки первой
    if (probe.bridgePatched) return;
    probe.initializeCalls = (probe.initializeCalls ?? 0) + 1;
    if (options.audioDisabled) Object.defineProperty(bridge.platform, 'isAudioEnabled', { configurable: true, get: () => false });
    if (options.mockAds) {
      // Реклама подменяется на уровне моста платформы (у mock-платформы показов нет): состояния идут через
      // настоящий модуль advertisement Bridge — с его задержками между показами, паузой и звуком на время показа.
      const platformBridge = bridge.advertisement._platformBridge;
      const play = (setState, steps) => {
        for (const [state, afterMs] of steps) {
          window.setTimeout(() => {
            probe.ads.push(state);
            setState.call(platformBridge, state);
          }, afterMs);
        }
      };
      for (const name of ['isInterstitialSupported', 'isRewardedSupported']) Object.defineProperty(platformBridge, name, { configurable: true, get: () => true });
      // задержки Bridge до первого и между показами interstitial в аудите выключены: проверяется ход показа, а не расписание
      for (const name of ['isInitialInterstitialDelayEnabled', 'isMinimumDelayBetweenInterstitialEnabled']) Object.defineProperty(platformBridge, name, { configurable: true, get: () => false });
      platformBridge.showInterstitial = () => play(platformBridge._setInterstitialState, [['loading', 0], ['opened', probe.adTimings.opened], ['closed', probe.adTimings.closed]]);
      // порядок closed / rewarded платформа не гарантирует: mock отдаёт closed первым, награда — следом, в окне ads.lateRewardMs
      platformBridge.showRewarded = () => play(platformBridge._setRewardedState, [['loading', 0], ['opened', probe.adTimings.opened], ['closed', probe.adTimings.closed], ['rewarded', probe.adTimings.rewarded]]);
    }
    // счётчик записей сейва через bridge.storage.set (игра зовёт его по ссылке на bridge.storage при каждой записи)
    const storageSet = bridge.storage.set.bind(bridge.storage);
    bridge.storage.set = (...args) => {
      probe.sets.push({ at: performance.now(), keys: args[0] });
      return storageSet(...args);
    };
    probe.bridgePatched = true;
  };
  const wrap = (bridge) => {
    if (!bridge || typeof bridge.initialize !== 'function' || bridge.__auditWrapped) return;
    const initialize = bridge.initialize.bind(bridge);
    bridge.initialize = async (...args) => {
      const result = await initialize(...args);
      patchModules(bridge);
      return result;
    };
    bridge.__auditWrapped = true;
  };
  if (options.audioDisabled || options.mockAds) {
    let current;
    Object.defineProperty(window, 'bridge', {
      configurable: true,
      get: () => current,
      set: (value) => {
        current = value;
        wrap(value);
      },
    });
  }
}
