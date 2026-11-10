// Счётчики для dev-оверлея ?fps=1 и замера fps (tests/perf/fps.mjs): пишет GameScene, читает HudScene.
export interface PerfStats {
  bodies: number;
  particles: number;
  particlesMax: number;
  /** Текстуры из SVG в памяти и их оценка (RGBA), байт. */
  textures: number;
  textureBytes: number;
}

export const createPerfStats = (): PerfStats => ({ bodies: 0, particles: 0, particlesMax: 0, textures: 0, textureBytes: 0 });
