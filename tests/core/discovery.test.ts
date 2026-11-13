// «Новый вид» (docs/spec.md, «Новый вид»): полный заряд → награда → следующее тело — неоткрытый вид пула
// максимального сектора; флаг discoveryPending живёт в сейве до лопания; кнопка скрыта без неоткрытых.
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/events';
import type { GameCore } from '../../src/core/game-core';
import { createSeededRng } from '../../src/core/random';
import { rollDiscoveryTier } from '../../src/core/spawn/tier-roll';
import { pathLength } from '../../src/core/flight/patterns';
import { tempoFor } from '../../src/core/tempo/tempo';
import { Spawner, type SpawnContext } from '../../src/core/spawn/spawner';
import type { Tier } from '../../src/data/types';
import { catalog, config, data, has, makeCore, must, ofType, popBody, saveJson, speciesById, speciesUpTo, tickUntil, withConfig, ZONE_VIEW } from './helpers';

const threshold = config.discovery.chargeThreshold;
const charged = (fields: Record<string, unknown> = {}): string => saveJson({ species: { 'planet-rock': 1 }, charge: threshold, ...fields });
const discoveryBody = (ev: readonly GameEvent[]) => ofType(ev, 'BodySpawned').map((e) => e.body).find((b) => b.forced === 'discovery');
const flying = (core: GameCore) => core.bodySpecs().filter((b) => b.forced === 'discovery');

const ctx = (maxSector: number, discovered: ReadonlySet<string>): SpawnContext => ({
  maxSector,
  vanish: config.flight.vanishPoint,
  view: ZONE_VIEW,
  isDiscovered: (id) => discovered.has(id),
  rareFind: [],
  discovery: true,
  dispenserClosed: false,
});

describe('«Новый вид»: выбор вида', () => {
  it('только неоткрытые виды пула максимального сектора, траектория по типу вида', () => {
    for (const maxSector of [1, 3, 5]) {
      const discovered = new Set(catalog.pool(maxSector).filter((_, i) => i % 2 === 0).map((s) => s.id));
      const spawner = new Spawner(config, catalog, createSeededRng(maxSector));
      for (let i = 0; i < 400; i++) {
        const body = spawner.spawn(ctx(maxSector, discovered));
        expect(body.forced).toBe('discovery');
        expect(discovered.has(body.speciesId)).toBe(false);
        expect(speciesById(body.speciesId).sector).toBeLessThanOrEqual(maxSector);
        expect(body.path.pattern).toBe(config.flight.patternByKind[body.kind]);
      }
    }
  });

  it('траектория по типу: комета — flyby, метеор — fall, астероид — drift, планета — depth', () => {
    const expected = { comet: 'flyby', meteor: 'fall', asteroid: 'drift', planet: 'depth' } as const;
    for (const [kind, pattern] of Object.entries(expected)) {
      const s = catalog.pool(1).find((x) => x.kind === kind);
      expect(s, kind).toBeDefined();
      const only = new Set(catalog.pool(1).filter((x) => x.id !== s?.id).map((x) => x.id));
      expect(new Spawner(config, catalog, createSeededRng(3)).spawn(ctx(1, only)).path.pattern).toBe(pattern);
    }
  });

  it('жизнь depth-награды × lifeFactor; скорость боковой в lifeFactor раз ниже обычной того же вида', () => {
    const f = config.discovery.lifeFactor;
    const base = tempoFor(1, config.sectorTempo).lifeFactor;
    const sideways = catalog.pool(1).filter((s) => config.flight.patternByKind[s.kind] !== 'depth');
    expect(sideways.length).toBeGreaterThan(0);
    for (const s of catalog.pool(1)) {
      const only = new Set(catalog.pool(1).filter((x) => x.id !== s.id).map((x) => x.id));
      const pattern = config.flight.patternByKind[s.kind];
      for (let seed = 1; seed <= 30; seed++) {
        const body = new Spawner(config, catalog, createSeededRng(seed)).spawn(ctx(1, only));
        if (pattern === 'depth') {
          const { lifeSec } = config.flight;
          const k = config.flight.patterns.depth.lifeFactor * base * f;
          expect(body.lifeSec).toBeGreaterThanOrEqual(lifeSec.min * k - 1e-9);
          expect(body.lifeSec).toBeLessThanOrEqual(lifeSec.max * k + 1e-9);
        } else {
          const speed = pathLength(body.path) / body.lifeSec;
          const { min, max } = config.flight.patterns[pattern].speedPxPerSec;
          expect(speed).toBeGreaterThanOrEqual((min / f) / base - 1e-6);
          expect(speed).toBeLessThanOrEqual((max / f) / base + 1e-6);
        }
      }
    }
  });

  it('броски тира идут внутри неоткрытых: ★★ и ★ по шансам spawn, иначе обычный', () => {
    const all = { common: true, rare: true, legend: true };
    const count: Record<Tier, number> = { common: 0, rare: 0, legend: 0 };
    const rng = createSeededRng(11);
    const n = 40_000;
    for (let i = 0; i < n; i++) count[must(rollDiscoveryTier(rng, all, config.spawn))] += 1;
    expect(count.legend / n).toBeCloseTo(config.spawn.legendChance, 2);
    expect(count.rare / n).toBeCloseTo(config.spawn.rareChance, 2);
    expect(count.common).toBeGreaterThan(n * 0.9);
  });

  it('тир без неоткрытых видов пропускается', () => {
    const rng = createSeededRng(5);
    for (let i = 0; i < 200; i++) {
      expect(rollDiscoveryTier(rng, { common: false, rare: true, legend: false }, config.spawn)).toBe('rare');
      expect(rollDiscoveryTier(rng, { common: false, rare: false, legend: true }, config.spawn)).toBe('legend');
      expect(rollDiscoveryTier(rng, { common: true, rare: false, legend: false }, config.spawn)).toBe('common');
      expect(rollDiscoveryTier(rng, { common: false, rare: true, legend: true }, config.spawn)).not.toBe('common');
    }
    expect(rollDiscoveryTier(rng, { common: false, rare: false, legend: false }, config.spawn)).toBeNull();
    // в пуле сектора 5 остались только ★★: тело награды — корабль
    const discovered = new Set(catalog.pool(5).filter((s) => s.tier !== 'legend').map((s) => s.id));
    const spawner = new Spawner(config, catalog, createSeededRng(2));
    for (let i = 0; i < 50; i++) expect(speciesById(spawner.spawn(ctx(5, discovered)).speciesId).tier).toBe('legend');
  });

  it('неоткрытых нет — обычный спавн, без пометки discovery', () => {
    const everything = new Set(catalog.pool(2).map((s) => s.id));
    const spawner = new Spawner(config, catalog, createSeededRng(4));
    for (let i = 0; i < 100; i++) expect(spawner.spawn(ctx(2, everything)).forced).not.toBe('discovery');
  });
});

describe('«Новый вид»: команда и заряд', () => {
  it('без полного заряда — отказ, состояние не меняется', () => {
    const core = makeCore(charged({ charge: threshold - 1 }));
    const ev = core.activateDiscovery();
    expect(ofType(ev, 'CommandRejected')[0]?.reason).toBe('notCharged');
    expect(core.status().charge).toBe(threshold - 1);
    expect(core.status().discoveryPending).toBe(false);
  });

  it('порог заряда — discovery.chargeThreshold', () => {
    const low = withConfig((c) => ({ ...c, discovery: { ...c.discovery, chargeThreshold: 5 } }));
    const core = makeCore(saveJson({ species: { 'planet-rock': 1 }, charge: 5 }), 1, low);
    expect(core.status().chargeFull).toBe(true);
    expect(has(core.grantRewarded({ kind: 'discovery' }), 'DiscoveryArmed')).toBe(true);
  });

  it('награда: заряд обнулён, тело неоткрытого вида приходит сразу, флаг в сейве, просьба сохранить', () => {
    const core = makeCore(charged());
    core.tick(16);
    const ev = core.grantRewarded({ kind: 'discovery' });
    expect(has(ev, 'CommandRejected')).toBe(false);
    expect(ofType(ev, 'ChargeChanged')[0]?.charge).toBe(0);
    expect(has(ev, 'DiscoveryArmed')).toBe(true);
    expect(ofType(ev, 'SaveRequested').map((e) => e.reason)).toContain('discovery');
    const body = must(discoveryBody(ev), 'тело награды');
    expect(core.isDiscovered(body.speciesId)).toBe(false);
    expect(core.status()).toMatchObject({ charge: 0, chargeFull: false, discoveryPending: true });
    expect(core.snapshot().discoveryPending).toBe(true);
    expect(core.hasUnsavedChanges()).toBe(true);
  });

  it('повторная награда, пока тело не лопнуто, отклоняется', () => {
    const core = makeCore(charged());
    core.grantRewarded({ kind: 'discovery' });
    core.load(JSON.stringify({ ...core.snapshot(), charge: threshold }));
    expect(ofType(core.activateDiscovery(), 'CommandRejected')[0]?.reason).toBe('pending');
  });

  it('лопнул тело награды: карточка, пыль с бонусом, заряд растёт как обычно, флаг снят', () => {
    const core = makeCore(charged());
    const body = must(discoveryBody(core.grantRewarded({ kind: 'discovery' })));
    core.tick(1500);
    const ev = popBody(core, body.id);
    const species = speciesById(body.speciesId);
    expect(ofType(ev, 'CardUnlocked')[0]?.speciesId).toBe(body.speciesId);
    const pop = must(ofType(ev, 'BodyPopped')[0]);
    expect(pop.isNewCard).toBe(true);
    expect(ofType(ev, 'DustChanged')[0]?.delta).toBe(pop.dust + config.dust.newCardBonus);
    expect(core.status().charge).toBe(config.dust.baseByKind[species.kind]);
    expect(core.status().discoveryPending).toBe(false);
    expect(core.snapshot().discoveryPending).toBeUndefined();
    // дальше — обычные тела
    const later = tickUntil(core, (e) => has(e, 'BodySpawned'));
    expect(discoveryBody(later)).toBeUndefined();
  });

  it('discoveryFlying: true, пока летит тело награды; после лопания и до выдачи — false (спокойные фразы ждут полёта)', () => {
    const core = makeCore(charged());
    expect(core.status().discoveryFlying).toBe(false);
    const body = must(discoveryBody(core.grantRewarded({ kind: 'discovery' })));
    expect(core.status().discoveryFlying).toBe(true);
    core.tick(1500);
    popBody(core, body.id);
    expect(core.status().discoveryFlying).toBe(false);
  });

  it('тело улетело, не лопнув: следующий спавн снова «новый вид», пока не лопнут', () => {
    const core = makeCore(charged());
    const first = must(discoveryBody(core.grantRewarded({ kind: 'discovery' })));
    let seen = 1;
    let lastId = first.id;
    for (let round = 0; round < 3; round++) {
      // пока тело награды летит, второго такого нет
      const gone = tickUntil(core, (e) => ofType(e, 'BodyExpired').some((x) => x.id === lastId));
      expect(discoveryBody(gone)).toBeUndefined();
      expect(core.status().discoveryPending).toBe(true);
      const next = tickUntil(core, (e) => has(e, 'BodySpawned'));
      const body = must(discoveryBody(next), 'следующее тело награды');
      expect(core.isDiscovered(body.speciesId)).toBe(false);
      lastId = body.id;
      seen += 1;
    }
    expect(seen).toBe(4);
    expect(flying(core)).toHaveLength(1);
  });

  it('на экране maxBodies тел: награда ждёт ближайшего спавна, лимит тел не превышен', () => {
    const core = makeCore(charged({ species: { 'planet-rock': 1 }, sectors: [1, 2, 3, 4, 5], sector: 5 }), 6);
    for (let t = 0; t < 60_000 && core.frames().length < config.flight.maxBodies; t += 50) core.tick(50);
    expect(core.frames().length).toBe(config.flight.maxBodies);
    const ev = core.grantRewarded({ kind: 'discovery' });
    expect(discoveryBody(ev)).toBeUndefined();
    expect(core.status().discoveryPending).toBe(true);
    const later = tickUntil(core, (e) => has(e, 'BodySpawned'));
    expect(discoveryBody(later)).toBeDefined();
    expect(core.frames().length).toBeLessThanOrEqual(config.flight.maxBodies);
  });

  it('гиперпрыжок снимает тело награды, после прилёта оно приходит снова', () => {
    const core = makeCore(charged({ sectors: [1, 2], sector: 1, jumpProgress: config.jump.progressTarget }));
    core.grantRewarded({ kind: 'discovery' });
    expect(has(core.startJump(), 'JumpStarted')).toBe(true);
    expect(flying(core)).toHaveLength(0);
    tickUntil(core, (e) => has(e, 'JumpCompleted'));
    expect(core.status().discoveryPending).toBe(true);
    expect(discoveryBody(tickUntil(core, (e) => has(e, 'BodySpawned')))).toBeDefined();
  });
});

describe('«Новый вид»: сейв', () => {
  it('discoveryPending переживает сохранение и загрузку: тело приходит на первом спавне новой сессии', () => {
    const core = makeCore(charged());
    core.grantRewarded({ kind: 'discovery' });
    const json = core.serialize();
    expect(JSON.parse(json)).toMatchObject({ v: 1, discoveryPending: true, charge: 0 });

    const restored = makeCore(json, 9);
    expect(restored.status().discoveryPending).toBe(true);
    const body = must(discoveryBody(tickUntil(restored, (e) => has(e, 'BodySpawned'))), 'тело награды после загрузки');
    expect(restored.isDiscovered(body.speciesId)).toBe(false);
    restored.tick(1500);
    popBody(restored, body.id);
    expect(restored.status().discoveryPending).toBe(false);
    expect(makeCore(restored.serialize()).status().discoveryPending).toBe(false);
  });

  it('поле необязательное: старый сейв без него — false, мусор — false, v остаётся 1', () => {
    expect(makeCore(charged()).status().discoveryPending).toBe(false);
    expect(makeCore(charged({ discoveryPending: 'да' })).status().discoveryPending).toBe(false);
    const snap = makeCore(charged()).snapshot();
    expect(snap.v).toBe(1);
    expect('discoveryPending' in snap).toBe(false);
    expect(config.save.schemaVersion).toBe(1);
  });
});

describe('«Новый вид»: кнопка скрыта без неоткрытых', () => {
  it('в пуле нет неоткрытых: discoveryAvailable ложно, заряд остаётся полным, команда отклоняется', () => {
    const core = makeCore(charged({ species: speciesUpTo(1) }));
    expect(core.status()).toMatchObject({ discoveryAvailable: false, chargeFull: true });
    expect(ofType(core.activateDiscovery(), 'CommandRejected')[0]?.reason).toBe('noUndiscovered');
    expect(core.status().charge).toBe(threshold);
  });

  it('покупка следующего сектора возвращает кнопку', () => {
    const core = makeCore(charged({ species: speciesUpTo(1), dust: 5000 }));
    expect(core.status().discoveryAvailable).toBe(false);
    core.buySector(2);
    expect(core.status()).toMatchObject({ discoveryAvailable: true, chargeFull: true });
    const body = must(discoveryBody(core.grantRewarded({ kind: 'discovery' })));
    expect(speciesById(body.speciesId).sector).toBe(2);
  });

  it('собран весь атлас: кнопки нет', () => {
    const core = makeCore(charged({ species: speciesUpTo(5), sectors: [1, 2, 3, 4, 5] }));
    expect(core.status().discoveryAvailable).toBe(false);
  });

  it('последний неоткрытый вид лопнут обычным телом, пока награда ждала: флаг остаётся до нового сектора', () => {
    const left = must(catalog.pool(1).find((s) => s.id === 'comet-fire'));
    const species = Object.fromEntries(catalog.pool(1).filter((s) => s.id !== left.id).map((s) => [s.id, 1]));
    const core = makeCore(charged({ species }));
    const body = must(discoveryBody(core.grantRewarded({ kind: 'discovery' })));
    expect(body.speciesId).toBe(left.id);
    core.tick(1500);
    popBody(core, body.id);
    expect(core.status()).toMatchObject({ discoveryPending: false, discoveryAvailable: false });
  });
});

describe('волны сверхновой больше нет', () => {
  it('в config и событиях нет следов сверхновой', () => {
    expect('supernova' in data.config).toBe(false);
    const core = makeCore(charged());
    const ev = [...core.grantRewarded({ kind: 'discovery' }), ...core.tick(500)];
    expect(ev.some((e) => e.type.includes('Supernova'))).toBe(false);
    expect(ofType(ev, 'BodyPopped')).toHaveLength(0);
  });
});
