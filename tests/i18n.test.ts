import { afterEach, describe, expect, it } from 'vitest';
import en from '../locales/en.json';
import ru from '../locales/ru.json';
import { config, species, themesFile } from '../src/data';
import type { Kind } from '../src/data/types';
import { FALLBACK_LANG, getLanguage, setLanguage, t, toLang } from '../src/i18n';

const enTable: Record<string, string> = en;
const ruTable: Record<string, string> = ru;
const KINDS: readonly Kind[] = ['comet', 'star', 'planet', 'asteroid', 'meteor', 'junk', 'anomaly', 'ship'];

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort();
}

describe('locales: паритет en и ru', () => {
  it('наборы ключей совпадают', () => {
    expect(Object.keys(ruTable).sort()).toEqual(Object.keys(enTable).sort());
  });

  it('плейсхолдеры {…} совпадают по каждому ключу', () => {
    for (const key of Object.keys(enTable)) {
      expect(placeholders(ruTable[key] ?? ''), key).toEqual(placeholders(enTable[key] ?? ''));
    }
  });

  it('нет пустых строк', () => {
    for (const [key, value] of [...Object.entries(enTable), ...Object.entries(ruTable)]) {
      expect(value.trim(), key).not.toBe('');
    }
  });
});

describe('locales: покрытие данных', () => {
  const keys = new Set(Object.keys(enTable));

  it('у каждого вида из species.json есть species.<id>', () => {
    for (const s of species) expect(keys.has(`species.${s.id}`), s.id).toBe(true);
  });

  it('у каждого сектора из config.json есть sector.<id> (1..5)', () => {
    expect(config.sectors.map((s) => s.id)).toEqual([1, 2, 3, 4, 5]);
    for (const s of config.sectors) expect(keys.has(`sector.${s.id}`), String(s.id)).toBe(true);
  });

  it('у каждой темы из themes.json есть theme.<id>', () => {
    for (const th of themesFile.themes) expect(keys.has(`theme.${th.id}`), th.id).toBe(true);
  });

  it('у каждого типа тела есть kind.<тип>', () => {
    const used = new Set(species.map((s) => s.kind));
    for (const kind of KINDS) expect(keys.has(`kind.${kind}`), kind).toBe(true);
    for (const kind of used) expect(KINDS, kind).toContain(kind);
  });

  it('подписи rewarded говорят про рекламу: «Реклама» (ru) и «Ad» (en)', () => {
    const rewarded = Object.keys(enTable).filter((k) => k.startsWith('ui.rewarded.'));
    expect(rewarded.length).toBeGreaterThan(0);
    for (const key of rewarded) {
      expect(ruTable[key], key).toMatch(/^Реклама/);
      expect(enTable[key], key).toMatch(/^Ad\b/);
    }
  });
});

describe('i18n', () => {
  afterEach(() => setLanguage(FALLBACK_LANG));

  it('по умолчанию английский', () => {
    expect(getLanguage()).toBe('en');
    expect(t('ui.boot.loading')).toBe(enTable['ui.boot.loading']);
  });

  it('setLanguage принимает коды платформы и падает на en для неизвестных', () => {
    expect(setLanguage('ru')).toBe('ru');
    expect(setLanguage('ru-RU')).toBe('ru');
    expect(setLanguage('EN')).toBe('en');
    expect(setLanguage('de')).toBe('en');
    expect(setLanguage('')).toBe('en');
    expect(setLanguage(null)).toBe('en');
  });

  it('t подставляет параметры и оставляет неизвестные плейсхолдеры', () => {
    setLanguage('ru');
    expect(t('ui.jump.title', { n: 3 })).toBe(ruTable['ui.jump.title']?.replace('{n}', '3'));
    expect(t('ui.hud.atlasCount', { n: 4 })).toBe('4/{m}');
  });

  it('неизвестный ключ возвращается как есть', () => {
    expect(t('no.such.key')).toBe('no.such.key');
  });

  it('toLang', () => {
    expect(toLang('ru_RU')).toBe('ru');
    expect(toLang('fr')).toBeNull();
    expect(toLang(undefined)).toBeNull();
  });
});
