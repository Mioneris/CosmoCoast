// PlatformPort, аналитика и подключение Bridge (Ф9): язык, звук и пауза на старте, game_ready один раз,
// in_game_loading парой, безопасная область, аналитика глотает ошибки, сбой initialize не роняет игру.
import { describe, expect, it, vi } from 'vitest';
import { config } from '../../src/data';
import { setLanguage } from '../../src/i18n';
import { VolumeController } from '../../src/services/audio/volume-controller';
import { RateLimiter } from '../../src/services/analytics/rate-limiter';
import { MemoryStorage } from '../../src/services/local/memory-storage';
import { AdsJournal } from '../../src/services/playgama/ads-journal';
import { BridgeAnalytics, analyticsEnabled } from '../../src/services/playgama/bridge-analytics';
import { bridgeFromWindow } from '../../src/services/playgama/bridge-api';
import { BridgePlatform } from '../../src/services/playgama/bridge-platform';
import { BridgeStorage } from '../../src/services/playgama/bridge-storage';
import { connectBridge } from '../../src/services/playgama/connect';
import { StubPlatform } from '../../src/services/platform/stub';
import { FakeBridge } from './fake-bridge';

const journal = (lines: string[] = []): AdsJournal => new AdsJournal(() => 0, (line) => lines.push(line));
const MAX_EVENTS_PER_MINUTE = config.analytics.maxEventsPerMinute;
const HOST = { hostname: 'playgama.com', protocol: 'https:' };

describe('BridgePlatform', () => {
  it('язык читается один раз после initialize: ru → RU, всё остальное → EN', () => {
    const cases: [string, string][] = [['ru', 'ru'], ['ru-RU', 'ru'], ['en', 'en'], ['de', 'en'], ['tr', 'en'], ['', 'en']];
    for (const [platformLanguage, expected] of cases) {
      const bridge = new FakeBridge();
      bridge.platformState.language = platformLanguage;
      const platform = new BridgePlatform(bridge, journal());
      bridge.platformState.language = 'ru';
      expect(setLanguage(platform.language()), platformLanguage).toBe(expected);
    }
  });

  it('isAudioEnabled = false на старте — тишина с первого кадра; AUDIO_STATE_CHANGED её снимает', () => {
    const bridge = new FakeBridge();
    bridge.platformState.isAudioEnabled = false;
    const platform = new BridgePlatform(bridge, journal());
    const volume = new VolumeController(() => undefined);
    // то же делает main.ts до первого звука
    volume.set('platformAudio', !platform.isAudioEnabled());
    platform.onAudioStateChanged((enabled) => volume.set('platformAudio', !enabled));
    expect(volume.silent).toBe(true);
    bridge.audio(true);
    expect(volume.silent).toBe(false);
    bridge.audio(false);
    expect(volume.list()).toEqual(['platformAudio']);
  });

  it('PAUSE_STATE_CHANGED доходит до слушателя; пауза на старте видна сразу', () => {
    const bridge = new FakeBridge();
    bridge.platformState.isPaused = true;
    const platform = new BridgePlatform(bridge, journal());
    expect(platform.isPaused()).toBe(true);
    const seen: boolean[] = [];
    platform.onPauseStateChanged((paused) => seen.push(paused));
    bridge.pause(false);
    bridge.pause(true);
    expect(seen).toEqual([false, true]);
  });

  it('состояния рекламы: opened → окно открыто, closed и failed → закрыто, rewarded и loading окно не меняют; PAUSE/AUDIO не нужны', () => {
    const bridge = new FakeBridge();
    const platform = new BridgePlatform(bridge, journal());
    const seen: boolean[] = [];
    platform.onAdOpenChanged((open) => seen.push(open));
    bridge.rewarded('loading');
    bridge.rewarded('opened');
    bridge.rewarded('opened');
    expect(platform.isAdOpen()).toBe(true);
    bridge.rewarded('rewarded');
    expect(platform.isAdOpen()).toBe(true);
    bridge.rewarded('closed');
    bridge.interstitial('loading');
    bridge.interstitial('opened');
    bridge.interstitial('failed');
    expect(seen).toEqual([true, false, true, false]);
    // паузу и звук платформы окно рекламы само не трогает: это добавка к PAUSE/AUDIO, а не их замена
    expect(platform.isPaused()).toBe(false);
    expect(platform.isAudioEnabled()).toBe(true);
  });

  it('открыта одна реклама, пока открыта хоть одна из двух; на старте учитываются interstitialState и rewardedState', () => {
    const bridge = new FakeBridge();
    bridge.adState.rewardedState = 'opened';
    const platform = new BridgePlatform(bridge, journal());
    expect(platform.isAdOpen()).toBe(true);
    const seen: boolean[] = [];
    platform.onAdOpenChanged((open) => seen.push(open));
    bridge.interstitial('opened');
    bridge.rewarded('closed');
    expect(seen).toEqual([]);
    bridge.interstitial('closed');
    expect(seen).toEqual([false]);
    const second = new FakeBridge();
    second.adState.interstitialState = 'opened';
    expect(new BridgePlatform(second, journal()).isAdOpen()).toBe(true);
  });

  it('gameReady — platform.sendMessage("game_ready") ровно один раз', () => {
    const bridge = new FakeBridge();
    const platform = new BridgePlatform(bridge, journal());
    platform.gameReady();
    platform.gameReady();
    platform.gameReady();
    expect(bridge.messages).toEqual(['game_ready']);
  });

  it('in_game_loading_started / stopped — парой, только после game_ready и только на смене', () => {
    const bridge = new FakeBridge();
    const platform = new BridgePlatform(bridge, journal());
    platform.setInGameLoading(true);
    expect(bridge.messages).toEqual([]);
    platform.gameReady();
    for (const active of [false, true, true, true, false, false, true, false]) platform.setInGameLoading(active);
    expect(bridge.messages).toEqual(['game_ready', 'in_game_loading_started', 'in_game_loading_stopped', 'in_game_loading_started', 'in_game_loading_stopped']);
  });

  it('safeArea: отступы платформы, мусор и отрицательные — нули', () => {
    const bridge = new FakeBridge();
    const platform = new BridgePlatform(bridge, journal());
    expect(platform.safeArea()).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
    bridge.safeArea = { top: 44, bottom: 34, left: -5, right: Number.NaN };
    expect(platform.safeArea()).toEqual({ top: 44, bottom: 34, left: 0, right: 0 });
  });

  it('журнал пишет паузу и звук платформы', () => {
    const lines: string[] = [];
    const bridge = new FakeBridge();
    new BridgePlatform(bridge, journal(lines));
    bridge.pause(true);
    bridge.audio(false);
    expect(lines.slice(1)).toEqual(['[bridge-ads] pause on', '[bridge-ads] audio off']);
  });
});

describe('BridgeAnalytics', () => {
  it('шлёт имя и плоские данные в bridge.analytics.send', () => {
    const bridge = new FakeBridge();
    const analytics = new BridgeAnalytics(bridge.analytics, true, () => 0, MAX_EVENTS_PER_MINUTE);
    analytics.send('sector_jump', { from: 1, to: 2, via: 'bar' });
    analytics.send('tutorial_step');
    expect(bridge.analyticsCalls).toEqual([{ name: 'sector_jump', data: { from: 1, to: 2, via: 'bar' } }, { name: 'tutorial_step' }]);
  });

  it('глотает ошибки Bridge', () => {
    const bridge = new FakeBridge();
    bridge.analyticsThrows = true;
    const analytics = new BridgeAnalytics(bridge.analytics, true, () => 0, MAX_EVENTS_PER_MINUTE);
    expect(() => analytics.send('species_found', { id: 'moon', tier: 'common' })).not.toThrow();
  });

  it('вне Playgama, на localhost, в локальной сети и из файла ничего не шлёт', () => {
    expect(analyticsEnabled('playgama', HOST)).toBe(true);
    expect(analyticsEnabled('mock', HOST)).toBe(false);
    expect(analyticsEnabled('playgama', { hostname: 'localhost', protocol: 'http:' })).toBe(false);
    expect(analyticsEnabled('playgama', { hostname: '127.0.0.1', protocol: 'http:' })).toBe(false);
    expect(analyticsEnabled('playgama', { hostname: '192.168.1.20', protocol: 'http:' })).toBe(false);
    expect(analyticsEnabled('playgama', { hostname: '', protocol: 'file:' })).toBe(false);
    const bridge = new FakeBridge();
    new BridgeAnalytics(bridge.analytics, false, () => 0, MAX_EVENTS_PER_MINUTE).send('load_stage', { stage: 'ready', ms: 1 });
    expect(bridge.analyticsCalls).toEqual([]);
  });

  it('не больше 15 событий в минуту в среднем: лишнее отбрасывается, запас возвращается со временем', () => {
    let now = 0;
    const bridge = new FakeBridge();
    const analytics = new BridgeAnalytics(bridge.analytics, true, () => now, MAX_EVENTS_PER_MINUTE);
    for (let i = 0; i < 40; i++) analytics.send('species_found', { id: `s${i}`, tier: 'common' });
    expect(bridge.analyticsCalls).toHaveLength(MAX_EVENTS_PER_MINUTE);
    // час игры с попыткой раз в секунду: в среднем не больше 15 в минуту
    for (let s = 0; s < 3600; s++) {
      now += 1000;
      analytics.send('performance_sample', { fps: 60, bodies: 5, particles: 10 });
    }
    expect(bridge.analyticsCalls.length).toBeLessThanOrEqual(MAX_EVENTS_PER_MINUTE * 61);
    expect(bridge.analyticsCalls.length).toBeGreaterThan(MAX_EVENTS_PER_MINUTE * 59);
  });

  it('RateLimiter: ведро пополняется равномерно', () => {
    let now = 0;
    const limiter = new RateLimiter(15, () => now);
    for (let i = 0; i < 15; i++) expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(false);
    now += 4000;
    expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(false);
  });
});

describe('connectBridge: старт', () => {
  const options = (bridge: FakeBridge | null, warn: (m: string) => void = () => undefined) => ({
    bridge,
    gameVersion: '9.9.9',
    lateRewardMs: 3000,
    adWaitMs: config.ads.waitMs,
    maxEventsPerMinute: MAX_EVENTS_PER_MINUTE,
    journal: journal(),
    location: HOST,
    nowMs: () => 0,
    timeoutMs: 8000,
    warn,
  });

  it('initialize прошёл — порты Bridge, версия игры передана', async () => {
    const bridge = new FakeBridge();
    const services = await connectBridge(options(bridge));
    expect(services.bridge).toBe('ok');
    expect(bridge.initCalls).toBe(1);
    expect(bridge.gameVersion).toBe('9.9.9');
    expect(services.platform).toBeInstanceOf(BridgePlatform);
    expect(services.storage).toBeInstanceOf(BridgeStorage);
  });

  it('сбой, молчание (таймаут ≈ 8 с) и отсутствие скрипта — безопасные значения и запись в консоль', async () => {
    vi.useFakeTimers();
    try {
      for (const mode of ['reject', 'hang', 'missing'] as const) {
        const warnings: string[] = [];
        const bridge = mode === 'missing' ? null : new FakeBridge();
        if (bridge && mode !== 'missing') bridge.initMode = mode;
        const pending = connectBridge(options(bridge, (m) => warnings.push(m)));
        await vi.advanceTimersByTimeAsync(8000);
        const services = await pending;
        expect(services.bridge, mode).toBe(mode === 'reject' ? 'failed' : mode === 'hang' ? 'timeout' : 'missing');
        expect(warnings).toHaveLength(1);
        // EN, звук включён, паузы нет, реклама недоступна, сейв в памяти
        expect(services.platform).toBeInstanceOf(StubPlatform);
        expect(setLanguage(services.platform.language())).toBe('en');
        expect(services.platform.isAudioEnabled()).toBe(true);
        expect(services.platform.isPaused()).toBe(false);
        expect(services.ads.isRewardedAvailable()).toBe(false);
        expect(await services.ads.showRewarded()).toBe('unavailable');
        expect(services.storage).toBeInstanceOf(MemoryStorage);
        expect(await services.storage.load()).toBeNull();
        expect(() => services.analytics.send('load_stage')).not.toThrow();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('bridgeFromWindow: нет скрипта — null, есть — тот же объект', () => {
    expect(bridgeFromWindow({})).toBeNull();
    expect(bridgeFromWindow({ bridge: 'oops' })).toBeNull();
    const bridge = new FakeBridge();
    expect(bridgeFromWindow({ bridge })).toBe(bridge);
  });
});
