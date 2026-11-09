// Бюджет частиц FX (docs/STYLE.md, «Лопание (FX)»; config.json → particles): единый пул ≤ max.
// Правило «при исчерпании новые рождаются вполовину» (решено Claude, Ф4): если всплеск из n частиц
// не помещается в свободные места, рождается ceil(n/2), но не больше свободных; пул не переполняется.
export interface ParticleLimits {
  readonly max: number;
  readonly halfWhenExhausted: boolean;
}

export function particlesToSpawn(requested: number, inUse: number, limits: ParticleLimits): number {
  const want = Math.max(0, Math.floor(requested));
  const free = Math.max(0, limits.max - inUse);
  if (want <= free) return want;
  return Math.min(free, limits.halfWhenExhausted ? Math.ceil(want / 2) : want);
}

/** Счётчик занятых мест пула. */
export class ParticleBudget {
  private used = 0;

  constructor(private readonly limits: ParticleLimits) {}

  get inUse(): number {
    return this.used;
  }

  get max(): number {
    return this.limits.max;
  }

  /** Сколько частиц можно родить из запрошенных; места сразу занимаются. */
  take(requested: number): number {
    const granted = particlesToSpawn(requested, this.used, this.limits);
    this.used += granted;
    return granted;
  }

  release(count = 1): void {
    this.used = Math.max(0, this.used - count);
  }
}

/** Делит выданное число частиц между группами всплеска пропорционально запросу (сумма = granted). */
export function splitGranted(groups: readonly number[], granted: number): number[] {
  const total = groups.reduce((a, b) => a + b, 0);
  if (total <= 0 || granted <= 0) return groups.map(() => 0);
  if (granted >= total) return [...groups];
  const shares = groups.map((g) => (g * granted) / total);
  const out = shares.map(Math.floor);
  let rest = granted - out.reduce((a, b) => a + b, 0);
  const order = shares.map((s, i) => ({ i, frac: s - Math.floor(s) })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (rest <= 0) break;
    out[i] = (out[i] ?? 0) + 1;
    rest -= 1;
  }
  return out;
}
