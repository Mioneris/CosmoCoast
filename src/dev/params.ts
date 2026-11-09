// Параметры адреса только для dev-сборки (import.meta.env.DEV). В продакшн-сборку не попадают:
// main.ts вызывает их под условием, которое Vite вырезает.
//   ?lang=ru|en — подменить язык платформы (проверка кириллицы);
//   ?hold=1     — оставить загрузочный экран на месте (в Ф2 грузить нечего, он мелькает).
import type { Lang } from '../data/types';
import { toLang } from '../i18n';

export interface DevParams {
  readonly lang: Lang | null;
  readonly holdBoot: boolean;
}

export function readDevParams(search: string): DevParams {
  const params = new URLSearchParams(search);
  return {
    lang: toLang(params.get('lang')),
    holdBoot: params.has('hold') && params.get('hold') !== '0',
  };
}
