// Причины паузы цикла игры (чистая логика без Phaser; цикл останавливает и будит GameHost):
//   'platform' — PAUSE_STATE_CHANGED (вкладка, окно без фокуса, запрос площадки);
//   'ad'       — окно рекламы открыто по состоянию Bridge (наш показ или чужой, с PAUSE/AUDIO или без них);
//   'hidden'   — вкладка скрыта.
// Причины складываются: снятие одной не будит игру, пока держатся другие.
import type { AudioPort } from '../services/ports';

export type PauseReason = 'platform' | 'ad' | 'hidden';

export interface PauseGateDeps {
  readonly audio: Pick<AudioPort, 'pauseAll' | 'resumeAll'>;
  readonly saver: { flush(): Promise<void> };
  /** Остановить цикл, если он идёт. */
  readonly sleep: () => void;
  /** Запустить цикл, если он стоит. */
  readonly wake: () => void;
}

export class PauseGate {
  private readonly reasons = new Set<PauseReason>();

  constructor(private readonly deps: PauseGateDeps) {}

  /** Цикл игры должен стоять. */
  get paused(): boolean {
    return this.reasons.size > 0;
  }

  held(reason: PauseReason): boolean {
    return this.reasons.has(reason);
  }

  /** Поставить или снять причину; игра просыпается, только когда не осталось ни одной. */
  hold(reason: PauseReason, on: boolean): void {
    if (on === this.reasons.has(reason)) return;
    if (!on) {
      this.reasons.delete(reason);
      this.sync();
      return;
    }
    this.reasons.add(reason);
    if (reason === 'platform') this.deps.audio.pauseAll('platform');
    // пока окно рекламы открыто, сейв не пишется (SaveScheduler.block); пауза платформы и скрытая вкладка — повод записать
    if (reason !== 'ad') void this.deps.saver.flush().catch(() => undefined);
    this.enforce();
  }

  /** Кадр игры: пауза, пришедшая до старта цикла Phaser, останавливает его здесь. */
  enforce(): void {
    if (this.paused) this.deps.sleep();
  }

  /**
   * Самобудка после нашей рекламы: реклама забирает фокус окна, и пауза платформы сама может не сняться до тапа,
   * поэтому причина 'platform' снимается здесь. Окно чужой рекламы и скрытая вкладка продолжают держать паузу.
   */
  wakeAfterAd(): void {
    this.reasons.delete('platform');
    this.sync();
  }

  private sync(): void {
    if (!this.reasons.has('platform')) this.deps.audio.resumeAll('platform');
    if (this.paused) this.enforce();
    else this.deps.wake();
  }
}
