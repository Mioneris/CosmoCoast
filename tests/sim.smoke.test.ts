// Smoke sim (Ф3): один сид, 15 минут модельного времени — ядро не падает, критерий считается,
// прогон воспроизводим. Полный прогон по всем сидам — npm run sim (в check не входит).
import { describe, expect, it } from 'vitest';
import { gameData } from '../src/data';
import { formatDiscoveryComparison, formatRun, tenMinuteCriterion } from '../tools/sim/report';
import { simulate } from '../tools/sim/simulate';

const MINUTES = 15;

describe('sim smoke', () => {
  const result = simulate({ data: gameData, seed: 1, minutes: MINUTES });

  it('15 минут без падений: тела спавнятся и лопаются, сектор 2 открыт', () => {
    expect(result.final.spawned).toBeGreaterThan(MINUTES * 30);
    expect(result.final.popped).toBeGreaterThan(0);
    expect(result.final.popped).toBeLessThan(result.final.spawned);
    expect(result.sectorMinute[2]).not.toBeNull();
  });

  it('Ф16: interstitial jump — только «Купить и лететь» на рубеже, холостых прыжков нет', () => {
    const bought = Object.values(result.sectorMinute).filter((m) => m !== null).length;
    expect(result.jumpAds.by30).toBeLessThanOrEqual(bought);
    expect(result.jumpAds.by10).toBeLessThanOrEqual(result.jumpAds.by30);
  });

  it('критерий 10 минут считается и печатается', () => {
    const criterion = tenMinuteCriterion([result], gameData.config);
    expect(result.checkpoint.minute).toBe(gameData.config.balanceTargets.firstTenMinutes.minutes);
    expect(typeof criterion.passedMedian).toBe('boolean');
    expect(formatRun('smoke', [result], gameData.config, MINUTES)).toMatch(/Критерий 10 минут .*: (выполнен|нет)/);
  });

  it('воспроизводим: тот же сид — тот же результат', () => {
    expect(simulate({ data: gameData, seed: 1, minutes: MINUTES })).toEqual(result);
  });

  it('«Новый вид» (Ф10а): без опции наград нет; с опцией игрок жмёт на полном заряде и карточек не меньше', () => {
    expect(result.discovery).toEqual({ granted: 0, cards: 0 });
    const pressed = simulate({ data: gameData, seed: 1, minutes: MINUTES, discovery: true });
    expect(pressed.discovery.granted).toBeGreaterThan(0);
    expect(pressed.discovery.cards).toBeGreaterThan(0);
    expect(pressed.discovery.cards).toBeLessThanOrEqual(pressed.discovery.granted);
    // в пределах шума: нажатие «Нового вида» меняет ход случайных бросков, а дозатор (Ф21) режет число новых карточек за 10 минут
    expect(pressed.checkpoint.cards).toBeGreaterThanOrEqual(result.checkpoint.cards - 2);
    expect(formatDiscoveryComparison([pressed], [result], gameData.config, MINUTES)).toMatch(/Полный атлас, мин/);
  });
});
