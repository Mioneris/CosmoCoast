// Аудио-лаборатория (Ф23, только dev): протокол между игрой (?lab=1) и панелью /audio-lab/ и чистые функции,
// общие для обеих сторон: настройки и их отличия от игры, сборка спектра в полосы, пики, имя устройства,
// текст событий звука, отчёт для штаба и секция audio для config.json. Без DOM и без Web Audio — покрыто тестами.
import type { Config, LatencyHint } from '../../data/types';
import type { SoundSource } from '../../services/ports';

export { LAB_EVENTS } from './events';

/** Частота телеметрии, Гц. */
export const TELEMETRY_HZ = 15;
/** Полос спектра, от SPECTRUM_MIN_HZ до SPECTRUM_MAX_HZ по логарифму. */
export const SPECTRUM_BANDS = 160;
export const SPECTRUM_MIN_HZ = 20;
export const SPECTRUM_MAX_HZ = 20000;
export const FFT_SIZE = 4096;
/** «Зона дребезга динамиков телефона», Гц (План Ф23). */
export const RATTLE_ZONE_HZ = [60, 250] as const;
/** Сколько событий звука в состоянии и в отметке. */
export const EVENTS_IN_STATE = 30;
export const EVENTS_IN_MARK = 8;
/** Диапазон анализатора, дБ (getByteFrequencyData: 0 → MIN, 255 → MAX). */
export const ANALYSER_MIN_DB = -100;
export const ANALYSER_MAX_DB = -10;
/** Длинный кадр, мс. */
export const LONG_FRAME_MS = 50;

/** Группы источников, которые выключает панель. Музыка — отдельная шина. */
export type SourceGroup = 'tap' | 'motif' | 'sparkArp' | 'hyperjump' | 'ui';
export const SOURCE_GROUPS: readonly SourceGroup[] = ['tap', 'motif', 'sparkArp', 'hyperjump', 'ui'];

export function groupOf(source: SoundSource): SourceGroup {
  if (source === 'spark' || source === 'arp') return 'sparkArp';
  return source;
}

export type CatcherMode = 'off' | 'band' | 'cut';
export type CatcherTarget = 'music' | 'sfx' | 'all';

export interface LabSettings {
  readonly music: boolean;
  readonly sources: Readonly<Record<SourceGroup, boolean>>;
  /** null — трек игры. */
  readonly track: string | null;
  /** Громкость музыки, % (100 % = усиление 1; в игре audio.musicGain × 100). */
  readonly musicVolume: number;
  /** Громкость эффектов, % (в игре audio.sfxGain × 100). */
  readonly sfxVolume: number;
  /** Громкость нот тапа, дБ (в игре audio.melody.gainDb). */
  readonly tapGainDb: number;
  readonly highpass: { readonly on: boolean; readonly hz: number };
  readonly lowShelf: { readonly on: boolean; readonly hz: number; readonly gainDb: number };
  readonly limiter: { readonly on: boolean; readonly thresholdDb: number; readonly kneeDb: number; readonly ratio: number; readonly attackMs: number; readonly releaseMs: number };
  readonly catcher: { readonly mode: CatcherMode; readonly target: CatcherTarget; readonly hz: number; readonly widthOct: number; readonly depthDb: number };
  readonly maxVoices: number;
  readonly fadeMs: number;
  /** Чувствительность детектора щелчков 1..10. */
  readonly clickSensitivity: number;
}

/** Настройки «как в игре сейчас»: всё из config.json, ловец выключен. */
export function gameSettings(audio: Config['audio']): LabSettings {
  return {
    music: true,
    sources: { tap: true, motif: true, sparkArp: true, hyperjump: true, ui: true },
    track: null,
    musicVolume: round(audio.musicGain * 100, 1),
    sfxVolume: round(audio.sfxGain * 100, 1),
    tapGainDb: audio.melody.gainDb,
    highpass: { on: true, hz: audio.musicFilter.highpassHz },
    lowShelf: { on: true, hz: audio.musicFilter.lowShelfHz, gainDb: audio.musicFilter.lowShelfGainDb },
    limiter: { on: true, ...audio.limiter },
    catcher: { mode: 'off', target: 'all', hz: 150, widthOct: 1, depthDb: -24 },
    maxVoices: audio.maxVoices,
    fadeMs: audio.evictFadeMs,
    clickSensitivity: 5,
  };
}

// ——— сообщения ———

export interface TrackInfo {
  readonly id: string;
  readonly name: string;
}

export interface GameHello {
  readonly type: 'hello';
  readonly id: string;
  readonly device: string;
  readonly userAgent: string;
  readonly latency: LatencyHint;
  /** Значения игры (config.json) — для «в игре: …» и «вернуть». */
  readonly game: LabSettings;
  readonly tracks: readonly TrackInfo[];
  readonly gameTrack: string | null;
}

export type ClickDetectorState = 'ok' | 'http' | 'unsupported' | 'starting' | 'error';

export interface LabEvent {
  /** мс от старта игры */
  readonly t: number;
  /** часы устройства «12:03:45» */
  readonly clock: string;
  readonly kind: 'play' | 'evict' | 'skip';
  readonly slot: string;
  readonly source: SoundSource;
  readonly gainDb: number | null;
  /** Для evict: затухание, мс (0 — обрыв). */
  readonly fadeMs?: number;
}

export interface GameState {
  readonly type: 'state';
  readonly id: string;
  /** мс от старта игры */
  readonly t: number;
  readonly spectrum: readonly number[];
  readonly peakDb: number;
  readonly rmsDb: number;
  /** Счётчики с начала связи. */
  readonly overs: number;
  readonly clicks: number;
  readonly lastOverT: number | null;
  readonly lastClickT: number | null;
  readonly clickDetector: ClickDetectorState;
  readonly sampleRate: number;
  readonly baseLatencyMs: number | null;
  readonly outputLatencyMs: number | null;
  readonly contextState: string;
  readonly latency: LatencyHint;
  /** context.playoutStats, если браузер даёт (числа как есть). */
  readonly playout: Readonly<Record<string, number>> | null;
  readonly fps: number;
  readonly longFrames: number;
  readonly bodies: number;
  readonly particles: number;
  readonly voices: number;
  readonly evictions: number;
  readonly track: string | null;
  readonly events: readonly LabEvent[];
  /** Настройки, применённые в игре (null — панель ещё ничего не прислала). */
  readonly applied: LabSettings | null;
}

export type GameMessage = GameHello | GameState;

export type LabCommand =
  | { readonly type: 'apply'; readonly settings: LabSettings }
  /** Перезапуск игры с другим размером буфера (?latency=). */
  | { readonly type: 'reload'; readonly latency: LatencyHint }
  | { readonly type: 'resetCounters' };

export interface PanelEnvelope {
  readonly to: string;
  readonly command: LabCommand;
}

// ——— спектр ———

/** Нижняя граница полосы i (i = count — верхняя граница последней), Гц. */
export function bandEdgeHz(i: number, count = SPECTRUM_BANDS, minHz = SPECTRUM_MIN_HZ, maxHz = SPECTRUM_MAX_HZ): number {
  return minHz * (maxHz / minHz) ** (i / count);
}

/** Центр полосы (среднее геометрическое краёв), Гц. */
export function bandCenterHz(i: number, count = SPECTRUM_BANDS): number {
  return Math.sqrt(bandEdgeHz(i, count) * bandEdgeHz(i + 1, count));
}

/** Номер полосы для частоты (вне диапазона — крайняя). */
export function bandOfHz(hz: number, count = SPECTRUM_BANDS): number {
  const x = Math.log(hz / SPECTRUM_MIN_HZ) / Math.log(SPECTRUM_MAX_HZ / SPECTRUM_MIN_HZ);
  return Math.min(count - 1, Math.max(0, Math.floor(x * count)));
}

/**
 * Бины AnalyserNode (getByteFrequencyData, fftSize/2 штук, шаг sampleRate/fftSize) → count логарифмических полос 0..255:
 * в полосе — максимум её бинов; узкая полоса (уже бина, низ спектра) берёт ближайший бин к центру.
 */
export function buildBands(bins: ArrayLike<number>, sampleRate: number, fftSize = FFT_SIZE, count = SPECTRUM_BANDS): number[] {
  const binHz = sampleRate / fftSize;
  const last = bins.length - 1;
  const out: number[] = [];
  for (let b = 0; b < count; b++) {
    const lo = Math.ceil(bandEdgeHz(b, count) / binHz);
    const hi = Math.floor(bandEdgeHz(b + 1, count) / binHz);
    let v = 0;
    if (hi >= lo) {
      for (let k = Math.max(0, lo); k <= Math.min(last, hi); k++) v = Math.max(v, bins[k] ?? 0);
    } else {
      const k = Math.min(last, Math.round(bandCenterHz(b, count) / binHz));
      v = bins[k] ?? 0;
    }
    out.push(v);
  }
  return out;
}

export interface SpectrumPeak {
  readonly hz: number;
  /** 0..255, как в полосах */
  readonly level: number;
}

/** n самых громких местных максимумов спектра (не соседние полосы одного горба). */
export function topPeaks(bands: readonly number[], n = 3): SpectrumPeak[] {
  const peaks: { i: number; level: number }[] = [];
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i] ?? 0;
    if (v <= 0) continue;
    if (v >= (bands[i - 1] ?? 0) && v > (bands[i + 1] ?? 0)) peaks.push({ i, level: v });
  }
  return peaks
    .sort((a, b) => b.level - a.level || a.i - b.i)
    .slice(0, n)
    .map((p) => ({ hz: Math.round(bandCenterHz(p.i, bands.length)), level: p.level }));
}

/** Уровень полосы 0..255 → дБ при диапазоне анализатора [minDb, maxDb]. */
export function bandDb(level: number, minDb = ANALYSER_MIN_DB, maxDb = ANALYSER_MAX_DB): number {
  return minDb + (level / 255) * (maxDb - minDb);
}

/** Линейный уровень → дБFS (тишина — −120). */
export function toDb(linear: number): number {
  return linear > 1e-6 ? 20 * Math.log10(linear) : -120;
}

// ——— ловец частоты ———

/** Q биквада по ширине полосы в октавах (bandpass и peaking). */
export function qForOctaves(octaves: number): number {
  const n = Math.max(0.05, octaves);
  const p = 2 ** n;
  return Math.sqrt(p) / (p - 1);
}

/** Шаг ◀ ▶ — треть октавы. */
export function stepThirdOctave(hz: number, dir: 1 | -1): number {
  return clampHz(hz * 2 ** (dir / 3));
}

export const CATCHER_MIN_HZ = 20;
export const CATCHER_MAX_HZ = 16000;
export function clampHz(hz: number): number {
  return Math.min(CATCHER_MAX_HZ, Math.max(CATCHER_MIN_HZ, hz));
}

/** «Прогулка»: частота через elapsed из durationSec от fromHz до toHz по логарифму, потом обратно. */
export function walkHz(fromHz: number, toHz: number, durationSec: number, elapsedSec: number): number {
  const period = Math.max(1, durationSec);
  const phase = (elapsedSec % (2 * period)) / period;
  const u = phase <= 1 ? phase : 2 - phase;
  return fromHz * (toHz / fromHz) ** u;
}

// ——— устройство и события ———

/** Короткое имя устройства по user agent: «Android · Chrome 131», «iPhone · Safari 17», «Windows · Firefox 133». */
export function deviceName(ua: string): string {
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'устройство';
  const model = /Android[^;)]*;\s*([^;)]+?)\s*(?:Build|\))/.exec(ua)?.[1];
  const browsers: readonly [RegExp, string][] = [
    [/YaBrowser\/(\d+)/, 'Яндекс'],
    [/SamsungBrowser\/(\d+)/, 'Samsung'],
    [/Edg\/(\d+)/, 'Edge'],
    [/OPR\/(\d+)/, 'Opera'],
    [/Firefox\/(\d+)/, 'Firefox'],
    [/FxiOS\/(\d+)/, 'Firefox'],
    [/CriOS\/(\d+)/, 'Chrome'],
    [/HeadlessChrome\/(\d+)/, 'Chrome (headless)'],
    [/Chrome\/(\d+)/, 'Chrome'],
    [/Version\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari/, 'Safari'],
  ];
  const browser = browsers.map(([re, name]) => ({ m: re.exec(ua), name })).find((b) => b.m !== null);
  const parts = [model && model !== 'K' ? `${os} ${model}` : os];
  if (browser?.m) parts.push(`${browser.name} ${browser.m[1] ?? ''}`.trim());
  return parts.join(' · ');
}

const SOURCE_LABEL: Readonly<Record<SoundSource, string>> = {
  tap: 'тап',
  motif: 'мотив открытия',
  spark: 'искра',
  arp: 'арпеджио ★★',
  hyperjump: 'гиперпрыжок',
  ui: 'интерфейс',
};

/** Слот → по-русски: «нота C#5», «искра ★», «кнопка», «покупка», «гиперпрыжок». */
export function slotLabel(slot: string): string {
  const note = /^pop-note-([A-G])(s?)(\d)$/.exec(slot);
  if (note) return `нота ${note[1] ?? ''}${note[2] ? '#' : ''}${note[3] ?? ''}`;
  const names: Readonly<Record<string, string>> = {
    'pop-rare': 'лопание ★',
    'pop-rare-spark': 'искра ★',
    'pop-legend-spark': 'искра ★★',
    'ui-tap': 'кнопка',
    'ui-buy': 'покупка',
    hyperjump: 'гиперпрыжок',
  };
  return names[slot] ?? slot;
}

/** Число по-русски: запятая, минус «−». */
export function ru(n: number, digits = 1): string {
  const s = n.toFixed(digits).replace('.', ',');
  return s.startsWith('-') ? `−${s.slice(1)}` : s;
}

/** Строка журнала: «12:03:45 нота C5 (тап) −20,7 дБ». */
export function eventText(e: LabEvent): string {
  const what = `${slotLabel(e.slot)} (${SOURCE_LABEL[e.source]})`;
  if (e.kind === 'evict') return `${e.clock} вытеснена ${what}, ${e.fadeMs ? `затухание ${e.fadeMs} мс` : 'обрыв'}`;
  if (e.kind === 'skip') return `${e.clock} заглушена в лаборатории: ${what}`;
  return `${e.clock} ${what}${e.gainDb !== null ? ` ${ru(e.gainDb)} дБ` : ''}`;
}

/** Часы «чч:мм:сс». */
export function clockText(date: Date): string {
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map((v) => String(v).padStart(2, '0')).join(':');
}

/** «мм:сс» от старта. */
export function elapsedText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ——— отличия, отчёт, config ———

export interface SettingDiff {
  readonly label: string;
  readonly value: string;
  readonly game: string;
}

const GROUP_LABEL: Readonly<Record<SourceGroup, string>> = {
  tap: 'Ноты тапа',
  motif: 'Мотив открытия',
  sparkArp: 'Искры ★ и арпеджио ★★',
  hyperjump: 'Гиперпрыжок',
  ui: 'Кнопки интерфейса',
};

const onOff = (on: boolean): string => (on ? 'ВКЛ' : 'ВЫКЛ');
const CATCHER_MODE: Readonly<Record<CatcherMode, string>> = { off: 'выкл', band: 'слушать только полосу', cut: 'вырезать полосу' };
const CATCHER_TARGET: Readonly<Record<CatcherTarget, string>> = { music: 'музыка', sfx: 'эффекты', all: 'всё' };

/** Плоский список органов: подпись и значение текстом (для отличий и отчёта). */
export function describeSettings(s: LabSettings): { label: string; value: string }[] {
  return [
    { label: 'Музыка', value: onOff(s.music) },
    ...SOURCE_GROUPS.map((g) => ({ label: GROUP_LABEL[g], value: onOff(s.sources[g]) })),
    { label: 'Трек', value: s.track ?? 'как в игре' },
    { label: 'Громкость музыки', value: `${ru(s.musicVolume, 0)} %` },
    { label: 'Громкость эффектов', value: `${ru(s.sfxVolume, 0)} %` },
    { label: 'Громкость нот тапа', value: `${ru(s.tapGainDb)} дБ` },
    { label: 'Срез баса (high-pass)', value: s.highpass.on ? `${ru(s.highpass.hz, 0)} Гц` : 'ВЫКЛ' },
    { label: 'Приглушение баса (low-shelf)', value: s.lowShelf.on ? `${ru(s.lowShelf.hz, 0)} Гц, ${ru(s.lowShelf.gainDb)} дБ` : 'ВЫКЛ' },
    {
      label: 'Лимитер',
      value: s.limiter.on ? `порог ${ru(s.limiter.thresholdDb)} дБ, колено ${ru(s.limiter.kneeDb, 0)}, сжатие ${ru(s.limiter.ratio, 0)}, атака ${ru(s.limiter.attackMs, 0)} мс, отпускание ${ru(s.limiter.releaseMs, 0)} мс` : 'ВЫКЛ (обход)',
    },
    {
      label: 'Ловец частоты',
      value: s.catcher.mode === 'off' ? 'выкл' : `${CATCHER_MODE[s.catcher.mode]}, ${CATCHER_TARGET[s.catcher.target]}, ${ru(s.catcher.hz, 0)} Гц, ширина ${ru(s.catcher.widthOct)} окт${s.catcher.mode === 'cut' ? `, глубина ${ru(s.catcher.depthDb, 0)} дБ` : ''}`,
    },
    { label: 'Макс. голосов эффектов', value: String(s.maxVoices) },
    { label: 'Затухание при вытеснении', value: `${ru(s.fadeMs, 0)} мс` },
  ];
}

/** Что отличается от игры. */
export function diffSettings(s: LabSettings, game: LabSettings): SettingDiff[] {
  const g = describeSettings(game);
  return describeSettings(s)
    .map((row, i) => ({ label: row.label, value: row.value, game: g[i]?.value ?? '' }))
    .filter((row) => row.value !== row.game);
}

export interface LabMark {
  readonly n: number;
  /** часы панели */
  readonly clock: string;
  readonly state: GameState;
  readonly settings: LabSettings;
  readonly device: string;
  readonly userAgent: string;
  readonly trackName: string;
  /** Частота ловца в момент отметки (если «Прогулка» или ловец включён). */
  readonly catcherHz: number | null;
}

/** Отметка «ТРЕСК ТУТ» — снимок одной строкой на пункт. */
export function formatMark(mark: LabMark, game: LabSettings): string {
  const { state: st } = mark;
  const diff = diffSettings(mark.settings, game);
  const peaks = topPeaks(st.spectrum, 3)
    .map((p) => `${p.hz} Гц (${ru(bandDb(p.level), 0)} дБ)`)
    .join(', ');
  const events = st.events.slice(-EVENTS_IN_MARK).map(eventText);
  return [
    `Отметка ${mark.n} — ${mark.clock}, от старта игры ${elapsedText(st.t)}`,
    `Трек: ${mark.trackName}`,
    `Отличия от игры: ${diff.length === 0 ? 'нет' : diff.map((d) => `${d.label}: ${d.value} (в игре ${d.game})`).join('; ')}`,
    ...(mark.catcherHz !== null ? [`Ловец частоты: ${ru(mark.catcherHz, 0)} Гц`] : []),
    `Уровень: пик ${ru(st.peakDb)} дБFS, средний ${ru(st.rmsDb)} дБFS`,
    `Пики спектра: ${peaks || 'нет'}`,
    `Перегрузы: ${st.overs}, щелчки: ${st.clickDetector === 'ok' ? st.clicks : detectorText(st.clickDetector)}`,
    `fps ${Math.round(st.fps)}, длинные кадры: ${st.longFrames}, тела ${st.bodies}, частицы ${st.particles}, голоса ${st.voices}, вытеснений ${st.evictions}`,
    `Буфер: ${st.latency}, задержка ${msText(st.baseLatencyMs)} / ${msText(st.outputLatencyMs)}, ${st.sampleRate} Гц, контекст ${st.contextState}${st.playout ? `, playout ${JSON.stringify(st.playout)}` : ''}`,
    `Последние звуки:`,
    ...events.map((e) => `  ${e}`),
    `Устройство: ${mark.device} (${mark.userAgent})`,
  ].join('\n');
}

export function detectorText(state: ClickDetectorState): string {
  switch (state) {
    case 'ok':
      return 'работает';
    case 'http':
      return 'недоступно по http (нужен https: npm run dev:lab)';
    case 'unsupported':
      return 'браузер не умеет AudioWorklet';
    case 'starting':
      return 'запускается';
    default:
      return 'ошибка запуска';
  }
}

const msText = (ms: number | null): string => (ms === null ? '—' : `${ru(ms)} мс`);

/** Отчёт для штаба одним куском: устройство, настройки, отличия, все отметки. */
export function formatReport(input: { readonly marks: readonly LabMark[]; readonly game: LabSettings; readonly settings: LabSettings; readonly device: string; readonly latency: LatencyHint }): string {
  const diff = diffSettings(input.settings, input.game);
  return [
    `Аудио-лаборатория Cosmo Coast — отчёт`,
    `Устройство: ${input.device}, буфер ${input.latency}`,
    `Настройки сейчас:`,
    ...describeSettings(input.settings).map((r) => `  ${r.label}: ${r.value}`),
    `Отличия от игры: ${diff.length === 0 ? 'нет' : ''}`,
    ...diff.map((d) => `  ${d.label}: ${d.value} (в игре ${d.game})`),
    `Отметок «ТРЕСК ТУТ»: ${input.marks.length}`,
    ...input.marks.map((m) => `\n${formatMark(m, input.game)}`),
  ].join('\n');
}

/** Секция audio для config.json с текущими значениями панели (выключенные узлы — в «_выключено»). */
export function configSnippet(s: LabSettings, latency: LatencyHint): string {
  const off = [!s.highpass.on && 'musicFilter.highpassHz', !s.lowShelf.on && 'musicFilter.lowShelf', !s.limiter.on && 'limiter'].filter((v): v is string => typeof v === 'string');
  const { thresholdDb, kneeDb, ratio, attackMs, releaseMs } = s.limiter;
  const limiter = { thresholdDb, kneeDb, ratio, attackMs, releaseMs };
  const section = {
    audio: {
      maxVoices: s.maxVoices,
      evictFadeMs: s.fadeMs,
      latencyHint: latency,
      musicGain: round(s.musicVolume / 100, 3),
      sfxGain: round(s.sfxVolume / 100, 3),
      melody: { gainDb: s.tapGainDb },
      musicFilter: { highpassHz: s.highpass.hz, lowShelfHz: s.lowShelf.hz, lowShelfGainDb: s.lowShelf.gainDb },
      limiter,
      ...(off.length > 0 ? { _выключено: off } : {}),
    },
  };
  return JSON.stringify(section, null, 2);
}

function round(v: number, digits: number): number {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
}
