// Хит-тест (docs/spec.md, «Полёт и спавн»): зона — круг вокруг P; если зоны перекрываются,
// лопается ближайшее к игроку тело (с бо́льшим z). Тап мимо — null.
import type { BodyFrame } from './body-frame';

export function pickHit(frames: readonly BodyFrame[], x: number, y: number): BodyFrame | null {
  let best: BodyFrame | null = null;
  for (const f of frames) {
    if (Math.hypot(f.x - x, f.y - y) > f.hitRadiusPx) continue;
    if (!best || f.z > best.z) best = f;
  }
  return best;
}
