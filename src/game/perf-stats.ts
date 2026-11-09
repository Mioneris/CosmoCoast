// Счётчики для dev-оверлея ?fps=1 и замера fps (tests/perf/fps.mjs): пишет GameScene, читает HudScene.
export interface PerfStats {
  bodies: number;
  particles: number;
  particlesMax: number;
}

export const createPerfStats = (): PerfStats => ({ bodies: 0, particles: 0, particlesMax: 0 });
