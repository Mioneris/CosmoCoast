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

/**
 * Красная точка на вкладке «Музыка» (STYLE «Атлас», spec «Музыка»): горит, пока пыли хватает на самый дешёвый
 * из некупленных треков с ценой. Закрытый трек без цены (или все куплены) точку не зажигает.
 */
export function musicDot(trackItems: readonly ShopItem[], dust: number): boolean {
  let cheapest = Number.POSITIVE_INFINITY;
  for (const item of trackItems) if (!item.owned && Number.isFinite(item.price)) cheapest = Math.min(cheapest, item.price);
  return Number.isFinite(cheapest) && dust >= cheapest;
}

/** Что показывать в строке трека (view/music-list.ts только применяет флаги). */
export interface TrackRowView {
  readonly state: ItemState;
  /** Обводка «играет» (фон строки с подсветкой). */
  readonly highlighted: boolean;
  /** Акцентная кнопка «Выбрать». */
  readonly showSelect: boolean;
  /** Кнопка с ценой: закрытый трек с ценой. */
  readonly showPrice: boolean;
  readonly price: number;
  /** Подпись кнопки видна: «Выбрать» или цена. */
  readonly showLabel: boolean;
  /** Прозрачность цены и подписи: пыли не хватает — .5. */
  readonly alpha: number;
  readonly showPlaying: boolean;
  readonly showRewarded: boolean;
  /** Иконка ноты (на время буферизации превью вместо неё дуга). */
  readonly showNote: boolean;
}

export function trackRowView(view: ItemView, previewLoading: boolean): TrackRowView {
  const current = view.state === 'current';
  const owned = view.state === 'owned';
  const closed = !current && !owned;
  return {
    state: view.state,
    highlighted: current,
    showSelect: owned,
    showPrice: closed && view.priced,
    price: view.price,
    showLabel: owned || (closed && view.priced),
    alpha: closed && !view.canAfford ? 0.5 : 1,
    showPlaying: current,
    showRewarded: closed && view.showRewarded,
    showNote: !previewLoading,
  };
}

/** Куда попал тап в строке трека. */
export type TrackTarget = 'rewarded' | 'button' | 'row';
export type TrackAction = 'rewarded' | 'select' | 'buy' | 'preview' | 'none';

/**
 * Действие по тапу: rewarded — только у закрытого трека с кнопкой; кнопка выбирает купленный или покупает закрытый
 * (если хватает пыли); тап по строке выбирает купленный, у закрытого — превью (повторный тап останавливает, это решает вид).
 */
export function trackAction(view: ItemView, target: TrackTarget): TrackAction {
  const closed = view.state === 'buy' || view.state === 'locked';
  if (target === 'rewarded') return closed && view.showRewarded ? 'rewarded' : 'none';
  if (target === 'button') {
    if (view.state === 'owned') return 'select';
    return view.state === 'buy' && view.canAfford ? 'buy' : 'none';
  }
  if (view.state === 'owned') return 'select';
  return closed ? 'preview' : 'none';
}
