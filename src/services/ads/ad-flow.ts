// Ход показа рекламы вокруг любого AdsPort (spec «Монетизация», «Сохранения»; docs/playgama.md §3):
//   до показа  — сброс сейва (реклама может убить вкладку), затем запись закрыта до исхода и причина тишины 'ad';
//   после      — снять 'ad', разбудить игру (реклама забирает фокус окна, и пауза платформы сама может
//                не сняться до тапа), дождаться живого кадра, заглушить ввод input.guardMs, снова сбросить сейв.
// Исход отдаётся вызывающему только на живом кадре игры: так награда «стоит в очереди» и применяется,
// когда сцена снова активна. Любой исход, кроме watched, ничего не отнимает — это решает вызывающий.
import type { AdResult, AdsPort, AnalyticsPort, AudioPort, RewardedResult } from '../ports';

/** Что ходу рекламы нужно от игры. */
export interface AdHost {
  /** Снять паузу платформы и запустить цикл игры, если он стоит. */
  wake(): void;
  /** Обещание следующего живого кадра игры (вкладка скрыта — ждёт возврата). */
  whenActive(): Promise<void>;
  /** Палец, закрывший рекламу, ничего не нажмёт под ней. */
  armGuard(): void;
}

export interface AdFlowDeps {
  readonly ads: AdsPort;
  readonly audio: Pick<AudioPort, 'pauseAll' | 'resumeAll'>;
  readonly saver: { flush(): Promise<void>; block(reason: string, on: boolean): void };
  readonly host: AdHost;
  readonly analytics: AnalyticsPort;
}

export class AdFlow implements AdsPort {
  constructor(private readonly deps: AdFlowDeps) {}

  isRewardedAvailable(): boolean {
    return this.deps.ads.isRewardedAvailable();
  }

  showInterstitial(placement?: string): Promise<AdResult> {
    return this.run('interstitial', placement, () => this.deps.ads.showInterstitial(placement));
  }

  showRewarded(placement?: string): Promise<RewardedResult> {
    return this.run('rewarded', placement, () => this.deps.ads.showRewarded(placement));
  }

  private async run(kind: 'interstitial' | 'rewarded', placement: string | undefined, show: () => Promise<AdResult>): Promise<AdResult> {
    const { audio, saver, host, analytics } = this.deps;
    void saver.flush().catch(() => undefined);
    // пока реклама идёт, в storage не пишется ничего; после неё flush пишет, только если состояние изменилось
    saver.block('show', true);
    audio.pauseAll('ad');
    let result: AdResult;
    try {
      result = await show();
    } catch {
      result = 'error';
    }
    audio.resumeAll('ad');
    saver.block('show', false);
    host.wake();
    await host.whenActive();
    host.armGuard();
    void saver.flush().catch(() => undefined);
    analytics.send('ad_finished', { kind, placement: placement ?? '', result });
    return result;
  }
}
