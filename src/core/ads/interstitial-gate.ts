// Звать ли interstitial (docs/spec.md, «Монетизация»). Таймеров и счётчиков нет: когда реклама
// реально показывается, решает Bridge. Только места из ads.interstitialPlacements; места из
// ads.requireFirstJump молчат до первого гиперпрыжка; закрытие атласа сразу после покупки сектора — нет.
import type { Config, InterstitialPlacement } from '../../data/types';

export interface InterstitialContext {
  readonly firstJump: boolean;
  /** Атлас закрывается с купленным сектором: дальше гиперпрыжок без рекламы. */
  readonly sectorJustBought: boolean;
}

export function shouldCallInterstitial(
  placement: InterstitialPlacement,
  ctx: InterstitialContext,
  ads: Config['ads'],
): boolean {
  if (!ads.interstitialPlacements.includes(placement)) return false;
  if (placement === 'atlasClose' && ctx.sectorJustBought) return false;
  if (ads.requireFirstJump.includes(placement) && !ctx.firstJump) return false;
  return true;
}
