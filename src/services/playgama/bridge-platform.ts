// PlatformPort на Playgama Bridge (wiki «Platform», Required steps 3, 5, 6):
//  - язык читается один раз после initialize; если платформа язык не даёт, Bridge сам берёт язык браузера —
//    игра navigator.language не читает;
//  - isAudioEnabled читается на старте до первого звука, дальше AUDIO_STATE_CHANGED;
//  - пауза — PAUSE_STATE_CHANGED (вкладка, окно без фокуса, реклама, запрос платформы);
//  - одно место подписки на оба события — здесь, дальше слушатели порта (VolumeController, пауза игры);
//  - interstitialState = opened на старте считается паузой и тишиной до его закрытия;
//  - game_ready уходит ровно один раз; in_game_loading_started / stopped — парой и только после game_ready.
import type { Insets, PlatformPort } from '../ports';
import { NO_INSETS } from '../ports';
import type { AdsJournal } from './ads-journal';
import type { BridgeApi } from './bridge-api';

const MESSAGE = {
  gameReady: 'game_ready',
  loadingStarted: 'in_game_loading_started',
  loadingStopped: 'in_game_loading_stopped',
} as const;

const isOpen = (state: unknown): boolean => state === 'opened';
const inset = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

export class BridgePlatform implements PlatformPort {
  private readonly lang: string;
  private readonly audioListeners: ((enabled: boolean) => void)[] = [];
  private readonly pauseListeners: ((paused: boolean) => void)[] = [];
  private readySent = false;
  private loading = false;
  /** Interstitial был открыт на старте: держим паузу и тишину, пока он не закроется. */
  private adOpenAtStart: boolean;

  constructor(
    private readonly bridge: BridgeApi,
    private readonly journal: AdsJournal,
  ) {
    const { platform, advertisement, EVENT_NAME } = bridge;
    this.lang = String(platform.language ?? '');
    this.adOpenAtStart = isOpen(advertisement.interstitialState);
    journal.log(`start: platform ${platform.id}, audio ${platform.isAudioEnabled}, paused ${platform.isPaused}, interstitial ${advertisement.interstitialState}`);
    platform.on(EVENT_NAME.AUDIO_STATE_CHANGED, (enabled) => this.emitAudioState(enabled === true));
    platform.on(EVENT_NAME.PAUSE_STATE_CHANGED, (paused) => this.emitPauseState(paused === true));
    advertisement.on(EVENT_NAME.INTERSTITIAL_STATE_CHANGED, (state) => this.onInterstitialState(state));
  }

  language(): string {
    return this.lang;
  }

  gameReady(): void {
    if (this.readySent) return;
    this.readySent = true;
    this.send(MESSAGE.gameReady);
  }

  setInGameLoading(active: boolean): void {
    if (!this.readySent || active === this.loading) return;
    this.loading = active;
    this.send(active ? MESSAGE.loadingStarted : MESSAGE.loadingStopped);
  }

  isAudioEnabled(): boolean {
    return this.bridge.platform.isAudioEnabled !== false && !this.adOpenAtStart;
  }

  isPaused(): boolean {
    return this.bridge.platform.isPaused === true || this.adOpenAtStart;
  }

  safeArea(): Insets {
    const area = this.bridge.device?.safeArea as Partial<Insets> | null | undefined;
    if (!area) return NO_INSETS;
    return { top: inset(area.top), bottom: inset(area.bottom), left: inset(area.left), right: inset(area.right) };
  }

  onAudioStateChanged(listener: (enabled: boolean) => void): void {
    this.audioListeners.push(listener);
  }

  onPauseStateChanged(listener: (paused: boolean) => void): void {
    this.pauseListeners.push(listener);
  }

  /** Обработчик AUDIO_STATE_CHANGED (и dev-хук e2e). */
  emitAudioState(enabled: boolean): void {
    this.journal.log(`audio ${enabled ? 'on' : 'off'}`);
    for (const listener of this.audioListeners) listener(enabled);
  }

  /** Обработчик PAUSE_STATE_CHANGED (и dev-хук e2e). */
  emitPauseState(paused: boolean): void {
    this.journal.log(`pause ${paused ? 'on' : 'off'}`);
    for (const listener of this.pauseListeners) listener(paused);
  }

  private onInterstitialState(state: unknown): void {
    if (!this.adOpenAtStart || isOpen(state) || state === 'loading') return;
    // стартовый interstitial закрылся: возвращаем то, что сейчас говорит платформа
    this.adOpenAtStart = false;
    this.emitAudioState(this.bridge.platform.isAudioEnabled !== false);
    this.emitPauseState(this.bridge.platform.isPaused === true);
  }

  private send(message: string): void {
    this.journal.log(`message ${message}`);
    try {
      void Promise.resolve(this.bridge.platform.sendMessage(message)).catch(() => undefined);
    } catch {
      // сообщение платформе не должно ронять игру
    }
  }
}
