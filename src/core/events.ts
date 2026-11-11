// События ядра: каждая команда GameCore возвращает GameEvent[]; сцены только реагируют.
// Список — docs/architecture.md («Ядро: GameCore») плюс расширение Ф3 (reports/F3.md).
import type { InterstitialPlacement, Tier } from '../data/types';
import type { Counter } from './goals/goals';
import type { HintId } from './onboarding/hints';
import type { BodySpec } from './spawn/body-spec';

/** bar — по полоске; purchase — «Поехали!» у купленного сектора; travel — «Лететь» в открытый сектор из атласа. */
export type JumpVia = 'bar' | 'purchase' | 'travel';
export type UnlockVia = 'dust' | 'rewarded';
export type RewardKind = 'discovery' | 'doubleDust' | 'rareFind' | 'theme' | 'track';
export type SaveReason = 'card' | 'purchase' | 'theme' | 'track' | 'atlasClose' | 'themesClose' | 'jump' | 'discovery' | 'rareFind';

export type GameEvent =
  | { readonly type: 'BodySpawned'; readonly body: BodySpec }
  /** Тело долетело до края (z ≥ 1) и ушло без потерь. */
  | { readonly type: 'BodyExpired'; readonly id: number }
  | {
      readonly type: 'BodyPopped';
      readonly id: number;
      readonly speciesId: string;
      readonly tier: Tier;
      readonly x: number;
      readonly y: number;
      /** Пыль за тело (с ×2, без бонуса карточки). */
      readonly dust: number;
      readonly charge: number;
      readonly isNewCard: boolean;
    }
  | { readonly type: 'CardUnlocked'; readonly speciesId: string; readonly tier: Tier; readonly bonus: number; readonly atlas: Counter }
  | { readonly type: 'SectorCompleted'; readonly sector: number }
  | { readonly type: 'AtlasComplete' }
  | { readonly type: 'DustChanged'; readonly dust: number; readonly delta: number }
  | { readonly type: 'ChargeChanged'; readonly charge: number }
  | { readonly type: 'ChargeFull' }
  | { readonly type: 'JumpProgressChanged'; readonly progress: number; readonly target: number }
  /** Полоска полна или тап по полной полоске: открыть оверлей прыжка. */
  | {
      readonly type: 'JumpReady';
      readonly target: number;
      /** buy — «Купить и лететь» (цель ещё не куплена); fly — «Лететь». */
      readonly mode: 'buy' | 'fly';
      /** Цена цели (только buy). */
      readonly price?: number;
      /** Сколько пыли не хватает до следующего сектора и его id (только fly с нехваткой). */
      readonly need?: number;
      readonly needSector?: number;
      /** Показывать rewarded «Редкая находка». */
      readonly rareFindOffered: boolean;
    }
  | { readonly type: 'JumpOverlayClosed' }
  | { readonly type: 'JumpStarted'; readonly from: number; readonly to: number; readonly via: JumpVia; readonly clearedIds: readonly number[] }
  | { readonly type: 'JumpCompleted'; readonly sector: number; readonly via: JumpVia }
  | { readonly type: 'SectorBought'; readonly sector: number; readonly price: number }
  /** Награда «Редкая находка» выдана: заряд на сектор (тост ui.toast.rareArmed). */
  | { readonly type: 'RareFindArmed'; readonly sector: number }
  /** Спавн ★ награды «Редкая находка» (тост ui.toast.rareNear): один на каждый спавн. */
  | { readonly type: 'RareFindNear'; readonly sector: number; readonly bodyId: number }
  | { readonly type: 'ThemeUnlocked'; readonly id: string; readonly via: UnlockVia }
  | { readonly type: 'ThemeChanged'; readonly id: string }
  | { readonly type: 'TrackUnlocked'; readonly id: string; readonly via: UnlockVia }
  | { readonly type: 'TrackChanged'; readonly id: string }
  /** Награда «Новый вид» выдана: следующее тело — неоткрытый вид (BodySpawned с forced 'discovery'). */
  | { readonly type: 'DiscoveryArmed' }
  | { readonly type: 'DoubleDustChanged'; readonly active: boolean; readonly remainingMs: number }
  | { readonly type: 'HintShown'; readonly hint: HintId }
  | { readonly type: 'HintDismissed'; readonly hint: HintId }
  /** Атлас открыт; showGoalLine — строка цели ui.hint.goal при первом открытии после atlasHint. */
  | { readonly type: 'AtlasOpened'; readonly showGoalLine: boolean }
  /** Ответ «звать ли interstitial» в этом месте (решение — core/ads/interstitial-gate). */
  | { readonly type: 'InterstitialGate'; readonly placement: InterstitialPlacement; readonly call: boolean }
  | { readonly type: 'SoundChanged'; readonly on: boolean }
  /** Ключевое событие: сохранить сразу, мимо автосейва (docs/spec.md, «Сохранения»). */
  | { readonly type: 'SaveRequested'; readonly reason: SaveReason }
  | { readonly type: 'CardSeen'; readonly speciesId: string }
  | { readonly type: 'StateLoaded' }
  /** Команда не выполнена (покупка не по порядку, не хватает пыли и т. п.); состояние не менялось. */
  | { readonly type: 'CommandRejected'; readonly command: string; readonly reason: string };

export type GameEventType = GameEvent['type'];
export type EventOf<T extends GameEventType> = Extract<GameEvent, { type: T }>;
