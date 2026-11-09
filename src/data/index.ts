// Типизированный доступ к данным. JSON импортируется как есть (resolveJsonModule), без логики.
// Объединения (Kind, Tier, …) TypeScript из JSON не выводит, поэтому приведение через `as`;
// значения проверяет tests/data.test.ts.
import configJson from '../../config.json';
import themesJson from '../../themes.json';
import musicJson from '../../music.json';
import speciesJson from '../../assets/species.json';
import type { Config, MusicFile, Species, Theme, ThemesFile } from './types';

export const config = configJson as Config;
export const themesFile = themesJson as ThemesFile;
export const musicFile = musicJson as MusicFile;
export const species = speciesJson as readonly Species[];

/** Тема по умолчанию — первая в themes.json («Тихая ночь»). */
export function defaultTheme(): Theme {
  const theme = themesFile.themes[0];
  if (!theme) throw new Error('themes.json: список тем пуст');
  return theme;
}

/** Все данные игры одним объектом — вход GameCore (src/core/game-data.ts). */
export const gameData = {
  config,
  species,
  themes: themesFile.themes,
  tracks: musicFile.tracks,
} as const;
