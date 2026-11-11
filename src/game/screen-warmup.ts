// Прогрев экранов поверх игры (spec «Экраны без подвисания»): после game_ready атлас и «Темы» запускаются и сразу засыпают,
// а их содержимое строится в фоне порциями — не дольше WARMUP_BUDGET_MS работы за кадр. Очередь текстур тел (store.pending)
// важнее: пока она не пуста, прогрев ждёт, а game_ready он не задерживает вовсе (стартует после него).
import type Phaser from 'phaser';
import { sceneState } from './model/screen-rules';
import { WARMUP_BUDGET_MS } from './model/warmup-queue';

/** Экран, который умеет собираться порциями. */
export interface Warmable {
  /** Один вызов прогрева; true — сцена собрана целиком. До create() всегда false. */
  warmStep(budgetMs: number, nowMs: () => number): boolean;
}

export interface WarmupDeps {
  readonly manager: Phaser.Scenes.SceneManager;
  /** Экраны в порядке прогрева: ключ сцены и она сама. */
  readonly screens: readonly { readonly key: string; readonly scene: Warmable }[];
  /** Очередь текстур тел пуста. */
  readonly bodiesLoaded: () => boolean;
  readonly nowMs: () => number;
}

type Phase = 'idle' | 'waiting' | 'building' | 'done';

export class ScreenWarmup {
  private phase: Phase = 'idle';
  private index = 0;
  private frames = 0;

  constructor(private readonly deps: WarmupDeps) {}

  /** После game_ready. */
  start(): void {
    if (this.phase === 'idle') this.phase = 'waiting';
  }

  get done(): boolean {
    return this.phase === 'done';
  }

  /** Отладка и e2e: фаза и число кадров прогрева. */
  get debug(): { readonly phase: Phase; readonly index: number; readonly frames: number } {
    return { phase: this.phase, index: this.index, frames: this.frames };
  }

  /** Кадр (PRE_STEP). */
  tick(): void {
    if (this.phase === 'waiting') {
      if (!this.deps.bodiesLoaded()) return;
      // запуск и сон в одной очереди менеджера сцен: экран создаётся и в этом же кадре засыпает, не показавшись
      // экран, который игрок успел открыть раньше (холодный запуск), уже собран и идёт: второй запуск перезапустил бы его
      for (const { key } of this.deps.screens) {
        if (sceneState(this.deps.manager.getScene(key)?.sys.getStatus()) !== 'absent') continue;
        this.deps.manager.run(key, { warm: true });
        this.deps.manager.sleep(key);
      }
      this.phase = 'building';
      return;
    }
    if (this.phase !== 'building') return;
    if (!this.deps.bodiesLoaded()) return;
    const current = this.deps.screens[this.index];
    if (!current) {
      this.phase = 'done';
      return;
    }
    this.frames += 1;
    if (current.scene.warmStep(WARMUP_BUDGET_MS, this.deps.nowMs)) this.index += 1;
  }
}
