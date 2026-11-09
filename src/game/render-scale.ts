// Масштаб отрисовки: холст рисуется в devicePixelRatio раз крупнее логической зоны,
// но не больше чем ×2 (вес и fill-rate на телефонах с DPR 3).
export const MAX_RENDER_SCALE = 2;

export function renderScale(devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(Math.max(dpr, 1), MAX_RENDER_SCALE);
}
