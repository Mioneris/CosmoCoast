// Платформа без Bridge: безопасные значения (язык — английский, звук включён, паузы нет). Работает,
// когда Bridge не поднялся (сбой или молчание initialize), в dev при ?bridge=0 и ?mute=1 и в тестах.
// Dev ?mute=1 передаёт audioEnabled = false: проверка причины тишины «платформа» (VolumeController).
// emitAudioState / emitPauseState зовёт только dev-хук и e2e.
import { NO_INSETS, type Insets, type PlatformPort } from '../ports';

export class StubPlatform implements PlatformPort {
  private readonly audioListeners: ((enabled: boolean) => void)[] = [];
  private readonly pauseListeners: ((paused: boolean) => void)[] = [];
  private readonly adListeners: ((open: boolean) => void)[] = [];

  constructor(private audioEnabled = true) {}

  language(): string {
    return 'en';
  }

  gameReady(): void {
    // платформы нет — сообщать некому
  }

  setInGameLoading(): void {
    // платформы нет — сообщать некому
  }

  isPaused(): boolean {
    return false;
  }

  isAdOpen(): boolean {
    return false;
  }

  onAdOpenChanged(listener: (open: boolean) => void): void {
    this.adListeners.push(listener);
  }

  safeArea(): Insets {
    return NO_INSETS;
  }

  isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  onAudioStateChanged(listener: (enabled: boolean) => void): void {
    this.audioListeners.push(listener);
  }

  onPauseStateChanged(listener: (paused: boolean) => void): void {
    this.pauseListeners.push(listener);
  }

  emitAudioState(enabled: boolean): void {
    this.audioEnabled = enabled;
    for (const listener of this.audioListeners) listener(enabled);
  }

  emitPauseState(paused: boolean): void {
    for (const listener of this.pauseListeners) listener(paused);
  }

  emitAdOpen(open: boolean): void {
    for (const listener of this.adListeners) listener(open);
  }
}
