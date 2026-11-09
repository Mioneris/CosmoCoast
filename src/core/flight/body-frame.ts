// Тело в кадре: прогресс u = возраст / жизнь → траектория (core/flight/patterns) → позиция, z, масштаб, alpha,
// сторона бокса и зона попадания. Вид (Phaser) и хит-тест ядра пользуются одной функцией.
// Позиция P — это центр бокса, а у комет и метеоров — голова (origin спрайта в hx,hy, spec),
// поэтому центр зоны попадания всегда P.
import type { Config, Species } from '../../data/types';
import type { BodySpec } from '../spawn/body-spec';
import { alphaAt, scaleAt } from './depth';
import { hitRadiusPx } from './hit-radius';
import { pathFrame } from './patterns';

export interface FlyingBody {
  readonly spec: BodySpec;
  /** Возраст в мс игрового времени. */
  ageMs: number;
}

export interface BodyFrame {
  readonly id: number;
  /** Прогресс жизни u = возраст / жизнь (у закреплённого тела 1). */
  readonly u: number;
  /** Глубина: у depth растёт с u, у боковых траекторий фиксирована. */
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly alpha: number;
  /** Вектор движения (производная позиции по u); хвост кометы и метеора смотрит против него. */
  readonly vx: number;
  readonly vy: number;
  /** Отображаемая сторона бокса, px холста. */
  readonly boxSidePx: number;
  readonly hitRadiusPx: number;
}

export function bodyProgress(body: FlyingBody): number {
  return body.spec.pinned ? 1 : body.ageMs / (body.spec.lifeSec * 1000);
}

export function bodyFrame(
  body: FlyingBody,
  species: Species,
  flight: Config['flight'],
  minRadiusPx: number,
): BodyFrame {
  const { spec } = body;
  const u = bodyProgress(body);
  const f = spec.pinned
    ? { x: spec.end.x, y: spec.end.y, z: 1, scale: scaleAt(1, flight.scale), alpha: alphaAt(1, flight.alpha), vx: 0, vy: 0 }
    : pathFrame(spec.path, u, spec.lifeSec, flight);
  const boxSidePx = flight.boxPxAtZ1 * flight.sizeScale[spec.size] * f.scale;
  return {
    id: spec.id,
    u,
    z: f.z,
    x: f.x,
    y: f.y,
    scale: f.scale,
    alpha: f.alpha,
    vx: f.vx,
    vy: f.vy,
    boxSidePx,
    hitRadiusPx: hitRadiusPx({ hitR: species.hit_r, boxSidePx, minRadiusPx }),
  };
}
