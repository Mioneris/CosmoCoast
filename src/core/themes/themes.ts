// Темы (docs/spec.md, «Темы»): бесплатные открыты сразу, платные — за пыль или rewarded.
import type { Theme } from '../../data/types';

export type ThemeCheck = 'ok' | 'unknown' | 'owned' | 'notOwned' | 'free' | 'noDust';

export function freeThemeIds(themes: readonly Theme[]): string[] {
  return themes.filter((t) => t.price === 0).map((t) => t.id);
}

export function checkBuyTheme(id: string, owned: readonly string[], dust: number, themes: readonly Theme[]): ThemeCheck {
  const theme = themes.find((t) => t.id === id);
  if (!theme) return 'unknown';
  if (owned.includes(id)) return 'owned';
  if (dust < theme.price) return 'noDust';
  return 'ok';
}

/** «Открыть за рекламу» — на закрытой платной теме. */
export function checkRewardTheme(id: string, owned: readonly string[], themes: readonly Theme[]): ThemeCheck {
  const theme = themes.find((t) => t.id === id);
  if (!theme) return 'unknown';
  if (owned.includes(id)) return 'owned';
  return 'ok';
}

export function checkApplyTheme(id: string, owned: readonly string[]): ThemeCheck {
  return owned.includes(id) ? 'ok' : 'notOwned';
}
