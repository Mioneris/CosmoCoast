// Выбор раскладки по форме окна (docs/spec.md «Ориентация»): портрет 540×960 или ландшафт высотой 540.
// Чистая логика без Phaser. Гистерезис против дрожания при ручном ресайзе: в ландшафт — при
// ширина/высота ≥ landscapeFromAspect, обратно — только при < portraitBelowAspect.
import type { Config } from '../../data/types';

export type Orientation = 'portrait' | 'landscape';

type OrientationConfig = Config['orientation'];

/** Раскладка для окна width×height (CSS px) при прежней раскладке prev. Нулевое окно не меняет раскладку. */
export function pickLayout(prev: Orientation, width: number, height: number, cfg: Pick<OrientationConfig, 'landscapeFromAspect' | 'portraitBelowAspect'>): Orientation {
  if (!(width > 0) || !(height > 0)) return prev;
  const aspect = width / height;
  if (prev === 'landscape') return aspect < cfg.portraitBelowAspect ? 'portrait' : 'landscape';
  return aspect >= cfg.landscapeFromAspect ? 'landscape' : 'portrait';
}

/** Ширина HUD-зоны ландшафта в логических px: видимая ширина минус вырезы, зажатая в [minWidth, maxWidth]. */
export function landscapeZoneWidth(visibleWidth: number, cfg: OrientationConfig['landscape']): number {
  return Math.max(cfg.minWidth, Math.min(cfg.maxWidth, visibleWidth));
}
