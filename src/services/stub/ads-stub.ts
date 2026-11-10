// Реклама без Bridge. По умолчанию — безопасные значения (сбой initialize, dev ?bridge=0, тесты): rewarded
// недоступен (кнопки скрыты), interstitial не показывается. Dev-параметр ?ads=ok (src/dev/params.ts)
// делает rewarded доступным и «успешно просмотренным» через REWARDED_STUB_MS.
import type { AdResult, AdsPort, RewardedResult } from '../ports';

/** Сколько «длится» заглушка rewarded при ?ads=ok. */
export const REWARDED_STUB_MS = 400;

export class StubAds implements AdsPort {
  constructor(private readonly rewardedOk = false) {}

  isRewardedAvailable(): boolean {
    return this.rewardedOk;
  }

  showInterstitial(placement?: string): Promise<AdResult> {
    console.info(`[ads] interstitial ${placement ?? ''}`.trim());
    return Promise.resolve('unavailable');
  }

  showRewarded(placement?: string): Promise<RewardedResult> {
    if (!this.rewardedOk) return Promise.resolve('unavailable');
    console.info(`[ads] rewarded ${placement ?? ''} watched (stub)`.replace('  ', ' '));
    return new Promise((resolve) => setTimeout(() => resolve('watched'), REWARDED_STUB_MS));
  }
}
