// Параметры пути тела (BodySpec.path) и кадр траектории. Параметры бросает спавн, кадр считает чистая функция
// по прогрессу u = возраст / жизнь (docs/STYLE.md, «Траектории по типам»).
import type { Point } from '../../../data/types';

export type PathParams =
  /** Из глубины: S → E по доле пути s(u) (рывок и круиз), z = s^(1/positionExponent). */
  | { readonly pattern: 'depth'; readonly start: Point; readonly end: Point }
  /** Пролёт сбоку: дуга от from к to с прогибом sag (+ вниз, − вверх), z фиксирован. */
  | {
      readonly pattern: 'flyby';
      readonly z: number;
      readonly from: Point;
      readonly to: Point;
      readonly sag: number;
      /** Длина дуги, px. */
      readonly length: number;
      /** Доля длины дуги в узлах параметра k = i / (n−1): по ней u (доля времени) переводится в k, скорость ровная. */
      readonly arc: readonly number[];
    }
  /** Падение сверху: прямая from → to под углом, z фиксирован. */
  | { readonly pattern: 'fall'; readonly z: number; readonly from: Point; readonly to: Point }
  /** Дрейф поперёк: прямая from → to, z фиксирован (кувырок — BodySpec.rotationDegPerSec). */
  | { readonly pattern: 'drift'; readonly z: number; readonly from: Point; readonly to: Point };

export interface PathFrame {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly alpha: number;
  /** Вектор движения: производная позиции по u (px на единицу u). Направление важно, длина нет. */
  readonly vx: number;
  readonly vy: number;
}
