// Сборка (Ф8): из music.json в бандл идут только поля игры — адресов источников в dist быть не должно.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MUSIC_TRACK_FIELDS, musicFieldsPlugin, pickMusicFields } from '../../tools/vite/music-fields';

const raw = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../music.json'), 'utf8')) as { tracks: Record<string, unknown>[] };

describe('pickMusicFields', () => {
  it('оставляет только поля игры, порядок треков сохраняется', () => {
    const picked = pickMusicFields(raw);
    expect(picked.tracks.map((tr) => tr.id)).toEqual(raw.tracks.map((tr) => tr.id));
    for (const tr of picked.tracks) expect(Object.keys(tr).every((k) => (MUSIC_TRACK_FIELDS as readonly string[]).includes(k))).toBe(true);
    expect(Object.keys(picked)).toEqual(['tracks']);
  });

  it('в исходнике адреса есть, в результате — нет', () => {
    expect(JSON.stringify(raw)).toMatch(/https?:\/\//);
    expect(JSON.stringify(pickMusicFields(raw))).not.toMatch(/https?:\/\//);
  });

  it('previewStartSec сохраняется там, где задан', () => {
    const withStart = raw.tracks.filter((tr) => tr.previewStartSec !== undefined).map((tr) => [tr.id, tr.previewStartSec]);
    expect(withStart.length).toBeGreaterThan(0);
    const picked = pickMusicFields(raw).tracks.filter((tr) => tr.previewStartSec !== undefined).map((tr) => [tr.id, tr.previewStartSec]);
    expect(picked).toEqual(withStart);
  });

  it('плагин трогает только music.json', () => {
    const plugin = musicFieldsPlugin();
    const transform = plugin.transform as (code: string, id: string) => { code: string } | null;
    expect(transform('{"tracks":[]}', '/repo/config.json')).toBeNull();
    const out = transform(JSON.stringify(raw), '/repo/music.json');
    expect(out && JSON.parse(out.code)).toEqual(pickMusicFields(raw));
  });
});
