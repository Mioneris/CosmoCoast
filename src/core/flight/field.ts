// Поле полёта (Ф26, docs/architecture.md «Экран и ориентация»): числа траекторий, которые зависят от раскладки.
// Портрет берёт их из config.flight, ландшафт — из config.flight.landscape (x относительно центра HUD-зоны и
// её краёв, y от верха зоны высотой 540). Ядро получает готовое поле через core.setField; здесь только чистые функции.
import type { Config, Point, Range } from '../../data/types';

type Flight = Config['flight'];

export type FieldKind = 'portrait' | 'landscape';

export interface FlightField {
  readonly kind: FieldKind;
  /** Базовая точка схода V и амплитуда её блуждания. */
  readonly vanishPoint: Point;
  readonly vanishAmplitude: { readonly x: number; readonly y: number };
  readonly endZone: Flight['endZone'];
  readonly flybyY: Range;
  readonly flybySag: Range;
  readonly driftY: Range;
  readonly driftRiseMax: number;
  readonly fall: { readonly startY: number; readonly endY: number; readonly x: Range };
  /** Неподвижное первое тело сессии. */
  readonly firstBody: Point;
}

export function portraitField(flight: Flight, firstBody: Point): FlightField {
  return {
    kind: 'portrait',
    vanishPoint: flight.vanishPoint,
    vanishAmplitude: flight.drift.amplitude,
    endZone: flight.endZone,
    flybyY: flight.patterns.flyby.y,
    flybySag: flight.patterns.flyby.sag,
    driftY: flight.patterns.drift.y,
    driftRiseMax: flight.patterns.drift.rise.max,
    fall: { startY: flight.patterns.fall.startY, endY: flight.patterns.fall.endY, x: flight.patterns.fall.x },
    firstBody: { x: firstBody.x, y: firstBody.y },
  };
}

/** Ландшафт: HUD-зона шириной zoneWidth (x от её левого края), высота 540. */
export function landscapeField(flight: Flight, zoneWidth: number): FlightField {
  const l = flight.landscape;
  const cx = zoneWidth / 2;
  const vanishPoint = { x: cx + l.vanishPoint.dx, y: l.vanishPoint.y };
  const half = Math.min(l.endZone.dxMax, zoneWidth / 2 - l.endZone.edgeInset);
  return {
    kind: 'landscape',
    vanishPoint,
    vanishAmplitude: l.drift.amplitude,
    endZone: {
      xMin: cx - half,
      xMax: cx + half,
      yMin: l.endZone.yMin,
      yMax: l.endZone.yMax,
      excluded: { xMin: zoneWidth - l.endZone.excluded.fromRightPx, yMax: l.endZone.excluded.yMax },
    },
    flybyY: l.flyby.y,
    flybySag: l.flyby.sag,
    driftY: l.driftBody.y,
    driftRiseMax: l.driftBody.rise.max,
    fall: { startY: l.fall.startY, endY: l.fall.endY, x: { min: l.fall.xInset, max: zoneWidth - l.fall.xInset } },
    firstBody: vanishPoint,
  };
}

/** Числа полёта (config.flight) с подставленными числами поля: так их читают планировщики траекторий. */
export function applyField(flight: Flight, field: FlightField): Flight {
  const { patterns } = flight;
  return {
    ...flight,
    vanishPoint: field.vanishPoint,
    drift: { ...flight.drift, amplitude: field.vanishAmplitude },
    endZone: field.endZone,
    patterns: {
      ...patterns,
      flyby: { ...patterns.flyby, y: field.flybyY, sag: field.flybySag },
      drift: { ...patterns.drift, y: field.driftY, rise: { max: field.driftRiseMax } },
      fall: { ...patterns.fall, startY: field.fall.startY, endY: field.fall.endY, x: field.fall.x },
    },
  };
}

/** Поле по раскладке: ландшафт зависит от ширины HUD-зоны, портрет — нет. */
export function fieldFor(kind: FieldKind, flight: Flight, firstBody: Point, zoneWidth: number): FlightField {
  return kind === 'landscape' ? landscapeField(flight, zoneWidth) : portraitField(flight, firstBody);
}
