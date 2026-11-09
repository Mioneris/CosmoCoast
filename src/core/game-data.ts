// Данные, на которых работает ядро. Передаются в GameCore явно: тесты и sim подставляют
// изменённые копии (например, sectorTempo из единиц), не трогая JSON.
import type { Config, MusicTrack, Species, Theme } from '../data/types';

export interface GameData {
  readonly config: Config;
  readonly species: readonly Species[];
  readonly themes: readonly Theme[];
  readonly tracks: readonly MusicTrack[];
}
