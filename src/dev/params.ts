// Параметры адреса только для dev-сборки (import.meta.env.DEV). В продакшн-сборку не попадают:
// main.ts вызывает их под условием, которое Vite вырезает.
//   ?lang=ru|en  — подменить язык платформы (проверка кириллицы);
//   ?hold=1      — оставить загрузочный экран на месте;
//   ?fps=1       — счётчик fps, число тел и частиц в углу;
//   ?maxdpr=N    — подменить потолок DPR (config.render.maxDevicePixelRatio) для замера, N в [1, 4];
//   ?sector=N    — стартовый сейв с открытыми секторами 1..N (гипотеза 8: темп секторов);
//   ?ads=ok      — заглушка рекламы вместо Bridge: rewarded доступен и «просмотрен» (без параметра рекламу
//                  ведёт Bridge: в его локальном режиме rewarded не поддержан, кнопки скрыты);
//   ?bridge=0    — старт без Playgama Bridge: безопасные значения (EN, звук включён, рекламы нет, сейв в памяти);
//   ?seed=N      — детерминированная случайность (seeded Rng вместо Math.random), для e2e;
//   ?dust=N      — стартовая пыль N (сейв с одной карточкой, подсказки обучения погашены);
//   ?bar=N       — стартовая полоска «до прыжка» N тел (60 = полная; 59 — прыжок после первого лопания);
//   ?charge=N    — стартовый заряд «Нового вида» (100 = полный);
//   ?bench=1     — замер fps: 7 тел всегда и полный пул частиц (tests/perf/fps.mjs);
//   ?mute=1      — платформа «выключила звук» на старте (причина тишины «платформа», VolumeController);
//                  платформа при этом — заглушка, сейв и реклама остаются на Bridge;
//   ?calm=fast   — спокойные фразы чаще: пауза в тапах 1 с, шёпот 15 с, промежуток 5 с;
//   ?latency=interactive|balanced|playback — размер буфера Web Audio вместо config.audio.latencyHint (Ф23);
//   ?orient=portrait|landscape — зафиксировать раскладку (Ф26) вместо выбора по форме окна;
//   ?lab=1       — аудио-лаборатория (Ф23): игра на связи с панелью /audio-lab/; подразумевает ?bridge=0,
//                  если не задан ?bridge=1; скрытая вкладка не глушит звук.
import type { Lang, LatencyHint } from '../data/types';
import { toLang } from '../i18n';
import type { Orientation } from '../game/model/orientation';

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
  /** false — ?bridge=0: Bridge не инициализируется. */
  readonly bridge: boolean;
  readonly seed: number | null;
  readonly latency: LatencyHint | null;
  /** ?lab=1: аудио-лаборатория. */
  readonly lab: boolean;
  /** ?orient=: раскладка зафиксирована (Ф26). */
  readonly orient: Orientation | null;
}

const LATENCY_HINTS: readonly LatencyHint[] = ['interactive', 'balanced', 'playback'];

function latencyHint(raw: string | null): LatencyHint | null {
  return LATENCY_HINTS.find((hint) => hint === raw) ?? null;
}

function orientParam(raw: string | null): Orientation | null {
  return raw === 'portrait' || raw === 'landscape' ? raw : null;
}

const DUST_MAX = 1_000_000;
const BAR_MAX = 1000;
const SEED_MAX = 0xffffffff;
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
  const seed = numberIn(params.get('seed'), 0, SEED_MAX);
  const lab = flag(params, 'lab');
  const bridgeParam = params.get('bridge');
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
    // лаборатория идёт без Bridge (нет паузы по фокусу и рекламы), если Bridge не попросили явно
    bridge: lab ? bridgeParam === '1' : bridgeParam !== '0',
    seed: seed !== null && Number.isInteger(seed) ? seed : null,
    latency: latencyHint(params.get('latency')),
    lab,
    orient: orientParam(params.get('orient')),
  };
}

/** ?calm=fast: времена спокойных фраз для проверки глазами (остальные числа — из config.calm). */
export const CALM_FAST = { idleSec: 1, whisperEverySec: 15, minGapSec: 5 } as const;
