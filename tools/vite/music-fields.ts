// Vite-плагин сборки (Ф8): из music.json в бандл идут только поля, нужные игре.
// source (адреса opengameart/freesound), author, file и lite остаются в репо: внешних адресов в сборке
// быть не должно (tools/check-urls.mjs, Playgama 1.2.4), а файл трека игра находит по id.
import type { Plugin } from 'vite';

/** Поля трека, которые читает игра (src/data/types.ts → MusicTrack). */
export const MUSIC_TRACK_FIELDS = ['id', 'name', 'mood', 'previewStartSec', 'key', 'tuneCents'] as const;

export function pickMusicFields(raw: unknown): { tracks: Record<string, unknown>[] } {
  const tracks = (raw as { tracks?: unknown }).tracks;
  if (!Array.isArray(tracks)) throw new Error('music.json: нет массива tracks');
  return {
    tracks: tracks.map((track: Record<string, unknown>) =>
      Object.fromEntries(MUSIC_TRACK_FIELDS.filter((field) => track[field] !== undefined).map((field) => [field, track[field]])),
    ),
  };
}

const isMusicJson = (id: string): boolean => /(^|[\\/])music\.json(\?.*)?$/.test(id);

export function musicFieldsPlugin(): Plugin {
  return {
    name: 'cosmo-music-fields',
    enforce: 'pre',
    transform(code, id) {
      if (!isMusicJson(id)) return null;
      return { code: JSON.stringify(pickMusicFields(JSON.parse(code))), map: null };
    },
  };
}
