// HUD как функция состояния ядра (docs/architecture.md: сцены ничего не считают, а реагируют на события).
// hudView — что показать по CoreStatus; hudEffects — разовые эффекты по событиям (тост, пульс, палец).
import type { CoreStatus } from '../../core/game-core';
import type { GameEvent } from '../../core/events';

export interface HudView {
  readonly dust: number;
  /** Доля полоски «до прыжка», 0..1. */
  readonly jumpRatio: number;
  readonly jumpFull: boolean;
  readonly chip: { readonly sector: number; readonly n: number; readonly k: number; readonly complete: boolean };
  /** Кнопка «Атлас» появляется после первой карточки; «N/M». */
  readonly atlas: { readonly visible: boolean; readonly n: number; readonly m: number; readonly dot: boolean };
  readonly charge: { readonly ratio: number; readonly full: boolean };
  readonly sound: boolean;
}

export function hudView(status: CoreStatus, jumpTarget: number, chargeThreshold: number): HudView {
  const ratio = (v: number, of: number): number => (of > 0 ? Math.max(0, Math.min(1, v / of)) : 0);
  return {
    dust: status.dust,
    jumpRatio: ratio(status.jumpProgress, jumpTarget),
    jumpFull: status.jumpBarFull,
    chip: {
      sector: status.sector,
      n: status.sectorGoal.n,
      k: status.sectorGoal.total,
      complete: status.sectorGoal.total > 0 && status.sectorGoal.n >= status.sectorGoal.total,
    },
    atlas: { visible: status.cards > 0, n: status.atlas.n, m: status.atlas.total, dot: status.atlasDot },
    charge: { ratio: ratio(status.charge, chargeThreshold), full: status.chargeFull },
    sound: status.sound,
  };
}

export type PulseTarget = 'jumpBar' | 'sectorChip' | 'atlas';

export type HudEffect =
  | { readonly kind: 'toast'; readonly toast: { readonly type: 'newCard'; readonly speciesId: string } | { readonly type: 'atlasComplete' } }
  /** Пульс: полоска и чип — onboarding.hints.pulseCount раз; «Атлас» — до первого открытия атласа (STYLE «UI»). */
  | { readonly kind: 'pulse'; readonly targets: readonly PulseTarget[] }
  | { readonly kind: 'pulseStop'; readonly targets: readonly PulseTarget[] }
  | { readonly kind: 'tapHint'; readonly show: boolean }
  /** Экран следующей фазы (оверлей прыжка — Ф6): HUD пишет в консоль. */
  | { readonly kind: 'stub'; readonly what: 'jumpOverlay' };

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
        effects.push({ kind: 'stub', what: 'jumpOverlay' });
        break;
      default:
        break;
    }
  }
  return { refresh, effects };
}

/** Кнопки HUD и что они делают: пауза, звук, атлас и «Темы» — по-настоящему (Ф5); сверхновая и оверлей прыжка — заглушки Ф6. */
export type HudButtonId = 'pause' | 'sound' | 'atlas' | 'supernova' | 'themes' | 'jumpBar';

export type HudCommand =
  | { readonly kind: 'pause' }
  | { readonly kind: 'toggleSound' }
  | { readonly kind: 'openAtlas' }
  | { readonly kind: 'openThemes' }
  | { readonly kind: 'stub'; readonly what: 'supernova' | 'jumpOverlay' };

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
    case 'supernova':
      return { kind: 'stub', what: 'supernova' };
    case 'jumpBar':
      return view.jumpFull ? { kind: 'stub', what: 'jumpOverlay' } : null;
  }
}
