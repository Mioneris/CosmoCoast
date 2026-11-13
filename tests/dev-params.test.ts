import { describe, expect, it } from 'vitest';
import { benchConfig, devSaveForSector } from '../src/dev/dev-save';
import { readDevParams } from '../src/dev/params';
import { config } from '../src/data';
import { GameCore } from '../src/core/game-core';
import { createSeededRng } from '../src/core/random';
import { gameData } from '../src/data';

describe('dev-параметры адреса', () => {
  it('?bridge=0 выключает Bridge, ?seed=N — детерминированная случайность', () => {
    expect(readDevParams('').bridge).toBe(true);
    expect(readDevParams('?bridge=1').bridge).toBe(true);
    expect(readDevParams('?bridge=0').bridge).toBe(false);
    expect(readDevParams('?seed=7').seed).toBe(7);
    expect(readDevParams('?seed=0').seed).toBe(0);
    expect(readDevParams('?seed=1.5').seed).toBeNull();
    expect(readDevParams('?seed=-1').seed).toBeNull();
    expect(readDevParams('').seed).toBeNull();
  });

  it('?lab=1 подразумевает ?bridge=0, если не задан ?bridge=1; ?latency — категория буфера', () => {
    expect(readDevParams('?lab=1')).toMatchObject({ lab: true, bridge: false });
    expect(readDevParams('?lab=1&bridge=1')).toMatchObject({ lab: true, bridge: true });
    expect(readDevParams('?lab=0')).toMatchObject({ lab: false, bridge: true });
    expect(readDevParams('').lab).toBe(false);
    expect(readDevParams('?latency=playback').latency).toBe('playback');
    expect(readDevParams('?latency=balanced').latency).toBe('balanced');
    expect(readDevParams('?latency=interactive').latency).toBe('interactive');
    expect(readDevParams('?latency=0.1').latency).toBeNull();
    expect(readDevParams('').latency).toBeNull();
  });

  it('?ads=ok включает заглушку rewarded, ?dust — стартовая пыль', () => {
    expect(readDevParams('?ads=ok').adsOk).toBe(true);
    expect(readDevParams('?ads=1').adsOk).toBe(false);
    expect(readDevParams('').adsOk).toBe(false);
    expect(readDevParams('?dust=500').dust).toBe(500);
    expect(readDevParams('?dust=-1').dust).toBeNull();
    expect(readDevParams('?dust=1.5').dust).toBeNull();
    expect(readDevParams('').dust).toBeNull();
  });

  it('?bar и ?charge — стартовая полоска и заряд (целые ≥ 0), сейв подхватывает их', () => {
    expect(readDevParams('?bar=59')).toMatchObject({ bar: 59, charge: null });
    expect(readDevParams('?charge=100').charge).toBe(100);
    expect(readDevParams('?bar=-1').bar).toBeNull();
    expect(readDevParams('?bar=1.5').bar).toBeNull();
    const save = JSON.parse(devSaveForSector(1, config, 0, 59, 100)) as { jumpProgress: number; charge: number };
    expect(save).toMatchObject({ jumpProgress: 59, charge: 100 });
    const core = new GameCore({ data: gameData, rng: createSeededRng(1), save: JSON.stringify(save) });
    expect(core.status()).toMatchObject({ jumpProgress: 59, charge: 100, chargeFull: true });
  });

  it('?mute=1 — старт без звука платформы, ?calm=fast — частые фразы', () => {
    expect(readDevParams('?mute=1')).toMatchObject({ mute: true, calmFast: false });
    expect(readDevParams('?calm=fast&mute=0')).toMatchObject({ mute: false, calmFast: true });
    expect(readDevParams('')).toMatchObject({ mute: false, calmFast: false });
  });

  it('?lang подменяет язык только на поддерживаемый', () => {
    expect(readDevParams('?lang=ru').lang).toBe('ru');
    expect(readDevParams('?dev=1&lang=en').lang).toBe('en');
    expect(readDevParams('?lang=xx').lang).toBeNull();
    expect(readDevParams('').lang).toBeNull();
  });

  it('?hold держит загрузочный экран', () => {
    expect(readDevParams('?hold=1').holdBoot).toBe(true);
    expect(readDevParams('?hold').holdBoot).toBe(true);
    expect(readDevParams('?hold=0').holdBoot).toBe(false);
    expect(readDevParams('?lang=ru').holdBoot).toBe(false);
  });

  it('?fps и ?bench (bench включает счётчик)', () => {
    expect(readDevParams('?fps=1').fps).toBe(true);
    expect(readDevParams('?fps=0').fps).toBe(false);
    expect(readDevParams('').fps).toBe(false);
    expect(readDevParams('?bench=1')).toMatchObject({ bench: true, fps: true });
  });

  it('?maxdpr только в [1, 4]', () => {
    expect(readDevParams('?maxdpr=3').maxDpr).toBe(3);
    expect(readDevParams('?maxdpr=1.5').maxDpr).toBe(1.5);
    expect(readDevParams('?maxdpr=0').maxDpr).toBeNull();
    expect(readDevParams('?maxdpr=9').maxDpr).toBeNull();
    expect(readDevParams('?maxdpr=abc').maxDpr).toBeNull();
    expect(readDevParams('').maxDpr).toBeNull();
  });

  it('?sector — целое в 1..число секторов', () => {
    expect(readDevParams('?sector=4').sector).toBe(4);
    expect(readDevParams('?sector=6').sector).toBeNull();
    expect(readDevParams('?sector=2.5').sector).toBeNull();
    expect(readDevParams('?sector=3', 2).sector).toBeNull();
  });
});

describe('dev-сейв и bench', () => {
  it('?sector=N: ядро стартует с секторами 1..N, текущий N, без первого закреплённого тела', () => {
    const core = new GameCore({ data: gameData, rng: createSeededRng(1), save: devSaveForSector(4, config) });
    expect(core.status()).toMatchObject({ sector: 4, maxSector: 4, cards: 1 });
    expect(core.tick(16).some((e) => e.type === 'BodySpawned')).toBe(false);
  });

  it('bench держит на экране flight.maxBodies тел', () => {
    const data = { ...gameData, config: benchConfig(config) };
    const core = new GameCore({ data, rng: createSeededRng(2), save: devSaveForSector(5, config) });
    for (let i = 0; i < 200; i++) core.tick(16);
    expect(core.frames()).toHaveLength(config.flight.maxBodies);
  });
});
