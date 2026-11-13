// HUD как функция состояния ядра (docs/architecture.md: сцены ничего не считают, а реагируют на события).
// hudView — что показать по CoreStatus; hudEffects — разовые эффекты по событиям (тост, пульс, палец).
import type { CoreStatus } from '../../core/game-core';
import type { GameEvent } from '../../core/events';
import type { Reward } from '../../core/game-core';
import { jumpInfoOf, type JumpReadyInfo } from './jump-overlay-model';
import { rewardedView, type RewardedView } from './rewarded-model';

export interface HudView {
  readonly dust: number;
  /** Доля полоски «до прыжка», 0..1: в режиме «лопания» — тела, в режиме «пыль» — пыль до следующего сектора (jumpBarFill ядра). */
  readonly jumpRatio: number;
  readonly jumpFull: boolean;
  /** Все сектора релиза куплены: вместо полоски плашка «Новые галактики скоро» (Ф25). */
  readonly jumpSoon: boolean;
  readonly chip: { readonly sector: number; readonly n: number; readonly k: number; readonly complete: boolean };
  /** Кнопка «Атлас» появляется после первой карточки; «N/M». */
  readonly atlas: { readonly visible: boolean; readonly n: number; readonly m: number; readonly dot: boolean };
  readonly charge: { readonly ratio: number; readonly full: boolean };
  readonly sound: boolean;
  /** Кнопки rewarded: «Новый вид» (с кольцом заряда) и «×2». */
  readonly rewarded: RewardedView;
}

export function hudView(status: CoreStatus, chargeThreshold: number, rewardedAvailable = false): HudView {
  const ratio = (v: number, of: number): number => (of > 0 ? Math.max(0, Math.min(1, v / of)) : 0);
  return {
    dust: status.dust,
    jumpRatio: Math.max(0, Math.min(1, status.jumpBarFill)),
    jumpFull: status.jumpBarFull,
    jumpSoon: status.jumpBarMode === 'soon',
    chip: {
      sector: status.sector,
      n: status.sectorGoal.n,
      k: status.sectorGoal.total,
      complete: status.sectorGoal.total > 0 && status.sectorGoal.n >= status.sectorGoal.total,
    },
    atlas: { visible: status.cards > 0, n: status.atlas.n, m: status.atlas.total, dot: status.atlasDot },
    charge: { ratio: ratio(status.charge, chargeThreshold), full: status.chargeFull },
    sound: status.sound,
    rewarded: rewardedView(status, rewardedAvailable),
  };
}

export type PulseTarget = 'jumpBar' | 'sectorChip' | 'atlas';

export type HudEffect =
  | { readonly kind: 'toast'; readonly toast: { readonly type: 'newCard'; readonly speciesId: string } | { readonly type: 'atlasComplete' } | { readonly type: 'rareNear' } }
  /** Пульс: полоска и чип — onboarding.hints.pulseCount раз; «Атлас» — до первого открытия атласа (STYLE «UI»). */
  | { readonly kind: 'pulse'; readonly targets: readonly PulseTarget[] }
  | { readonly kind: 'pulseStop'; readonly targets: readonly PulseTarget[] }
  | { readonly kind: 'tapHint'; readonly show: boolean }
  /** Открыть оверлей прыжка. */
  | { readonly kind: 'openJumpOverlay'; readonly info: JumpReadyInfo };

/** События, после которых HUD перечитывает status() ядра. */
const REFRESH_ON: ReadonlySet<GameEvent['type']> = new Set<GameEvent['type']>([
  'DustChanged',
  'ChargeChanged',
  'ChargeFull',
  'JumpProgressChanged',
  'CardUnlocked',
  'CardSeen',
  'SectorCompleted',
  'SoundChanged',
  'JumpCompleted',
  'SectorBought',
  'StateLoaded',
  'DoubleDustChanged',
  'DiscoveryArmed',
  'JumpStarted',
  'JumpOverlayClosed',
]);

export interface HudReaction {
  readonly refresh: boolean;
  readonly effects: readonly HudEffect[];
}

export function hudReaction(events: readonly GameEvent[]): HudReaction {
  const effects: HudEffect[] = [];
  let refresh = false;
  for (const e of events) {
    if (REFRESH_ON.has(e.type)) refresh = true;
    switch (e.type) {
      case 'CardUnlocked':
        effects.push({ kind: 'toast', toast: { type: 'newCard', speciesId: e.speciesId } });
        break;
      case 'RareFindNear':
        effects.push({ kind: 'toast', toast: { type: 'rareNear' } });
        break;
      case 'AtlasComplete':
        effects.push({ kind: 'toast', toast: { type: 'atlasComplete' } });
        break;
      case 'HintShown':
        if (e.hint === 'tapHint') effects.push({ kind: 'tapHint', show: true });
        else if (e.hint === 'jumpHint') effects.push({ kind: 'pulse', targets: ['jumpBar', 'sectorChip'] });
        else effects.push({ kind: 'pulse', targets: ['atlas'] });
        break;
      case 'HintDismissed':
        if (e.hint === 'tapHint') effects.push({ kind: 'tapHint', show: false });
        break;
      case 'AtlasOpened':
        effects.push({ kind: 'pulseStop', targets: ['atlas'] });
        break;
      case 'JumpReady':
        effects.push({ kind: 'pulseStop', targets: ['jumpBar'] }, { kind: 'openJumpOverlay', info: jumpInfoOf(e) });
        break;
      case 'JumpOverlayClosed':
        // полная полоска и так мигает (jump-bar-fx.ts); пульса scale больше нет
        break;
      case 'JumpStarted':
        effects.push({ kind: 'pulseStop', targets: ['jumpBar'] });
        break;
      default:
        break;
    }
  }
  return { refresh, effects };
}

/** Кнопки HUD и что они делают. */
export type HudButtonId = 'pause' | 'sound' | 'atlas' | 'discovery' | 'themes' | 'jumpBar' | 'double';

export type HudCommand =
  | { readonly kind: 'pause' }
  | { readonly kind: 'toggleSound' }
  | { readonly kind: 'openAtlas' }
  | { readonly kind: 'openThemes' }
  /** Тап по полной полоске: ядро снова открывает оверлей (JumpReady). */
  | { readonly kind: 'openJumpOverlay' }
  /** Тап по плашке «Новые галактики скоро»: только тост. */
  | { readonly kind: 'soonToast' }
  /** Rewarded-кнопка: показать рекламу, при watched — grantRewarded. */
  | { readonly kind: 'rewarded'; readonly reward: Extract<Reward, { kind: 'discovery' | 'doubleDust' }> };

export function hudCommand(id: HudButtonId, view: HudView): HudCommand | null {
  switch (id) {
    case 'pause':
      return { kind: 'pause' };
    case 'sound':
      return { kind: 'toggleSound' };
    case 'atlas':
      return view.atlas.visible ? { kind: 'openAtlas' } : null;
    case 'themes':
      return { kind: 'openThemes' };
    case 'discovery':
      return view.rewarded.discoveryReady ? { kind: 'rewarded', reward: { kind: 'discovery' } } : null;
    case 'double':
      return view.rewarded.doubleOffer ? { kind: 'rewarded', reward: { kind: 'doubleDust' } } : null;
    case 'jumpBar':
      if (view.jumpSoon) return { kind: 'soonToast' };
      return view.jumpFull ? { kind: 'openJumpOverlay' } : null;
  }
}
