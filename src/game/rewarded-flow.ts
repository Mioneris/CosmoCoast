// Rewarded (spec «Монетизация»): добровольно, награда только после watched; отказ и ошибка ничего не отнимают.
// На время рекламы игра стоит (spec: «пауза, звук выключен»), после неё InputGuard глушит ввод guardMs
// (палец, закрывший рекламу, не лопнет тело). Награду выдаёт ядро: grantRewarded. Тишину, сброс сейва и
// самобудку игры вокруг показа делает AdFlow (services/ads/ad-flow.ts): исход приходит уже на живом кадре.
import type Phaser from 'phaser';
import type { Reward } from '../core/game-core';
import type { AdResult, AdsPort } from '../services/ports';
import { rewardedToastKey } from './model/rewarded-model';
import { SceneKey } from './scenes/keys';
import type { GameSession } from './session';

export interface RewardedDeps {
  readonly session: GameSession;
  readonly ads: AdsPort;
}

export type RewardedOutcome = 'granted' | 'closed' | 'failed';

/** Исход рекламы → исход награды: «error» и «unavailable» — тост «не удалось», «closed» — игрок отказался молча. */
export function outcomeOf(result: AdResult): RewardedOutcome {
  if (result === 'watched') return 'granted';
  return result === 'closed' ? 'closed' : 'failed';
}

/**
 * Показать rewarded и выдать награду при watched. Игра ставится на паузу, если шла (и возвращается,
 * если паузу поставили мы); экран-хозяин (оверлей, «Темы») игру уже остановил.
 */
export async function watchRewarded(from: Phaser.Scene, deps: RewardedDeps, reward: Reward): Promise<RewardedOutcome> {
  const plugin = from.scene;
  const pausedByUs = plugin.isActive(SceneKey.Game);
  if (pausedByUs) plugin.pause(SceneKey.Game);
  try {
    const outcome = outcomeOf(await deps.ads.showRewarded(reward.kind));
    if (outcome === 'granted') deps.session.run((core) => core.grantRewarded(reward));
    return notify(deps, outcome);
  } catch {
    return notify(deps, 'failed');
  } finally {
    deps.session.armGuard();
    if (pausedByUs && plugin.isPaused(SceneKey.Game)) plugin.resume(SceneKey.Game);
  }
}

/** Тост по исходу (ничего не отнимается): «Реклама не загрузилась» при error/unavailable. */
function notify(deps: RewardedDeps, outcome: RewardedOutcome): RewardedOutcome {
  const key = rewardedToastKey(outcome);
  if (key) deps.session.toast(key);
  return outcome;
}
