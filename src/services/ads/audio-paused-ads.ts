// Реклама глушит звук (spec «Звук»: причина тишины «открыта реклама»): обёртка над любым AdsPort ставит
// причину 'ad' на время показа и снимает её при любом исходе. В Ф9 то же делает адаптер Bridge по своим событиям.
import type { AdResult, AdsPort, AudioPort, RewardedResult } from '../ports';

export class AudioPausedAds implements AdsPort {
  constructor(
    private readonly ads: AdsPort,
    private readonly audio: AudioPort,
  ) {}

  isRewardedAvailable(): boolean {
    return this.ads.isRewardedAvailable();
  }

  showInterstitial(placement?: string): Promise<AdResult> {
    return this.quiet(() => this.ads.showInterstitial(placement));
  }

  showRewarded(): Promise<RewardedResult> {
    return this.quiet(() => this.ads.showRewarded());
  }

  private async quiet(show: () => Promise<AdResult>): Promise<AdResult> {
    this.audio.pauseAll('ad');
    try {
      return await show();
    } finally {
      this.audio.resumeAll('ad');
    }
  }
}
