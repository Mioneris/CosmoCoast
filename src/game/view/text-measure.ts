// Ширина строки шрифтом игры в логических px (canvas 2D, шрифт Nunito уже загружен загрузчиком). Для раскладки,
// которой нужна ширина до создания текста (строка трека, STYLE «Вкладка «Музыка»»). Ширина линейна по размеру.
import { fontSpec } from '../style';

const REF_PX = 100;
let ctx: CanvasRenderingContext2D | null = null;
const cache = new Map<string, number>();

export function measureText(content: string, sizePx: number): number {
  const hit = cache.get(content);
  if (hit !== undefined) return (hit / REF_PX) * sizePx;
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return content.length * sizePx * 0.6;
  ctx.font = fontSpec(REF_PX);
  const w = ctx.measureText(content).width;
  cache.set(content, w);
  return (w / REF_PX) * sizePx;
}
