import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../src/core/random';
import { makeBodySpec } from '../../src/core/spawn/body-params';
import { pickSpecies } from '../../src/core/spawn/species-pick';
import { Spawner, type SpawnContext } from '../../src/core/spawn/spawner';
import { advancePity, newPityCounters, rollTier } from '../../src/core/spawn/tier-roll';
import { createCatalog } from '../../src/core/catalog/catalog';
import { tempoFor } from '../../src/core/tempo/tempo';
import type { Tier } from '../../src/data/types';
import { catalog, config, data, speciesById, ZONE_VIEW } from './helpers';

const ctx = (maxSector: number, discovered: ReadonlySet<string> = new Set()): SpawnContext => ({
  maxSector,
  vanish: config.flight.vanishPoint,
  view: ZONE_VIEW,
  isDiscovered: (id) => discovered.has(id),
  rareFind: [],
  discovery: false,
  dispenserClosed: false,
});

/** Серия спавнов без таймера; вернуть тиры. */
function spawnTiers(maxSector: number, n: number, seed = 1, gd = data): Tier[] {
  const cat = createCatalog(gd.species, gd.config.release.sectors, gd.config.sectors.length);
  const spawner = new Spawner(gd.config, cat, createSeededRng(seed));
  return Array.from({ length: n }, () => spawner.spawn(ctx(maxSector)).tier);
}

describe('пул спавна', () => {
  it('зависит только от максимального сектора: при max 2 выпадают виды секторов 1–2 и только они', () => {
    const spawner = new Spawner(config, catalog, createSeededRng(2));
    const sectors = new Set<number>();
    for (let i = 0; i < 3000; i++) sectors.add(speciesById(spawner.spawn(ctx(2)).speciesId).sector);
    expect([...sectors].sort()).toEqual([1, 2]);
  });
});

describe('тир', () => {
  it('★★ не выпадают, пока максимальный сектор < 5', () => {
    for (const max of [1, 2, 3, 4]) expect(spawnTiers(max, 4000)).not.toContain('legend');
  });

  it('★★ выпадают при открытом секторе 5 и release.sectors = 5', () => {
    expect(spawnTiers(5, 4000)).toContain('legend');
  });

  it('при release.sectors = 3 ★★ нет даже с «сектором 5» в сейве, pity ★★ не копится', () => {
    const short = { ...data, config: { ...config, release: { ...config.release, sectors: 3 } } };
    const cat = createCatalog(short.species, 3, config.sectors.length);
    const spawner = new Spawner(short.config, cat, createSeededRng(4));
    const tiers = Array.from({ length: 2000 }, () => spawner.spawn(ctx(5)).tier);
    expect(tiers).not.toContain('legend');
    expect(spawner.pity.sinceLegend).toBe(0);
  });

  it('в пуле с ★★ обычные ★ тоже выпадают по броску, не только по pity', () => {
    const cat = catalog;
    const spawner = new Spawner(config, cat, createSeededRng(6));
    let rolledRare = 0;
    for (let i = 0; i < 20_000; i++) {
      const body = spawner.spawn(ctx(5));
      if (body.tier === 'rare' && body.forced === null) rolledRare += 1;
    }
    expect(rolledRare).toBeGreaterThan(0);
    // ≈ (1 − 0,005) × 3% = 2,985% бросков; с запасом на шум
    expect(rolledRare / 20_000).toBeGreaterThan(0.02);
  });

  it('последовательные броски: ★★ первым, ★ только если ★★ не выпал', () => {
    const always = { ...config.spawn, legendChance: 1, rareChance: 1 };
    const rng = createSeededRng(1);
    expect(rollTier(rng, { hasRare: true, hasLegend: true }, newPityCounters(), always).tier).toBe('legend');
    expect(rollTier(rng, { hasRare: true, hasLegend: false }, newPityCounters(), always).tier).toBe('rare');
    expect(rollTier(rng, { hasRare: false, hasLegend: false }, newPityCounters(), always).tier).toBe('common');
  });
});

describe('pity (spawn.pity, счётчики сессии)', () => {
  const never = { ...config.spawn, legendChance: 0, rareChance: 0 };
  const run = (available: { hasRare: boolean; hasLegend: boolean }, n: number): Tier[] => {
    const pity = newPityCounters();
    const rng = createSeededRng(1);
    return Array.from({ length: n }, () => {
      const { tier } = rollTier(rng, available, pity, never);
      advancePity(pity, tier, available);
      return tier;
    });
  };

  it('★ принудительно на 40-м спавне подряд без ★', () => {
    const tiers = run({ hasRare: true, hasLegend: false }, 120);
    const rareAt = tiers.flatMap((t, i) => (t === 'rare' ? [i + 1] : []));
    expect(rareAt).toEqual([40, 80, 120]);
    expect(config.spawn.pity.rareAfterSpawns).toBe(40);
  });

  it('★★ принудительно на 150-м спавне подряд без ★★', () => {
    const tiers = run({ hasRare: true, hasLegend: true }, 300);
    const legendAt = tiers.flatMap((t, i) => (t === 'legend' ? [i + 1] : []));
    expect(legendAt).toEqual([150, 300]);
    expect(config.spawn.pity.legendAfterSpawns).toBe(150);
  });

  it('тир, которого нет в пуле, pity не копит', () => {
    const pity = newPityCounters();
    advancePity(pity, 'common', { hasRare: false, hasLegend: false });
    expect(pity).toEqual({ sinceRare: 0, sinceLegend: 0 });
  });

  it('на реальном спавнере pity срабатывает на 40-м спавне (броски выключены)', () => {
    const quiet = { ...data, config: { ...config, spawn: never } };
    const tiers = spawnTiers(2, 40, 3, quiet);
    expect(tiers.slice(0, 39)).not.toContain('rare');
    expect(tiers[39]).toBe('rare');
  });
});

describe('вес ×3 неоткрытым', () => {
  it('неоткрытый вид выпадает примерно втрое чаще открытого', () => {
    const rng = createSeededRng(21);
    const commons = catalog.poolOfTier(1, 'common');
    const discovered = new Set(commons.slice(1).map((s) => s.id));
    const target = commons[0]?.id;
    let hits = 0;
    const n = 40_000;
    for (let i = 0; i < n; i++) {
      if (pickSpecies(rng, commons, (id) => discovered.has(id), config.spawn.undiscoveredWeight).id === target) hits += 1;
    }
    const w = config.spawn.undiscoveredWeight;
    const expected = w / (w + commons.length - 1);
    expect(hits / n).toBeGreaterThan(expected * 0.9);
    expect(hits / n).toBeLessThan(expected * 1.1);
    expect(hits / n).toBeGreaterThan((1 / commons.length) * 1.5);
  });
});

describe('параметры тела', () => {
  const tempo1 = tempoFor(1, config.sectorTempo);

  it('размер — только из sizes вида; star-red всегда L', () => {
    const rng = createSeededRng(8);
    for (let i = 0; i < 200; i++) {
      expect(makeBodySpec(rng, { id: i, species: speciesById('star-red'), tempo: tempo1, flight: config.flight, forced: null, vanish: config.flight.vanishPoint, view: ZONE_VIEW }).size).toBe('L');
      const rock = makeBodySpec(rng, { id: i, species: speciesById('planet-rock'), tempo: tempo1, flight: config.flight, forced: null, vanish: config.flight.vanishPoint, view: ZONE_VIEW });
      expect(['S', 'M']).toContain(rock.size);
    }
  });

  it('веса темпа сектора 5 сдвигают размер к S', () => {
    const count = (maxSector: number): number => {
      const rng = createSeededRng(9);
      const tempo = tempoFor(maxSector, config.sectorTempo);
      let s = 0;
      for (let i = 0; i < 20_000; i++) {
        if (makeBodySpec(rng, { id: i, species: speciesById('comet-ice'), tempo, flight: config.flight, forced: null, vanish: config.flight.vanishPoint, view: ZONE_VIEW }).size === 'S') s += 1;
      }
      return s;
    };
    expect(count(5)).toBeGreaterThan(count(1) * 1.2);
  });

  it('палитра 0/1, спутники только у планет (0–3, у кольцевой 2–3), без вращения у комет и кораблей', () => {
    const rng = createSeededRng(10);
    const make = (id: string) => makeBodySpec(rng, { id: 1, species: speciesById(id), tempo: tempo1, flight: config.flight, forced: null, vanish: config.flight.vanishPoint, view: ZONE_VIEW });
    const palettes = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const planet = make('planet-ice');
      palettes.add(planet.paletteIndex);
      expect(planet.satellites.length).toBeLessThanOrEqual(3);
      expect(Math.abs(planet.rotationDegPerSec)).toBeGreaterThanOrEqual(config.flight.rotationDegPerSec.min);
      const ring = make('planet-ring');
      expect(ring.satellites.length).toBeGreaterThanOrEqual(2);
      expect(make('comet-ice').satellites).toEqual([]);
      expect(make('comet-ice').rotationDegPerSec).toBe(0);
      expect(make('ship-shuttle').rotationDegPerSec).toBe(0);
    }
    expect([...palettes].sort()).toEqual([0, 1]);
  });

  it('спутники берутся из config.flight.satellites (диапазоны и ringIds)', () => {
    const rng = createSeededRng(11);
    const flight = { ...config.flight, satellites: { planet: { min: 1, max: 1 }, ring: { min: 3, max: 3 }, ringIds: ['planet-ice'] } };
    const make = (id: string) => makeBodySpec(rng, { id: 1, species: speciesById(id), tempo: tempo1, flight, forced: null, vanish: config.flight.vanishPoint, view: ZONE_VIEW });
    for (let i = 0; i < 50; i++) {
      expect(make('planet-ice').satellites).toHaveLength(3);
      expect(make('planet-ring').satellites).toHaveLength(1);
      expect(make('star-yellow').satellites).toHaveLength(0);
    }
  });

  it('жизнь — lifeSec × lifeFactor темпа', () => {
    const rng = createSeededRng(12);
    const tempo = tempoFor(5, config.sectorTempo);
    for (let i = 0; i < 200; i++) {
      const body = makeBodySpec(rng, { id: i, species: speciesById('star-blue'), tempo, flight: config.flight, forced: null, vanish: config.flight.vanishPoint, view: ZONE_VIEW });
      expect(body.lifeSec).toBeGreaterThanOrEqual(config.flight.lifeSec.min * tempo.lifeFactor);
      expect(body.lifeSec).toBeLessThanOrEqual(config.flight.lifeSec.max * tempo.lifeFactor);
    }
  });
});

describe('таймер спавна', () => {
  it('интервал — spawnIntervalSec × spawnIntervalFactor; при 7 телах спавн пропускается', () => {
    const spawner = new Spawner(config, catalog, createSeededRng(13));
    spawner.restartTimer(5);
    let elapsed = 0;
    const times: number[] = [];
    while (times.length < 50) {
      elapsed += 10;
      if (spawner.tick(10, 0, ctx(5))) times.push(elapsed);
    }
    const gaps = times.slice(1).map((t, i) => t - (times[i] ?? 0));
    const f = config.sectorTempo.spawnIntervalFactor[4] ?? 1;
    for (const g of gaps) {
      expect(g).toBeGreaterThanOrEqual(config.flight.spawnIntervalSec.min * f * 1000 - 10);
      expect(g).toBeLessThanOrEqual(config.flight.spawnIntervalSec.max * f * 1000 + 10);
    }
    let spawnedAtLimit = 0;
    for (let i = 0; i < 1000; i++) if (spawner.tick(10, config.flight.maxBodies, ctx(5))) spawnedAtLimit += 1;
    expect(spawnedAtLimit).toBe(0);
  });
});

describe('принудительные спавны и темп', () => {
  it('pity-спавн в секторе 5 живёт по темпу сектора 1 (lifeFactor 1)', () => {
    const quiet = { ...data, config: { ...config, spawn: { ...config.spawn, legendChance: 0, rareChance: 0 } } };
    const spawner = new Spawner(quiet.config, catalog, createSeededRng(14));
    const forced = Array.from({ length: 400 }, () => spawner.spawn(ctx(5))).filter((b) => b.forced === 'pityRare');
    expect(forced.length).toBeGreaterThan(0);
    const minLifeAt5 = config.flight.lifeSec.min * (config.sectorTempo.lifeFactor[4] ?? 1);
    expect(forced.some((b) => b.lifeSec > config.flight.lifeSec.max * (config.sectorTempo.lifeFactor[4] ?? 1))).toBe(true);
    expect(forced.every((b) => b.lifeSec >= config.flight.lifeSec.min && b.lifeSec >= minLifeAt5)).toBe(true);
  });
});
