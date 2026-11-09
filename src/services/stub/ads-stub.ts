// Заглушка рекламы до Ф9: rewarded недоступен (кнопки скрыты), interstitial не показывается.
import type { AdResult, AdsPort, RewardedResult } from '../ports';

export class StubAds implements AdsPort {
  isRewardedAvailable(): boolean {
    return false;
  }

  showInterstitial(): Promise<AdResult> {
    return Promise.resolve('unavailable');
  }

  showRewarded(): Promise<RewardedResult> {
    return Promise.resolve('unavailable');
  }
}
