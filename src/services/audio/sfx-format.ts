// Формат эффектов (spec «Звук»): OGG, MP3 — запасной (Safari). Выбор по ответу браузера canPlayType.
export type SfxFormat = 'ogg' | 'mp3';

const OGG_MIME = 'audio/ogg; codecs="vorbis"';

/** canPlay — HTMLMediaElement.canPlayType: '' (нет), 'maybe' или 'probably'. */
export function pickSfxFormat(canPlay: (mime: string) => string): SfxFormat {
  return canPlay(OGG_MIME) === '' ? 'mp3' : 'ogg';
}

/** Громкость слота: 10^(дБ/20) × общий уровень эффектов (audio.slotGainDb, audio.sfxGain). */
export function slotVolume(slot: string, slotGainDb: Readonly<Record<string, number>>, sfxGain: number): number {
  return 10 ** ((slotGainDb[slot] ?? 0) / 20) * sfxGain;
}

/** Имя файла без каталога, расширения и хэша сборки → { имя: { расширение: адрес } }. */
export function indexAudioUrls(urlsByPath: Readonly<Record<string, string>>): Map<string, Record<string, string>> {
  const index = new Map<string, Record<string, string>>();
  for (const [path, url] of Object.entries(urlsByPath)) {
    const match = /([^/]+)\.([a-z0-9]+)$/i.exec(path);
    if (!match?.[1] || !match[2]) continue;
    const entry = index.get(match[1]) ?? {};
    entry[match[2].toLowerCase()] = url;
    index.set(match[1], entry);
  }
  return index;
}
