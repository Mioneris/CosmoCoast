// Рецепт лопания по типу и тиру (docs/STYLE.md, «Лопание (FX)»). Только состав и числа, без Phaser:
// сцена берёт рецепт и рождает частицы в пределах бюджета пула.
// Частицы пула: искры, штрихи, обломки, пылинки. Вспышка, кольца и 4-лучевой блик — отдельные спрайты
// (в таблице STYLE они идут «+ N спрайтов»), в лимит частиц не входят.
import type { Kind, Tier } from '../../data/types';
import { FX } from '../style';

export type RingColor = 'body' | 'rare' | 'legend';
export type SparkColor = 'body' | 'metal' | 'rare';

export interface RingSpec {
  readonly delayMs: number;
  readonly color: RingColor;
}

export interface FxRecipe {
  readonly sparks: number;
  readonly sparkColor: SparkColor;
  readonly streaks: number;
  readonly chunks: number;
  readonly dust: number;
  readonly rings: readonly RingSpec[];
  readonly sparkle: boolean;
  readonly shake: { readonly px: number; readonly ms: number } | null;
  readonly vignette: { readonly alpha: number; readonly color: string } | null;
}

const BASE_DUST = 6;
const BODY_RING: RingSpec = { delayMs: 0, color: 'body' };

type BaseRecipe = Omit<FxRecipe, 'shake' | 'vignette'>;

const base = (r: Partial<BaseRecipe>): BaseRecipe => ({
  sparks: 0,
  sparkColor: 'body',
  streaks: 0,
  chunks: 0,
  dust: BASE_DUST,
  rings: [],
  sparkle: false,
  ...r,
});

/**
 * Обычный тир по таблице STYLE. Корабль бывает только ★★: строка таблицы (12 искр, 6 обломков, 12 пылинок,
 * 2 кольца + третье от ★★ = 30 частиц) получается из базы 6 искр после правил тира ниже.
 */
const BY_KIND: Readonly<Record<Kind, BaseRecipe>> = {
  comet: base({ streaks: 10 }),
  meteor: base({ streaks: 10 }),
  star: base({ sparks: 12, sparkle: true }),
  planet: base({ rings: [BODY_RING], chunks: 6, sparks: 8 }),
  asteroid: base({ chunks: 6, sparks: 8 }),
  junk: base({ chunks: 6, sparks: 8, sparkColor: 'metal' }),
  anomaly: base({ rings: [BODY_RING], sparks: 10 }),
  ship: base({ rings: [BODY_RING], chunks: 6, sparks: 6 }),
};

export function fxRecipe(kind: Kind, tier: Tier): FxRecipe {
  const r = BY_KIND[kind];
  if (tier === 'common') return { ...r, shake: null, vignette: null };
  // ★: искр ×2 (смесь с #FF7AD9), пылинок 12, два кольца (второе через 80 мс), тряска, виньетка.
  const rareRings: RingSpec[] = [BODY_RING, { delayMs: FX.rare.ringDelayMs, color: 'rare' }];
  const rare: FxRecipe = {
    ...r,
    sparks: r.sparks * FX.rare.sparkMultiplier,
    sparkColor: 'rare',
    dust: FX.rare.dust,
    rings: rareRings,
    shake: FX.rare.shake,
    vignette: { alpha: FX.rare.vignetteAlpha, color: FX.rare.color },
  };
  if (tier === 'rare') return rare;
  // ★★: как ★, плюс третье кольцо #FFD36B через 160 мс, виньетка .10, тряска 200 мс.
  return {
    ...rare,
    rings: [...rareRings, { delayMs: FX.legend.ringDelayMs, color: 'legend' }],
    shake: FX.legend.shake,
    vignette: { alpha: FX.legend.vignetteAlpha, color: FX.legend.color },
  };
}

/** Число частиц пула во всплеске (без вспышки, колец и блика). */
export function particleCount(recipe: FxRecipe): number {
  return recipe.sparks + recipe.streaks + recipe.chunks + recipe.dust;
}
