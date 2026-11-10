// Игра как хозяин паузы платформы и рекламы (docs/architecture.md, «Порты»; docs/playgama.md §3).
// Пауза платформы (PAUSE_STATE_CHANGED: вкладка, окно без фокуса, реклама, запрос площадки) — тишина
// причины 'platform', сброс сейва и остановка цикла Phaser: картинка стоит, время ядра не идёт.
// Снятие паузы или конец рекламы запускают цикл снова; экран паузы игры при этом не появляется.
import Phaser from 'phaser';
import type { AdHost } from '../services/ads/ad-flow';
import type { AudioPort } from '../services/ports';

export interface GameHostDeps {
  /** null — игра ещё не создана (порты собираются раньше Phaser). */
  readonly game: () => Phaser.Game | null;
  readonly audio: Pick<AudioPort, 'pauseAll' | 'resumeAll'>;
  readonly saver: { flush(): Promise<void> };
  readonly armGuard: () => void;
}

export class GameHost implements AdHost {
  private paused = false;

  constructor(private readonly deps: GameHostDeps) {}

  get platformPaused(): boolean {
    return this.paused;
  }

  setPlatformPaused(paused: boolean): void {
    if (paused === this.paused) return;
    if (!paused) {
      this.wake();
      return;
    }
    const { audio, saver } = this.deps;
    this.paused = true;
    audio.pauseAll('platform');
    void saver.flush().catch(() => undefined);
    this.enforce();
  }

  /** Кадр игры: пауза, пришедшая до старта цикла Phaser (пауза на старте), останавливает его здесь. */
  enforce(): void {
    const game = this.deps.game();
    if (this.paused && game?.loop.running) game.loop.sleep();
  }

  wake(): void {
    const { audio } = this.deps;
    const game = this.deps.game();
    this.paused = false;
    audio.resumeAll('platform');
    // цикл ещё не стартовал (игра грузится) — будить нечего, он пойдёт сам
    if (!game || !game.isRunning || game.loop.running) return;
    // долгий простой не должен прийти в сцены одним огромным шагом времени
    game.loop.resetDelta();
    game.loop.wake();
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
