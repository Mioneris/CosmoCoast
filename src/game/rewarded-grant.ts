// Rewarded на экранах поверх игры (плитка темы, строка трека): показ → награда ядра → тост по исходу.
// Один показ за раз; после рекламы ввод глушится на guardMs (палец, закрывший рекламу, ничего не нажмёт).
import type { Reward } from '../core/game-core';
import type { AdResult, AdsPort } from '../services/ports';
import { rewardedToastKey } from './model/rewarded-model';
import { outcomeOf } from './rewarded-flow';
import type { GameSession } from './session';

export class RewardedGrant {
  private busy = false;

  constructor(
    private readonly session: GameSession,
    private readonly ads: AdsPort,
  ) {}

  isAvailable(): boolean {
    return this.ads.isRewardedAvailable();
  }

  async watchAndGrant(reward: Reward): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      let result: AdResult;
      try {
        result = await this.ads.showRewarded(reward.kind);
      } catch {
        result = 'error';
      }
      this.session.armGuard();
      if (result === 'watched') this.session.run((core) => core.grantRewarded(reward));
      const toastKey = rewardedToastKey(outcomeOf(result));
      if (toastKey) this.session.toast(toastKey);
    } finally {
      this.busy = false;
    }
  }
}
