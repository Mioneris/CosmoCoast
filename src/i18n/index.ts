// Локализация (docs/spec.md, «Язык»): строки только в locales/*.json, в коде — ключи.
// Язык приходит снаружи (порт платформы → platform.language), запасной — 'en'.
// navigator.language не читаем (Playgama 3.4).
import en from '../../locales/en.json';
import ru from '../../locales/ru.json';
import type { Lang, LocaleTable } from '../data/types';

export const FALLBACK_LANG: Lang = 'en';

const tables: Readonly<Record<Lang, LocaleTable>> = { en, ru };

let current: Lang = FALLBACK_LANG;

export type Params = Readonly<Record<string, string | number>>;

/** Приводит код языка платформы ('ru', 'ru-RU', 'EN') к поддерживаемому или null. */
export function toLang(code: string | null | undefined): Lang | null {
  const base = (code ?? '').trim().toLowerCase().slice(0, 2);
  return isLang(base) ? base : null;
}

function isLang(code: string): code is Lang {
  return Object.hasOwn(tables, code);
}

/** Ставит язык; неизвестный код даёт запасной 'en'. Возвращает выбранный язык. */
export function setLanguage(code: string | null | undefined): Lang {
  current = toLang(code) ?? FALLBACK_LANG;
  return current;
}

export function getLanguage(): Lang {
  return current;
}

/** Строка по ключу: текущий язык → 'en' → сам ключ. Плейсхолдеры {name} заменяются из params. */
export function t(key: string, params?: Params): string {
  const template = tables[current][key] ?? tables[FALLBACK_LANG][key] ?? key;
  return params ? format(template, params) : template;
}

function format(template: string, params: Params): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}
