// Создание AudioContext с размером буфера (Ф23). Без Phaser: тестируется на заглушке конструктора.
import type { LatencyHint } from '../../data/types';

type AudioContextCtor = new (options?: AudioContextOptions) => AudioContext;

/**
 * AudioContext с заданным latencyHint (spec «Звук», Ф23): Phaser создаёт контекст без него, поэтому контекст создаёт игра
 * и отдаёт в audio.context. Фолбэк — webkitAudioContext, как в Phaser; нет Web Audio или конструктор упал — undefined,
 * и Phaser решает сам (как раньше).
 */
export function createAudioContext(latencyHint: LatencyHint, scope: Record<string, unknown> = window as unknown as Record<string, unknown>): AudioContext | undefined {
  const Ctor = (scope.AudioContext ?? scope.webkitAudioContext) as AudioContextCtor | undefined;
  if (typeof Ctor !== 'function') return undefined;
  try {
    return new Ctor({ latencyHint });
  } catch {
    try {
      return new Ctor();
    } catch {
      return undefined;
    }
  }
}
