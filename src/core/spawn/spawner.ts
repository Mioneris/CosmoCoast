// Спавнер: таймер интервала, выбор вида и параметры тела (docs/spec.md, «Полёт и спавн»,
// «Выбор вида на спавне»). Принудительные спавны (первое тело, «Редкая находка», pity)
// обходят броски и темпом не меняются: их размер и жизнь — по темпу сектора 1 (spec, «Темп секторов»).
import type { Config, Point, Species } from '../../data/types';
import type { VisibleArea } from '../flight/visible';
import { zoneArea } from '../flight/visible';
import type { Catalog } from '../catalog/catalog';
import type { Rng } from '../ports';
import { uniform } from '../random';
import { tempoFor, type Tempo } from '../tempo/tempo';
import { makeBodySpec } from './body-params';
import type { BodySpec, ForcedSpawn } from './body-spec';
import { pickSpecies } from './species-pick';
import { advancePity, newPityCounters, rollTier, type PityCounters, type TierAvailability } from './tier-roll';

export interface SpawnContext {
  readonly maxSector: number;
  /** Текущая V (блуждающая точка схода) в момент спавна. */
  readonly vanish: Point;
  /** Видимая область окна на момент спавна (края боковых тел). */
  readonly view: VisibleArea;
  readonly isDiscovered: (id: string) => boolean;
  /** Кандидаты «Редкой находки» (★ целевого сектора, ещё не открытые); пусто — обычный спавн. */
  readonly rareFind: readonly Species[];
}

export class Spawner {
  readonly pity: PityCounters = newPityCounters();
  private untilNextMs = 0;
  private nextId = 1;
  private readonly referenceTempo: Tempo;

  constructor(
    private readonly config: Config,
    private readonly catalog: Catalog,
    private readonly rng: Rng,
  ) {
    this.referenceTempo = tempoFor(1, config.sectorTempo);
  }

  tempo(maxSector: number): Tempo {
    return tempoFor(maxSector, this.config.sectorTempo);
  }

  /** Интервал до следующего спавна с множителем темпа, мс. */
  intervalMs(maxSector: number): number {
    const { min, max } = this.config.flight.spawnIntervalSec;
    return uniform(this.rng, min, max) * this.tempo(maxSector).spawnIntervalFactor * 1000;
  }

  /** Перезапуск таймера (после прыжка, после первого тела). */
  restartTimer(maxSector: number): void {
    this.untilNextMs = this.intervalMs(maxSector);
  }

  /**
   * Двигает таймер. Когда он истёк — интервал заново и, если на экране меньше maxBodies,
   * новое тело. Иначе null (пропуск спавна, как в прототипе).
   */
  tick(dtMs: number, bodiesOnScreen: number, ctx: SpawnContext): BodySpec | null {
    this.untilNextMs -= dtMs;
    if (this.untilNextMs > 0) return null;
    this.untilNextMs += this.intervalMs(ctx.maxSector);
    if (this.untilNextMs <= 0) this.untilNextMs = this.intervalMs(ctx.maxSector);
    if (bodiesOnScreen >= this.config.flight.maxBodies) return null;
    return this.spawn(ctx);
  }

  /** Первое тело сессии: onboarding.firstBodySpeciesId в точке и размере onboarding.firstBody. */
  spawnFirstBody(maxSector: number, vanish: Point): BodySpec {
    const { firstBodySpeciesId, firstBody } = this.config.onboarding;
    const species = this.catalog.byId(firstBodySpeciesId);
    if (!species) throw new Error('onboarding.firstBodySpeciesId нет в species.json');
    const size = firstBody.size;
    const at = { x: firstBody.x, y: firstBody.y };
    this.countSpawn(species, maxSector);
    return makeBodySpec(this.rng, {
      id: this.nextId++,
      species,
      tempo: this.referenceTempo,
      flight: this.config.flight,
      forced: 'firstBody',
      vanish,
      view: zoneArea(this.config.canvas),
      pinned: { at, size },
    });
  }

  /** Обычный или принудительный спавн (без таймера). */
  spawn(ctx: SpawnContext): BodySpec {
    const { species, forced } = this.chooseSpecies(ctx);
    this.countSpawn(species, ctx.maxSector);
    const tempo = forced !== null ? this.referenceTempo : this.tempo(ctx.maxSector);
    return makeBodySpec(this.rng, { id: this.nextId++, species, tempo, flight: this.config.flight, forced, vanish: ctx.vanish, view: ctx.view });
  }

  private availability(maxSector: number): TierAvailability {
    return {
      hasRare: this.catalog.poolOfTier(maxSector, 'rare').length > 0,
      hasLegend: this.catalog.poolOfTier(maxSector, 'legend').length > 0,
    };
  }

  private countSpawn(species: Species, maxSector: number): void {
    advancePity(this.pity, species.tier, this.availability(maxSector));
  }

  private chooseSpecies(ctx: SpawnContext): { species: Species; forced: ForcedSpawn | null } {
    const { spawn } = this.config;
    if (ctx.rareFind.length > 0) {
      return { species: pickSpecies(this.rng, ctx.rareFind, ctx.isDiscovered, 1), forced: 'rareFind' };
    }
    const roll = rollTier(this.rng, this.availability(ctx.maxSector), this.pity, spawn);
    const candidates = this.catalog.poolOfTier(ctx.maxSector, roll.tier);
    const species = pickSpecies(this.rng, candidates, ctx.isDiscovered, spawn.undiscoveredWeight);
    const forced: ForcedSpawn | null = roll.byPity ? (roll.tier === 'legend' ? 'pityLegend' : 'pityRare') : null;
    return { species, forced };
  }
}
