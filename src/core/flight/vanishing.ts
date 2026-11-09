// Блуждающая точка схода V(t) (docs/STYLE.md, «Блуждающий курс»; числа — config.flight.drift):
//   V(t) = (x0 + ax·sin(2πt/Tx), y0 + ay·sin(2πt/Ty + φ)), t — игровое время ядра, с.
// Чистая функция: на паузе и в гиперпрыжке время ядра не идёт, значит V стоит.
import type { Config, Point } from '../../data/types';

export function vanishAt(tSec: number, base: Point, drift: Config['flight']['drift']): Point {
  const { amplitude, periodSec, phaseY } = drift;
  return {
    x: base.x + amplitude.x * Math.sin((2 * Math.PI * tSec) / periodSec.x),
    y: base.y + amplitude.y * Math.sin((2 * Math.PI * tSec) / periodSec.y + phaseY),
  };
}
