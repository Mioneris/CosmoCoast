// Игра как хозяин паузы платформы и рекламы (docs/architecture.md, «Порты»; docs/playgama.md §3).
// Цикл Phaser стоит, пока держится хотя бы одна причина паузы: 'platform' (PAUSE_STATE_CHANGED: вкладка,
// окно без фокуса, запрос площадки), 'ad' (окно рекламы открыто по состоянию Bridge — наш показ или чужой,
// с событиями PAUSE/AUDIO или без них) и 'hidden' (вкладка скрыта). Причины складываются: снятие одной
// не будит игру, пока держатся другие. Картинка стоит, время ядра не идёт, экран паузы игры не появляется.
import Phaser from 'phaser';
import type { AdHost } from '../services/ads/ad-flow';
import type { AudioPort } from '../services/ports';
import { PauseGate } from './pause-gate';

export type { PauseReason } from './pause-gate';

export interface GameHostDeps {
  /** null — игра ещё не создана (порты собираются раньше Phaser). */
  readonly game: () => Phaser.Game | null;
  readonly audio: Pick<AudioPort, 'pauseAll' | 'resumeAll'>;
  readonly saver: { flush(): Promise<void> };
  readonly armGuard: () => void;
}

export class GameHost implements AdHost {
  readonly gate: PauseGate;

  constructor(private readonly deps: GameHostDeps) {
    this.gate = new PauseGate({
      audio: deps.audio,
      saver: deps.saver,
      sleep: () => {
        const game = this.deps.game();
        if (game?.loop.running) game.loop.sleep();
      },
      wake: () => {
        const game = this.deps.game();
        // цикл ещё не стартовал (игра грузится) — будить нечего, он пойдёт сам
        if (!game || !game.isRunning || game.loop.running) return;
        // долгий простой не должен прийти в сцены одним огромным шагом времени
        game.loop.resetDelta();
        game.loop.wake();
      },
    });
  }

  /** Цикл игры должен стоять по любой причине. */
  get platformPaused(): boolean {
    return this.gate.paused;
  }

  /** Кадр игры: пауза, пришедшая до старта цикла Phaser (пауза на старте), останавливает его здесь. */
  enforce(): void {
    this.gate.enforce();
  }

  wake(): void {
    this.gate.wakeAfterAd();
  }

  whenActive(): Promise<void> {
    const game = this.deps.game();
    if (!game) return Promise.resolve();
    return new Promise((resolve) => game.events.once(Phaser.Core.Events.POST_STEP, () => resolve()));
  }

  armGuard(): void {
    this.deps.armGuard();
  }
}
