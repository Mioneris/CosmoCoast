// Описание тела, которое ядро отдаёт виду (docs/architecture.md, «Ядро: GameCore»).
// Позицию, масштаб и alpha в кадре считает flight по z = возраст / жизнь.
import type { PathParams } from '../flight/patterns/types';
import type { Kind, Point, SizeClass, Tier } from '../../data/types';

/** Почему тело появилось мимо обычных бросков. */
export type ForcedSpawn = 'firstBody' | 'rareFind' | 'discovery' | 'pityRare' | 'pityLegend';

export interface BodySpec {
  readonly id: number;
  readonly speciesId: string;
  readonly kind: Kind;
  readonly tier: Tier;
  readonly paletteIndex: number;
  readonly size: SizeClass;
  /** Путь тела: траектория по типу и её параметры, брошенные при спавне. */
  readonly path: PathParams;
  /** Конечная точка пути (для depth — E; для закреплённого тела — его неподвижная позиция). */
  readonly end: Point;
  readonly lifeSec: number;
  /** Скорость вращения со знаком, °/с; 0 у кометы, метеора и корабля. */
  readonly rotationDegPerSec: number;
  /** Фазы спутников в [0, 1); длина — число спутников (только планеты). */
  readonly satellites: readonly number[];
  /** Первое тело сессии: висит в точке onboarding.firstBody, не улетает, z = 1. */
  readonly pinned: boolean;
  readonly forced: ForcedSpawn | null;
}
