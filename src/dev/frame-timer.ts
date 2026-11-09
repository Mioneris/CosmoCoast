// Dev-замер (?fps=1, ?bench=1): CPU-время шага Phaser от prestep до postrender (логика + сборка кадра),
// без ожидания GPU. Нужен для headless-замера (tests/perf/fps.mjs): в контейнере без GPU браузер рисует
// программно (SwiftShader), и fps там меряет растеризатор, а не код игры.
import Phaser from 'phaser';
import type { PerfStats } from '../game/perf-stats';

export interface FrameTimes {
  /** Последние кадры, мс CPU на шаг. */
  readonly samples: number[];
  fps: number;
  /** Тела и частицы на экране (пишет GameScene). */
  readonly stats: PerfStats;
}

const KEEP = 600;

export function installFrameTimer(game: Phaser.Game, target: { __cosmoFrames?: FrameTimes }, stats: PerfStats): void {
  const times: FrameTimes = { samples: [], fps: 0, stats };
  target.__cosmoFrames = times;
  let start = 0;
  game.events.on(Phaser.Core.Events.PRE_STEP, () => {
    start = performance.now();
  });
  game.events.on(Phaser.Core.Events.POST_RENDER, () => {
    times.samples.push(performance.now() - start);
    if (times.samples.length > KEEP) times.samples.shift();
    times.fps = game.loop.actualFps;
  });
}
