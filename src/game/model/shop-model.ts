// Состояния строки сектора, плитки темы и строки трека по данным ядра (без Phaser).
// Экраны ничего не считают: цена, «владеет», «выбрано» и «хватает ли пыли» приходят из GameCore.
import type { ShopItem, SectorRow } from '../../core/game-core';

/** go — куплен и ещё не посещён: «Поехали!» (spec, вариант B); fly — открыт, но не текущий: «Лететь» (перелёт, spec 10.11). */
export type SectorAction = 'buy' | 'go' | 'here' | 'fly' | 'locked';

export interface SectorRowView {
  readonly id: number;
  readonly action: SectorAction;
  readonly price: number;
  /** Кнопка «Купить» с α .5: пыли не хватает. */
  readonly dimmed: boolean;
  readonly progress: { readonly n: number; readonly k: number; readonly complete: boolean };
}

export function sectorRowView(row: SectorRow): SectorRowView {
  return {
    id: row.id,
    action: row.state === 'open' ? (row.fresh ? 'go' : 'fly') : row.state,
    price: row.price,
    dimmed: row.state === 'buy' && !row.canAfford,
    progress: { n: row.cards.n, k: row.cards.total, complete: row.cards.total > 0 && row.cards.n >= row.cards.total },
  };
}

export type ItemState = 'current' | 'owned' | 'buy' | 'locked';

export interface ItemView {
  readonly id: string;
  readonly state: ItemState;
  readonly price: number;
  /** Цена задана (у трека без цены в лестнице — нет). */
  readonly priced: boolean;
  readonly canAfford: boolean;
  /** Показывать кнопку rewarded «Открыть»: закрыт, разрешено по цене, реклама доступна. */
  readonly showRewarded: boolean;
  /** Кнопка покупки за пыль: закрыт и цена задана. */
  readonly showBuy: boolean;
}

export function itemView(item: ShopItem, dust: number, rewardedAvailable: boolean): ItemView {
  const priced = Number.isFinite(item.price);
  const state: ItemState = item.current ? 'current' : item.owned ? 'owned' : priced ? 'buy' : 'locked';
  const closed = !item.owned;
  return {
    id: item.id,
    state,
    price: item.price,
    priced,
    canAfford: priced && dust >= item.price,
    showRewarded: closed && item.adUnlock && rewardedAvailable,
    showBuy: closed && priced,
  };
}
