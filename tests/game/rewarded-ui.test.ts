// Хвосты гейта Ф6: тост по исходу rewarded и формат таймера «×2».
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage, t } from '../../src/i18n';
import { formatTimer, rewardedToastKey } from '../../src/game/model/rewarded-model';
import { outcomeOf } from '../../src/game/rewarded-flow';

afterEach(() => setLanguage('en'));

describe('тост по исходу rewarded', () => {
  it('error и unavailable → «Реклама не загрузилась», watched и отказ — без тоста', () => {
    expect(rewardedToastKey(outcomeOf('error'))).toBe('ui.toast.adFailed');
    expect(rewardedToastKey(outcomeOf('unavailable'))).toBe('ui.toast.adFailed');
    expect(rewardedToastKey(outcomeOf('watched'))).toBeNull();
    expect(rewardedToastKey(outcomeOf('closed'))).toBeNull();
  });

  it('текст тоста на обоих языках', () => {
    setLanguage('ru');
    expect(t('ui.toast.adFailed')).toBe('Реклама не загрузилась');
    setLanguage('en');
    expect(t('ui.toast.adFailed')).toBe("Ad didn't load");
  });
});

describe('таймер «×2»', () => {
  it('ключ ui.hud.doubleActive с временем m:ss', () => {
    expect(t('ui.hud.doubleActive', { time: formatTimer(161_000) })).toBe('×2 2:41');
    expect(t('ui.hud.doubleActive', { time: formatTimer(180_000) })).toBe('×2 3:00');
    expect(t('ui.hud.doubleActive', { time: formatTimer(0) })).toBe('×2 0:00');
  });

  it('секунды округляются вверх', () => {
    expect(formatTimer(59_001)).toBe('1:00');
    expect(formatTimer(1)).toBe('0:01');
  });
});
