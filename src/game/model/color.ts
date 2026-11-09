// Цвета для вида: '#RRGGBB' → число Phaser и смешивание (искры = цвет тела + белый 30%, STYLE).
export function hexToInt(hex: string): number {
  const h = hex.replace('#', '');
  const n = Number.parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  return Number.isFinite(n) ? n : 0xffffff;
}

/** Линейное смешивание двух цветов: t = 0 → a, t = 1 → b. */
export function mixColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ch = (shift: number): number => {
    const ca = (a >> shift) & 0xff;
    const cb = (b >> shift) & 0xff;
    return Math.round(ca + (cb - ca) * k) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}
