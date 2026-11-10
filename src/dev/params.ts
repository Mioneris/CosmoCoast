// Параметры адреса только для dev-сборки (import.meta.env.DEV). В продакшн-сборку не попадают:
// main.ts вызывает их под условием, которое Vite вырезает.
//   ?lang=ru|en  — подменить язык платформы (проверка кириллицы);
//   ?hold=1      — оставить загрузочный экран на месте;
//   ?fps=1       — счётчик fps, число тел и частиц в углу;
//   ?maxdpr=N    — подменить потолок DPR (config.render.maxDevicePixelRatio) для замера, N в [1, 4];
//   ?sector=N    — стартовый сейв с открытыми секторами 1..N (гипотеза 8: темп секторов);
//   ?ads=ok      — заглушка рекламы: rewarded доступен и «просмотрен» (без параметра кнопки rewarded скрыты);
//   ?dust=N      — стартовая пыль N (сейв с одной карточкой, подсказки обучения погашены);
//   ?bar=N       — стартовая полоска «до прыжка» N тел (60 = полная; 59 — прыжок после первого лопания);
//   ?charge=N    — стартовый заряд сверхновой (100 = полный);
//   ?bench=1     — замер fps: 7 тел всегда и полный пул частиц (tests/perf/fps.mjs);
//   ?mute=1      — платформа «выключила звук» на старте (причина тишины «платформа», VolumeController);
//   ?calm=fast   — спокойные фразы чаще: пауза в тапах 1 с, шёпот 15 с, промежуток 5 с.
import type { Lang } from '../data/types';
import { toLang } from '../i18n';

export interface DevParams {
  readonly lang: Lang | null;
  readonly holdBoot: boolean;
  readonly fps: boolean;
  readonly maxDpr: number | null;
  readonly sector: number | null;
  readonly bench: boolean;
  readonly adsOk: boolean;
  readonly dust: number | null;
  readonly bar: number | null;
  readonly charge: number | null;
  readonly mute: boolean;
  readonly calmFast: boolean;
}

const DUST_MAX = 1_000_000;
const BAR_MAX = 1000;
const MAX_DPR_RANGE = { min: 1, max: 4 } as const;

function flag(params: URLSearchParams, name: string): boolean {
  return params.has(name) && params.get(name) !== '0';
}

function numberIn(raw: string | null, min: number, max: number): number | null {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function readDevParams(search: string, sectorCount = 5): DevParams {
  const params = new URLSearchParams(search);
  const sector = numberIn(params.get('sector'), 1, sectorCount);
  const dust = numberIn(params.get('dust'), 0, DUST_MAX);
  const bar = numberIn(params.get('bar'), 0, BAR_MAX);
  const charge = numberIn(params.get('charge'), 0, BAR_MAX);
  return {
    lang: toLang(params.get('lang')),
    holdBoot: flag(params, 'hold'),
    fps: flag(params, 'fps') || flag(params, 'bench'),
    maxDpr: numberIn(params.get('maxdpr'), MAX_DPR_RANGE.min, MAX_DPR_RANGE.max),
    sector: sector !== null && Number.isInteger(sector) ? sector : null,
    bench: flag(params, 'bench'),
    adsOk: params.get('ads') === 'ok',
    dust: dust !== null && Number.isInteger(dust) ? dust : null,
    bar: bar !== null && Number.isInteger(bar) ? bar : null,
    charge: charge !== null && Number.isInteger(charge) ? charge : null,
    mute: flag(params, 'mute'),
    calmFast: params.get('calm') === 'fast',
  };
}

/** ?calm=fast: времена спокойных фраз для проверки глазами (остальные числа — из config.calm). */
export const CALM_FAST = { idleSec: 1, whisperEverySec: 15, minGapSec: 5 } as const;
