// Обучение (docs/spec.md, «Обучение»): три подсказки, каждая один раз. Флаги atlasHint и jumpHint
// ставятся при показе, tapHint — при первом лопании (GameCore).
import type { Config } from '../../data/types';

export type HintId = 'tapHint' | 'atlasHint' | 'jumpHint';

export interface HintFlags {
  readonly tapHint: boolean;
  readonly atlasHint: boolean;
  readonly jumpHint: boolean;
}

/** tapHint — только при 0 карточек (вместе с первым телом сессии). */
export function shouldShowTapHint(cards: number, flags: HintFlags): boolean {
  return cards === 0 && !flags.tapHint;
}

/** atlasHint — после первой карточки. */
export function shouldShowAtlasHint(cards: number, flags: HintFlags): boolean {
  return cards >= 1 && !flags.atlasHint;
}

/** jumpHint — на onboarding.hints.jumpBarAtBodies-м лопнутом теле, пока не было ни одного оверлея прыжка. */
export function shouldShowJumpHint(
  jumpProgress: number,
  flags: HintFlags,
  jumpOverlaySeen: boolean,
  hints: Config['onboarding']['hints'],
): boolean {
  return !flags.jumpHint && !jumpOverlaySeen && jumpProgress === hints.jumpBarAtBodies;
}
