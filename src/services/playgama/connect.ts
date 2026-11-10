// Подключение Playgama Bridge (Required step 2): скрипт уже выполнен (первый в <head>), здесь —
// bridge.initialize() до старта движка и загрузки ассетов и сборка портов. Сбой, отсутствие скрипта или
// молчание initialize дольше INIT_TIMEOUT_MS игру не роняют: старт на безопасных значениях
// (EN, звук включён, реклама недоступна, сейв в памяти) с записью в консоль.
import { MemoryStorage } from '../local/memory-storage';
import { StubPlatform } from '../platform/stub';
import type { AdsPort, AnalyticsPort, PlatformPort, StoragePort } from '../ports';
import { StubAds } from '../stub/ads-stub';
import { SilentAnalytics } from '../stub/analytics-stub';
import type { AdsJournal } from './ads-journal';
import { BridgeAds } from './bridge-ads';
import { BridgeAnalytics, analyticsEnabled, type PageLocation } from './bridge-analytics';
import type { BridgeApi } from './bridge-api';
import { BridgePlatform } from './bridge-platform';
import { BridgeStorage } from './bridge-storage';

/** docs/architecture.md: таймаут молчания initialize ≈ 8 с. */
export const INIT_TIMEOUT_MS = 8000;

export interface GameServices {
  readonly platform: PlatformPort;
  readonly storage: StoragePort;
  readonly ads: AdsPort;
  readonly analytics: AnalyticsPort;
  /** ok — работает Bridge; иначе причина старта на безопасных значениях. */
  readonly bridge: 'ok' | 'off' | 'missing' | 'failed' | 'timeout';
}

export interface ConnectOptions {
  /** null — скрипта Bridge на странице нет. */
  readonly bridge: BridgeApi | null;
  /** Версия игры из package.json → bridge.gameVersion. */
  readonly gameVersion: string;
  readonly lateRewardMs: number;
  /** config.ads.waitMs. */
  readonly adWaitMs: { readonly start: number; readonly load: number };
  /** config.analytics.maxEventsPerMinute. */
  readonly maxEventsPerMinute: number;
  readonly journal: AdsJournal;
  readonly location: PageLocation;
  readonly nowMs: () => number;
  readonly timeoutMs?: number;
  readonly warn?: (message: string, detail?: unknown) => void;
}

/** Порты без Bridge: игра полностью играбельна, прогресс живёт до перезагрузки. */
export function safeServices(reason: Exclude<GameServices['bridge'], 'ok'>): GameServices {
  return { platform: new StubPlatform(), storage: new MemoryStorage(), ads: new StubAds(), analytics: new SilentAnalytics(), bridge: reason };
}

type InitOutcome = 'ok' | 'failed' | 'timeout';

function initialize(bridge: BridgeApi, timeoutMs: number): Promise<{ outcome: InitOutcome; error?: unknown }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ outcome: 'timeout' }), timeoutMs);
    const finish = (outcome: InitOutcome, error?: unknown): void => {
      clearTimeout(timer);
      resolve({ outcome, error });
    };
    try {
      bridge.initialize().then(
        () => finish('ok'),
        (error: unknown) => finish('failed', error),
      );
    } catch (error) {
      finish('failed', error);
    }
  });
}

export async function connectBridge(options: ConnectOptions): Promise<GameServices> {
  const warn = options.warn ?? ((message: string, detail?: unknown) => console.warn(`[bridge] ${message}`, detail ?? ''));
  const { bridge, journal } = options;
  if (!bridge) {
    warn('скрипт Playgama Bridge не найден — старт на безопасных значениях');
    return safeServices('missing');
  }
  const { outcome, error } = await initialize(bridge, options.timeoutMs ?? INIT_TIMEOUT_MS);
  if (outcome !== 'ok') {
    warn(`initialize: ${outcome} — старт на безопасных значениях`, error);
    return safeServices(outcome);
  }
  try {
    bridge.gameVersion = options.gameVersion;
    const platform = new BridgePlatform(bridge, journal);
    return {
      platform,
      storage: new BridgeStorage(bridge.storage),
      ads: new BridgeAds(bridge.advertisement, bridge.EVENT_NAME, { lateRewardMs: options.lateRewardMs, waitMs: options.adWaitMs, journal }),
      analytics: new BridgeAnalytics(bridge.analytics, analyticsEnabled(bridge.platform.id, options.location), options.nowMs, options.maxEventsPerMinute),
      bridge: 'ok',
    };
  } catch (error) {
    warn('Bridge поднялся, но порты собрать не удалось — старт на безопасных значениях', error);
    return safeServices('failed');
  }
}
