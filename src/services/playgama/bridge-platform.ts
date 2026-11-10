// PlatformPort на Playgama Bridge (wiki «Platform», Required steps 3, 5, 6):
//  - язык читается один раз после initialize; если платформа язык не даёт, Bridge сам берёт язык браузера —
//    игра navigator.language не читает;
//  - isAudioEnabled читается на старте до первого звука, дальше AUDIO_STATE_CHANGED;
//  - пауза — PAUSE_STATE_CHANGED (вкладка, окно без фокуса, реклама, запрос платформы);
//  - одно место подписки на оба события — здесь, дальше слушатели порта (VolumeController, пауза игры);
//  - состояния рекламы (INTERSTITIAL_/REWARDED_STATE_CHANGED) подписаны здесь же и отдаются слушателям как
//    «окно рекламы открыто / закрыто» (opened → открыто, closed и failed → закрыто; rewarded окно не закрывает):
//    тишина и пауза цикла держатся и без PAUSE/AUDIO, и для рекламы, открытой не игрой; на старте учитываются
//    interstitialState и rewardedState;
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
  private readonly adListeners: ((open: boolean) => void)[] = [];
  private readySent = false;
  private loading = false;
  private interstitialOpen: boolean;
  private rewardedOpen: boolean;

  constructor(
    private readonly bridge: BridgeApi,
    private readonly journal: AdsJournal,
  ) {
    const { platform, advertisement, EVENT_NAME } = bridge;
    this.lang = String(platform.language ?? '');
    this.interstitialOpen = isOpen(advertisement.interstitialState);
    this.rewardedOpen = isOpen(advertisement.rewardedState);
    journal.log(`start: platform ${platform.id}, audio ${platform.isAudioEnabled}, paused ${platform.isPaused}, interstitial ${advertisement.interstitialState}, rewarded ${advertisement.rewardedState ?? 'closed'}`);
    platform.on(EVENT_NAME.AUDIO_STATE_CHANGED, (enabled) => this.emitAudioState(enabled === true));
    platform.on(EVENT_NAME.PAUSE_STATE_CHANGED, (paused) => this.emitPauseState(paused === true));
    advertisement.on(EVENT_NAME.INTERSTITIAL_STATE_CHANGED, (state) => this.onAdState('interstitial', state));
    advertisement.on(EVENT_NAME.REWARDED_STATE_CHANGED, (state) => this.onAdState('rewarded', state));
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
    return this.bridge.platform.isAudioEnabled !== false;
  }

  isPaused(): boolean {
    return this.bridge.platform.isPaused === true;
  }

  isAdOpen(): boolean {
    return this.interstitialOpen || this.rewardedOpen;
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

  onAdOpenChanged(listener: (open: boolean) => void): void {
    this.adListeners.push(listener);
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

  private onAdState(kind: 'interstitial' | 'rewarded', state: unknown): void {
    // Награда после closed (порядок closed / rewarded платформа не гарантирует): Bridge в ответ может снова
    // поставить pause on / audio off, и снять их некому. Повторный сигнал «окно закрыто» уходит следом за ними.
    if (state === 'rewarded' && !this.isAdOpen()) {
      setTimeout(() => this.notifyAdClosed('late rewarded'), 0);
      return;
    }
    // loading и rewarded окно не меняют: открывает его opened, закрывают closed и failed
    if (state !== 'opened' && state !== 'closed' && state !== 'failed') return;
    const before = this.isAdOpen();
    const open = state === 'opened';
    if (kind === 'interstitial') this.interstitialOpen = open;
    else this.rewardedOpen = open;
    const after = this.isAdOpen();
    if (after === before) return;
    this.journal.log(`ad window ${after ? 'open' : 'closed'} (${kind} ${state})`);
    for (const listener of this.adListeners) listener(after);
  }

  private notifyAdClosed(why: string): void {
    if (this.isAdOpen()) return;
    this.journal.log(`ad window closed again (${why})`);
    for (const listener of this.adListeners) listener(false);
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
