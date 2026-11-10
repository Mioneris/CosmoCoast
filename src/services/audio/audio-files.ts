// Адреса аудиофайлов в сборке: Vite кладёт assets/audio/** в dist/assets файлами (имя-хэш.расширение,
// только [A-Za-z0-9._-]) и отдаёт адреса. Эффекты — OGG и MP3, музыка — MP3 (стрим, в старт не входит).
import { indexAudioUrls } from './sfx-format';

const sfx = import.meta.glob('../../../assets/audio/sfx/*.{ogg,mp3}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const music = import.meta.glob('../../../assets/audio/music/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** slot → { ogg, mp3 }. */
export const SFX_URLS = indexAudioUrls(sfx);
/** id трека → { mp3 }. */
export const MUSIC_URLS = indexAudioUrls(music);
