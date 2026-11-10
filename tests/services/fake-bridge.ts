// Фейковый Playgama Bridge для тестов адаптеров: те же имена событий и формы ответов, что у Bridge 2.4.1
// (mock-платформа: storage.get([...]) отдаёт массив значений, tryParseJson по умолчанию true).
import type { BridgeApi, BridgeListener, InterstitialState, RewardedState } from '../../src/services/playgama/bridge-api';
import type { Insets } from '../../src/services/ports';

export const EVENT_NAME = {
  INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed',
  REWARDED_STATE_CHANGED: 'rewarded_state_changed',
  AUDIO_STATE_CHANGED: 'audio_state_changed',
  PAUSE_STATE_CHANGED: 'pause_state_changed',
} as const;

class Emitter {
  private readonly listeners = new Map<string, BridgeListener[]>();

  on(event: string, listener: BridgeListener): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }

  emit(event: string, value: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(value);
  }
}

export type GetShape = 'array' | 'object';

export class FakeBridge implements BridgeApi {
  readonly EVENT_NAME = EVENT_NAME;
  gameVersion: string | null = null;
  initCalls = 0;
  /** Что делает initialize: ok, ошибка или молчание. */
  initMode: 'ok' | 'reject' | 'hang' = 'ok';

  readonly messages: string[] = [];
  readonly analyticsCalls: { name: string; data?: Record<string, unknown> }[] = [];
  analyticsThrows = false;
  readonly shown: string[] = [];
  /** Хранилище «платформы»: переживает пересоздание адаптера (перезагрузку игры). */
  readonly stored = new Map<string, unknown>();
  getShape: GetShape = 'array';
  getCalls: { keys: string[]; tryParseJson: boolean | undefined }[] = [];
  setCalls: { keys: string[]; values: unknown[] }[] = [];
  storageFails = false;

  private readonly platformEvents = new Emitter();
  private readonly adEvents = new Emitter();
  /** Что делает показ: ничего (события шлёт тест) или сразу loading → failed, как mock Bridge. */
  adsFailAtOnce = false;

  platformState = { id: 'playgama', language: 'en', isAudioEnabled: true, isPaused: false };
  adState: { isRewardedSupported: boolean; interstitialState: InterstitialState; rewardedState: RewardedState } = { isRewardedSupported: true, interstitialState: 'closed', rewardedState: 'closed' };
  safeArea: Insets = { top: 0, bottom: 0, left: 0, right: 0 };

  initialize(): Promise<void> {
    this.initCalls += 1;
    if (this.initMode === 'reject') return Promise.reject(new Error('init failed'));
    if (this.initMode === 'hang') return new Promise(() => undefined);
    return Promise.resolve();
  }

  readonly platform = (() => {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    return {
      get id() {
        return self.platformState.id;
      },
      get language() {
        return self.platformState.language;
      },
      get isAudioEnabled() {
        return self.platformState.isAudioEnabled;
      },
      get isPaused() {
        return self.platformState.isPaused;
      },
      sendMessage: (message: string): Promise<unknown> => {
        self.messages.push(message);
        return Promise.resolve();
      },
      on: (event: string, listener: BridgeListener): void => self.platformEvents.on(event, listener),
    };
  })();

  readonly storage = {
    get: (keys: string[], tryParseJson?: boolean): Promise<unknown> => {
      this.getCalls.push({ keys, tryParseJson });
      if (this.storageFails) return Promise.reject(new Error('storage down'));
      const read = (key: string): unknown => {
        const raw = this.stored.get(key) ?? null;
        if (tryParseJson === false || typeof raw !== 'string') return raw;
        try {
          return JSON.parse(raw) as unknown;
        } catch {
          return raw;
        }
      };
      return Promise.resolve(this.getShape === 'array' ? keys.map(read) : Object.fromEntries(keys.map((key) => [key, read(key)])));
    },
    set: (keys: string[], values: unknown[]): Promise<void> => {
      this.setCalls.push({ keys, values });
      if (this.storageFails) return Promise.reject(new Error('storage down'));
      keys.forEach((key, i) => this.stored.set(key, values[i]));
      return Promise.resolve();
    },
  };

  readonly advertisement = (() => {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    return {
      get isRewardedSupported() {
        return self.adState.isRewardedSupported;
      },
      get interstitialState() {
        return self.adState.interstitialState;
      },
      get rewardedState() {
        return self.adState.rewardedState;
      },
      showInterstitial: (placement?: string | null): void => {
        self.shown.push(`interstitial:${placement ?? ''}`);
        if (self.adsFailAtOnce) for (const state of ['loading', 'failed']) self.interstitial(state);
      },
      showRewarded: (placement?: string | null): void => {
        self.shown.push(`rewarded:${placement ?? ''}`);
        if (self.adsFailAtOnce) for (const state of ['loading', 'failed']) self.rewarded(state);
      },
      on: (event: string, listener: BridgeListener): void => self.adEvents.on(event, listener),
    };
  })();

  readonly device = (() => {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    return {
      get safeArea() {
        return self.safeArea;
      },
    };
  })();

  readonly analytics = {
    send: (name: string, data?: Record<string, unknown>): void => {
      if (this.analyticsThrows) throw new Error('analytics down');
      this.analyticsCalls.push(data ? { name, data } : { name });
    },
  };

  // ---------- события для тестов ----------

  interstitial(state: string): void {
    if (state === 'opened' || state === 'closed' || state === 'failed' || state === 'loading') this.adState.interstitialState = state;
    this.adEvents.emit(EVENT_NAME.INTERSTITIAL_STATE_CHANGED, state);
  }

  rewarded(state: string): void {
    if (state === 'opened' || state === 'closed' || state === 'failed' || state === 'loading' || state === 'rewarded') this.adState.rewardedState = state;
    this.adEvents.emit(EVENT_NAME.REWARDED_STATE_CHANGED, state);
  }

  audio(enabled: boolean): void {
    this.platformState.isAudioEnabled = enabled;
    this.platformEvents.emit(EVENT_NAME.AUDIO_STATE_CHANGED, enabled);
  }

  pause(paused: boolean): void {
    this.platformState.isPaused = paused;
    this.platformEvents.emit(EVENT_NAME.PAUSE_STATE_CHANGED, paused);
  }
}

/** Управляемые таймеры: fire(ms) двигает время и запускает истёкшие. */
export class FakeTimers {
  private now = 0;
  private items: { at: number; fn: () => void }[] = [];

  readonly start = (fn: () => void, ms: number): (() => void) => {
    const item = { at: this.now + ms, fn };
    this.items.push(item);
    return () => {
      this.items = this.items.filter((i) => i !== item);
    };
  };

  advance(ms: number): void {
    this.now += ms;
    const due = this.items.filter((i) => i.at <= this.now).sort((a, b) => a.at - b.at);
    this.items = this.items.filter((i) => i.at > this.now);
    for (const item of due) item.fn();
  }

  get pending(): number {
    return this.items.length;
  }
}
