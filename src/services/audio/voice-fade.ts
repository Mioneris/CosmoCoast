// Снятие голоса эффектов без щелчка (spec «Звук», Ф23): не мгновенный stop(), а спад громкости до 0 за
// audio.evictFadeMs, затем stop и освобождение. Чистая часть: план снятия и состояние голоса (повторное
// снятие ничего не делает). Узлы и таймеры — в адаптере game-audio.ts.

/** Состояние голоса: звучит → затухает → снят. Из «затухает» и «снят» назад пути нет. */
export type VoiceState = 'playing' | 'fading' | 'done';

export type RetirePlan =
  /** Голос ещё не зазвучал (задержка старта) или затухание 0 — останавливается сразу: обрывать нечего или так решено. */
  | { readonly kind: 'stop' }
  /** Громкость идёт от текущей к 0 до endSec (часы AudioContext), stop — через stopAfterMs. */
  | { readonly kind: 'fade'; readonly endSec: number; readonly stopAfterMs: number };

/** Запас к таймеру остановки, мс: таймер JS неточен, stop не должен опередить конец рампы. */
export const FADE_STOP_MARGIN_MS = 5;

/**
 * План снятия голоса. nowSec — currentTime контекста, startSec — когда голос начал (или начнёт) звучать по тем же часам.
 * Голос с отложенным стартом (delay) ещё тих: его останавливают сразу, затухание ему не нужно.
 */
export function retirePlan(nowSec: number, startSec: number, fadeMs: number): RetirePlan {
  if (fadeMs <= 0 || startSec > nowSec) return { kind: 'stop' };
  return { kind: 'fade', endSec: nowSec + fadeMs / 1000, stopAfterMs: fadeMs + FADE_STOP_MARGIN_MS };
}

/** Начать снятие: true — голос звучал и теперь затухает; false — уже затухает или снят (второй раз не снимается). */
export function beginRetire(voice: { state: VoiceState }): boolean {
  if (voice.state !== 'playing') return false;
  voice.state = 'fading';
  return true;
}
