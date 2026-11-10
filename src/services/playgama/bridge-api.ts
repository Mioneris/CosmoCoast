// Узкий срез Playgama Bridge, которым пользуется игра (wiki Bridge SDK, engine «Plain JS»; сверено с типами
// @playgama/bridge 2.4.1). Адаптеры зависят от этого интерфейса, а не от пакета: в тестах подставляется
// фейк, а единственное место, где берётся настоящий window.bridge, — bridgeFromWindow() ниже.
// Bridge вызывается только из src/services/playgama/ (граница в eslint.config.js).
import type { Insets } from '../ports';

export type InterstitialState = 'loading' | 'opened' | 'closed' | 'failed';
export type RewardedState = InterstitialState | 'rewarded';

export interface BridgeEventNames {
  readonly INTERSTITIAL_STATE_CHANGED: string;
  readonly REWARDED_STATE_CHANGED: string;
  readonly AUDIO_STATE_CHANGED: string;
  readonly PAUSE_STATE_CHANGED: string;
}

/** Подписка модулей Bridge: аргумент события у каждого свой, поэтому здесь он unknown и сужается адаптером. */
export type BridgeListener = (value: unknown) => void;

export interface BridgePlatformApi {
  readonly id: string;
  readonly language: string;
  readonly isAudioEnabled: boolean;
  readonly isPaused: boolean;
  sendMessage(message: string): Promise<unknown>;
  on(event: string, listener: BridgeListener): void;
}

export interface BridgeStorageApi {
  /** tryParseJson по умолчанию true (Bridge 2.4.1): строку JSON вернёт объектом. Передаём явно. */
  get(keys: string[], tryParseJson?: boolean): Promise<unknown>;
  set(keys: string[], values: unknown[]): Promise<void>;
}

export interface BridgeAdvertisementApi {
  readonly isRewardedSupported: boolean;
  readonly interstitialState: InterstitialState;
  /** Нет в старых сборках Bridge: тогда считается closed. */
  readonly rewardedState?: RewardedState;
  /** Методы показа возвращают void: исход приходит только событиями. */
  showInterstitial(placement?: string | null): void;
  showRewarded(placement?: string | null): void;
  on(event: string, listener: BridgeListener): void;
}

export interface BridgeApi {
  readonly EVENT_NAME: BridgeEventNames;
  /** Только запись (в Bridge это setter): версия игры уходит в аналитику платформы. */
  gameVersion: string | null;
  initialize(): Promise<void>;
  readonly platform: BridgePlatformApi;
  readonly storage: BridgeStorageApi;
  readonly advertisement: BridgeAdvertisementApi;
  readonly device: { readonly safeArea: Insets };
  readonly analytics: { send(name: string, data?: Record<string, unknown>): void };
}

/** Платформа Bridge вне площадок (localhost, файл, неизвестный хост): аналитика туда не шлётся. */
export const MOCK_PLATFORM_ID = 'mock';

/**
 * Bridge, который поставил скрипт playgama-bridge.js (первый в <head>, Vite-плагин playgamaBridge).
 * null — скрипта нет или он не выполнился: игра стартует на безопасных значениях.
 */
export function bridgeFromWindow(scope: { bridge?: unknown } = globalThis as { bridge?: unknown }): BridgeApi | null {
  const candidate = scope.bridge as Partial<BridgeApi> | undefined;
  return candidate && typeof candidate.initialize === 'function' ? (candidate as BridgeApi) : null;
}
