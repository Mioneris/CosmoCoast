// Заглушка платформы до Ф9 (Bridge ещё не подключён): язык — английский по умолчанию, звук включён.
// Dev ?mute=1 передаёт audioEnabled = false: проверка причины тишины «платформа» (VolumeController).
// Подписки хранятся: emitAudioState / emitPauseState зовёт только dev-хук и e2e (в Ф9 их заменят события Bridge).
import type { PlatformPort } from '../ports';

export class StubPlatform implements PlatformPort {
  private readonly audioListeners: ((enabled: boolean) => void)[] = [];
  private readonly pauseListeners: ((paused: boolean) => void)[] = [];

  constructor(private audioEnabled = true) {}

  language(): string {
    return 'en';
  }

  gameReady(): void {
    // Bridge подключается в Ф9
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
}
