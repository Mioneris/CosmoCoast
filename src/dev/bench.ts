// Dev ?bench=1 (замер fps, tests/perf/fps.mjs): каждый кадр добивает пул частиц случайными всплесками
// лопания, пока он не полон. Вне dev не подключается (main.ts под import.meta.env.DEV).
import type { Kind } from '../data/types';
import type { Box } from '../game/layout';
import { mixColor } from '../game/model/color';
import type { FxLayer } from '../game/view/fx-layer';

const KINDS: readonly Kind[] = ['comet', 'star', 'planet', 'asteroid', 'meteor', 'junk', 'anomaly'];
const MAX_BURSTS_PER_FRAME = 20;
const BOX_SIDE_PX = 160;

export function benchFillParticles(fx: FxLayer, area: Box, random: () => number): void {
  for (let i = 0; i < MAX_BURSTS_PER_FRAME && fx.particlesInUse < fx.particlesMax; i++) {
    fx.pop({
      kind: KINDS[Math.floor(random() * KINDS.length)] ?? 'planet',
      tier: random() < 0.5 ? 'rare' : 'common',
      x: area.x + random() * area.width,
      y: area.y + random() * area.height,
      color: mixColor(0x7ee8ff, 0xffd36b, random()),
      boxSidePx: BOX_SIDE_PX,
      discRadiusPx: BOX_SIDE_PX * 0.25,
    });
  }
}
