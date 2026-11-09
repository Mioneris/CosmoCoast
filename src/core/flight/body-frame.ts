// Тело в кадре: z = возраст / жизнь → позиция, масштаб, alpha, сторона бокса и зона попадания.
// Вид (Phaser) и хит-тест ядра пользуются одной функцией.
// Позиция P — это центр бокса, а у комет и метеоров — голова (origin спрайта в hx,hy, spec),
// поэтому центр зоны попадания всегда P.
import type { Config, Species } from '../../data/types';
import type { BodySpec } from '../spawn/body-spec';
import { alphaAt, positionAt, scaleAt } from './depth';
import { hitRadiusPx } from './hit-radius';

export interface FlyingBody {
  readonly spec: BodySpec;
  /** Возраст в мс игрового времени. */
  ageMs: number;
}

export interface BodyFrame {
  readonly id: number;
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly alpha: number;
  /** Отображаемая сторона бокса, px холста. */
  readonly boxSidePx: number;
  readonly hitRadiusPx: number;
}

export function bodyZ(body: FlyingBody): number {
  return body.spec.pinned ? 1 : body.ageMs / (body.spec.lifeSec * 1000);
}

export function bodyFrame(
  body: FlyingBody,
  species: Species,
  flight: Config['flight'],
  minRadiusPx: number,
): BodyFrame {
  const z = bodyZ(body);
  const p = body.spec.pinned ? body.spec.end : positionAt(z, flight.vanishPoint, body.spec.end, flight.positionExponent);
  const scale = scaleAt(z, flight.scale);
  const boxSidePx = flight.boxPxAtZ1 * flight.sizeScale[body.spec.size] * scale;
  return {
    id: body.spec.id,
    z,
    x: p.x,
    y: p.y,
    scale,
    alpha: alphaAt(z, flight.alpha),
    boxSidePx,
    hitRadiusPx: hitRadiusPx({ hitR: species.hit_r, boxSidePx, minRadiusPx }),
  };
}
