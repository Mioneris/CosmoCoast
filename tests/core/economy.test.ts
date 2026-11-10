import { describe, expect, it } from 'vitest';
import { addCharge, bodyCharge, bodyDust } from '../../src/core/economy/dust';
import { DoubleDust } from '../../src/core/economy/double-dust';
import { config, speciesById } from './helpers';

const { dust } = config;

describe('пыль', () => {
  it('база типа × тир; размер не влияет; Око = 4 × 5, Шаттл = 3 × 20', () => {
    expect(bodyDust(speciesById('planet-rock'), dust, 1)).toBe(dust.baseByKind.planet);
    const eye = speciesById('anom-eye');
    expect(bodyDust(eye, dust, 1)).toBe(dust.baseByKind.anomaly * dust.tierMultiplier.rare);
    const shuttle = speciesById('ship-shuttle');
    expect(bodyDust(shuttle, dust, 1)).toBe(dust.baseByKind.ship * dust.tierMultiplier.legend);
  });

  it('×2 удваивает пыль тела', () => {
    expect(bodyDust(speciesById('anom-eye'), dust, config.doubleDust.multiplier)).toBe(
      2 * bodyDust(speciesById('anom-eye'), dust, 1),
    );
  });
});

describe('заряд сверхновой', () => {
  it('растёт на базу типа без множителя тира и ×2', () => {
    const eye = speciesById('anom-eye');
    const shuttle = speciesById('ship-shuttle');
    expect(bodyCharge(eye, dust)).toBe(dust.baseByKind.anomaly);
    expect(bodyCharge(shuttle, dust)).toBe(dust.baseByKind.ship);
  });

  it('копится до порога и сообщает о заполнении один раз', () => {
    const t = config.discovery.chargeThreshold;
    expect(addCharge(t - 2, 3, t)).toEqual({ charge: t, becameFull: true });
    expect(addCharge(t, 3, t)).toEqual({ charge: t, becameFull: false });
  });
});

describe('×2 пыли по игровому времени', () => {
  it('длится doubleDust.durationSec тиков и стоит без тиков', () => {
    const dd = new DoubleDust(config.doubleDust);
    dd.activate();
    expect(dd.multiplier).toBe(config.doubleDust.multiplier);
    const full = config.doubleDust.durationSec * 1000;
    expect(dd.remaining).toBe(full);
    expect(dd.tick(full - 1)).toBe(false);
    expect(dd.active).toBe(true);
    expect(dd.tick(1)).toBe(true);
    expect(dd.multiplier).toBe(1);
  });
});
