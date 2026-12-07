// Перенос летящих тел в новое поле при смене раскладки (Ф26, docs/architecture.md «Экран и ориентация»).
// Каждая ось переносится линейно: границы старого поля → границы нового. Тело не пропадает, остаётся на своей
// доле жизни (u), его зона попадания считается по новым точкам пути. Чистые функции, без Phaser.
import type { Point, Range } from '../../data/types';
import type { FlightField } from './field';
import { measureArc } from './patterns/flyby';
import type { PathParams } from './patterns/types';
import type { VisibleArea } from './visible';

/** Поле вместе с видимой областью, в которой оно действовало: боковые тела привязаны к краям видимой области. */
export interface FieldFrame {
  readonly field: FlightField;
  readonly view: VisibleArea;
  /** Запас за краем видимой области (config.flight.patterns.edgeMarginPx). */
  readonly edgeMarginPx: number;
}

/** v из [a0, a1] в [b0, b1]; вырожденный отрезок переносит v сдвигом центров. */
export function mapLinear(v: number, a0: number, a1: number, b0: number, b1: number): number {
  if (Math.abs(a1 - a0) < 1e-9) return (b0 + b1) / 2 + (v - (a0 + a1) / 2);
  return b0 + ((v - a0) / (a1 - a0)) * (b1 - b0);
}

const mapRange = (v: number, a: Range, b: Range): number => mapLinear(v, a.min, a.max, b.min, b.max);

const lateralX = (x: number, a: FieldFrame, b: FieldFrame): number =>
  mapLinear(x, a.view.left - a.edgeMarginPx, a.view.right + a.edgeMarginPx, b.view.left - b.edgeMarginPx, b.view.right + b.edgeMarginPx);

/** Точка закреплённого тела (первое тело сессии) в новом поле. */
export const pinnedPoint = (to: FieldFrame): Point => to.field.firstBody;

export function remapPath(path: PathParams, a: FieldFrame, b: FieldFrame): PathParams {
  const ez = a.field.endZone;
  const nz = b.field.endZone;
  switch (path.pattern) {
    case 'depth': {
      const map = (p: Point): Point => ({ x: mapLinear(p.x, ez.xMin, ez.xMax, nz.xMin, nz.xMax), y: mapLinear(p.y, ez.yMin, ez.yMax, nz.yMin, nz.yMax) });
      return { pattern: 'depth', start: map(path.start), end: map(path.end) };
    }
    case 'flyby': {
      const from = { x: lateralX(path.from.x, a, b), y: mapRange(path.from.y, a.field.flybyY, b.field.flybyY) };
      const to = { x: lateralX(path.to.x, a, b), y: mapRange(path.to.y, a.field.flybyY, b.field.flybyY) };
      const sag = Math.sign(path.sag || 1) * mapRange(Math.abs(path.sag), a.field.flybySag, b.field.flybySag);
      return { pattern: 'flyby', z: path.z, from, to, sag, ...measureArc(from, to, sag) };
    }
    case 'drift': {
      const map = (p: Point): Point => ({ x: lateralX(p.x, a, b), y: mapRange(p.y, a.field.driftY, b.field.driftY) });
      return { pattern: 'drift', z: path.z, from: map(path.from), to: map(path.to) };
    }
    case 'fall': {
      const fa = a.field.fall;
      const fb = b.field.fall;
      const startY = Math.min(fb.startY, b.view.top - b.edgeMarginPx);
      const endY = Math.max(fb.endY, b.view.bottom + b.edgeMarginPx);
      return {
        pattern: 'fall',
        z: path.z,
        from: { x: mapRange(path.from.x, fa.x, fb.x), y: startY },
        to: { x: mapRange(path.to.x, fa.x, fb.x), y: endY },
      };
    }
  }
}
