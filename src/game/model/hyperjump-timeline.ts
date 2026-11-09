// Гиперпрыжок как чистая функция времени (docs/STYLE.md, «Гиперпрыжок, 1.5 с»): по прошедшим мс — все
// величины кадра. Сцены ничего не считают сами. Время таблицы — эталонные 1500 мс, при другой
// config.jump.hyperjumpSec фазы масштабируются. Игровое время: на паузе, рекламе и экранах elapsed стоит.
import { HYPERJUMP } from '../style';

export type HyperjumpPhase = 'accelerate' | 'cruise' | 'flash' | 'settle' | 'done';

export interface HyperjumpFrame {
  readonly phase: HyperjumpPhase;
  /** Длина штрихов звёзд: ×1 → ×14 → ×1. */
  readonly streakLength: number;
  /** Множитель скорости звёзд: ×1 → ×12 → ×1. */
  readonly speed: number;
  /** Свечение glow у точки схода V, α. */
  readonly glowAlpha: number;
  /** Множитель зума камеры: 1 → zoomMax → 1. */
  readonly zoom: number;
  /** Виньетка по краям, α. */
  readonly vignetteAlpha: number;
  /** Белая вспышка, α: один горб 0 → max → 0 за 200 мс. */
  readonly flashAlpha: number;
  /** Надпись «Сектор N · Название», α. */
  readonly labelAlpha: number;
}

export interface HyperjumpParams {
  readonly totalMs: number;
  readonly flashAlphaMax: number;
  readonly zoomMax: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Огибающая «набор → полный разгон → спад»: 0 до accelEnd, линейно до 1 к cruiseEnd, 1 до flashEnd, спад к референсу. */
function envelope(u: number): number {
  const { accelEndMs, cruiseEndMs, flashEndMs, referenceMs } = HYPERJUMP;
  if (u <= accelEndMs) return 0;
  if (u < cruiseEndMs) return (u - accelEndMs) / (cruiseEndMs - accelEndMs);
  if (u <= flashEndMs) return 1;
  return 1 - clamp01((u - flashEndMs) / (referenceMs - flashEndMs));
}

/** Фаза таблицы STYLE по прошедшему времени. */
export function hyperjumpPhase(elapsedMs: number, totalMs: number): HyperjumpPhase {
  const u = (elapsedMs * HYPERJUMP.referenceMs) / totalMs;
  if (u >= HYPERJUMP.referenceMs) return 'done';
  if (u < HYPERJUMP.accelEndMs) return 'accelerate';
  if (u < HYPERJUMP.cruiseEndMs) return 'cruise';
  if (u < HYPERJUMP.flashEndMs) return 'flash';
  return 'settle';
}

/** Через сколько мс от начала запускать наплыв туманности нового сектора, чтобы он кончился к концу (fadeMs до конца). */
export function nebulaStartMs(totalMs: number, fadeMs: number): number {
  return Math.max(0, totalMs - fadeMs);
}

export function hyperjumpFrame(elapsedMs: number, params: HyperjumpParams): HyperjumpFrame {
  const { totalMs, flashAlphaMax, zoomMax } = params;
  const H = HYPERJUMP;
  const u = Math.max(0, (elapsedMs * H.referenceMs) / totalMs);
  const phase = hyperjumpPhase(elapsedMs, totalMs);
  const settle = clamp01((u - H.flashEndMs) / (H.referenceMs - H.flashEndMs));

  // штрихи и скорость: ease-in на разгоне, держим до конца вспышки, затем сжимаются обратно
  let ramp: number;
  if (u < H.accelEndMs) ramp = (u / H.accelEndMs) ** 2;
  else if (u <= H.flashEndMs) ramp = 1;
  else ramp = 1 - settle;

  let flash = 0;
  if (u >= H.cruiseEndMs && u < H.flashPeakMs) flash = flashAlphaMax * ((u - H.cruiseEndMs) / (H.flashPeakMs - H.cruiseEndMs));
  else if (u >= H.flashPeakMs && u < H.flashEndMs) flash = flashAlphaMax * (1 - (u - H.flashPeakMs) / (H.flashEndMs - H.flashPeakMs));

  let label = 0;
  if (u >= H.cruiseEndMs && u < H.flashEndMs) label = (u - H.cruiseEndMs) / (H.flashEndMs - H.cruiseEndMs);
  else if (u >= H.flashEndMs && u < H.labelFadeOutMs) label = 1;
  else if (u >= H.labelFadeOutMs) label = 1 - clamp01((u - H.labelFadeOutMs) / (H.referenceMs - H.labelFadeOutMs));

  const e = envelope(u);
  return {
    phase,
    streakLength: 1 + (H.streakMax - 1) * ramp,
    speed: 1 + (H.speedMax - 1) * ramp,
    glowAlpha: H.glowAlpha * e,
    zoom: 1 + (zoomMax - 1) * e,
    vignetteAlpha: H.vignetteAlpha * e,
    flashAlpha: flash,
    labelAlpha: label,
  };
}
