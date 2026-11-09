import { describe, expect, it } from 'vitest';
import { readDevParams } from '../src/dev/params';

describe('dev-параметры адреса', () => {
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
});
