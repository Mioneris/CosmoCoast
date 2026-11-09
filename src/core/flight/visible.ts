// Видимая область окна в логических px игровой зоны. Сцена сообщает её ядру при старте и на resize;
// по умолчанию (тесты, sim) — сама зона 540×960. Боковые тела стартуют и уходят за её краем.
import type { Config } from '../../data/types';

export interface VisibleArea {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export function zoneArea(canvas: Config['canvas']): VisibleArea {
  return { left: 0, right: canvas.width, top: 0, bottom: canvas.height };
}

/** x входа и выхода боковых тел: за краем видимой области с запасом либо фиксированные edgeX зоны. */
export function lateralEdges(
  patterns: Config['flight']['patterns'],
  edgeX: { readonly left: number; readonly right: number },
  view: VisibleArea,
): { readonly left: number; readonly right: number } {
  if (patterns.edgeFrom === 'zone') return edgeX;
  return { left: view.left - patterns.edgeMarginPx, right: view.right + patterns.edgeMarginPx };
}
