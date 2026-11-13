// Панель аудио-лаборатории (Ф23, dev-страница /audio-lab/, без Phaser и без зависимостей). Связь с игрой (?lab=1)
// через канал Vite dev-сервера (tools/vite/audio-lab.ts), протокол и чистые функции — src/dev/audio-lab/protocol.ts.
// Настройки панели живут в localStorage этой страницы (это dev-страница, не игра) и снова уходят в игру после её
// перезапуска. Всё по-русски; английский термин — мелко в скобках.
import './panel.css';
import { config, musicFile } from '../../src/data';
import type { LatencyHint } from '../../src/data/types';
import {
  CATCHER_MAX_HZ,
  CATCHER_MIN_HZ,
  LAB_EVENTS,
  RATTLE_ZONE_HZ,
  SOURCE_GROUPS,
  SPECTRUM_BANDS,
  SPECTRUM_MAX_HZ,
  SPECTRUM_MIN_HZ,
  bandDb,
  bandOfHz,
  clampHz,
  clockText,
  configSnippet,
  detectorText,
  elapsedText,
  eventText,
  formatReport,
  gameSettings,
  ru,
  stepThirdOctave,
  walkHz,
  type CatcherMode,
  type CatcherTarget,
  type GameHello,
  type GameMessage,
  type GameState,
  type LabCommand,
  type LabMark,
  type LabSettings,
  type SourceGroup,
} from '../../src/dev/audio-lab/protocol';

const STORE_KEY = 'cosmo-audio-lab:settings';
const MARKS_KEY = 'cosmo-audio-lab:marks';
/** Игра без сообщений дольше — «нет связи». */
const OFFLINE_MS = 2500;
/** Не чаще — повторная отправка настроек, если игра показала другие. */
const RESEND_MS = 700;

const GAME: LabSettings = gameSettings(config.audio);

// ——— состояние ———

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends object ? Mutable<T[K]> : T[K] };
type Settings = Mutable<LabSettings>;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // хранилище недоступно — настройки живут до перезагрузки панели
  }
}

/** Сохранённые настройки поверх игровых (новые органы получают значение игры). */
function restore(): Settings {
  const saved = loadJson<Partial<Settings>>(STORE_KEY);
  const base = clone(GAME) as Settings;
  if (!saved) return base;
  return {
    ...base,
    ...saved,
    sources: { ...base.sources, ...saved.sources },
    highpass: { ...base.highpass, ...saved.highpass },
    lowShelf: { ...base.lowShelf, ...saved.lowShelf },
    limiter: { ...base.limiter, ...saved.limiter },
    catcher: { ...base.catcher, ...saved.catcher },
  };
}

interface GameEntry {
  hello: GameHello;
  state: GameState | null;
  seenMs: number;
}

const s: Settings = restore();
const games = new Map<string, GameEntry>();
let selected: string | null = null;
let lastSentMs = 0;
let marks: LabMark[] = loadJson<LabMark[]>(MARKS_KEY) ?? [];
let frozen: readonly number[] | null = null;
const peakHold = new Array<number>(SPECTRUM_BANDS).fill(0);
const walk = { on: false, fromHz: 60, toHz: 400, sec: 20, started: 0 };
const updaters: (() => void)[] = [];
const hot = import.meta.hot;

const current = (): GameEntry | null => (selected ? (games.get(selected) ?? null) : null);
const online = (g: GameEntry | null): boolean => g !== null && performance.now() - g.seenMs < OFFLINE_MS;

function send(command: LabCommand): void {
  if (!selected || !hot) return;
  hot.send(LAB_EVENTS.panel, { to: selected, command });
}

function pushSettings(): void {
  lastSentMs = performance.now();
  send({ type: 'apply', settings: clone(s) });
}

/** Любая правка органа: сохранить, отправить, перерисовать органы. */
function changed(): void {
  saveJson(STORE_KEY, s);
  pushSettings();
  for (const u of updaters) u();
}

// ——— DOM ———

type Child = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const c of children) if (c) el.append(c);
  return el;
}

function backButton(onBack: () => void): HTMLButtonElement {
  const b = h('button', { cls: 'back', textContent: '↺ вернуть', title: 'Вернуть значение игры' });
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onBack();
    changed();
  });
  return b;
}

/** Переключатель: название, ВКЛ/ВЫКЛ цветом, «в игре: …», подсветка отличия и «вернуть». */
function toggle(name: string, en: string | null, get: () => boolean, set: (v: boolean) => void, game: boolean, id?: string): HTMLElement {
  const state = h('span', { cls: 'state' });
  const back = backButton(() => set(game));
  back.textContent = '↺';
  const btn = h('button', { cls: 'tg' }, h('span', { cls: 'name' }, name, en ? h('span', { cls: 'en' }, ` (${en})`) : null), h('span', { cls: 'line2' }, state, h('span', { cls: 'game', textContent: ` · в игре: ${game ? 'ВКЛ' : 'ВЫКЛ'}` })), back);
  if (id) btn.dataset.id = id;
  btn.addEventListener('click', () => {
    set(!get());
    changed();
  });
  updaters.push(() => {
    const on = get();
    btn.classList.toggle('on', on);
    state.textContent = on ? 'ВКЛ' : 'ВЫКЛ';
    btn.classList.toggle('changed', on !== game);
    back.classList.toggle('hidden', on === game);
  });
  return btn;
}

interface SliderSpec {
  readonly name: string;
  readonly en?: string;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  /** Логарифмическая шкала (частоты). */
  readonly log?: boolean;
  readonly unit: string;
  readonly digits?: number;
  readonly get: () => number;
  readonly set: (v: number) => void;
  readonly game: number;
  readonly enabled?: () => boolean;
  readonly id?: string;
  readonly extra?: HTMLElement;
  readonly ends?: readonly [string, string];
}

const RANGE_STEPS = 1000;

function slider(spec: SliderSpec): HTMLElement {
  const digits = spec.digits ?? 0;
  const fmt = (v: number): string => `${ru(v, digits)} ${spec.unit}`.trim();
  const toPos = (v: number): number => (spec.log ? (Math.log(v / spec.min) / Math.log(spec.max / spec.min)) * RANGE_STEPS : v);
  const fromPos = (p: number): number => {
    const v = spec.log ? spec.min * (spec.max / spec.min) ** (p / RANGE_STEPS) : p;
    const step = spec.step ?? (spec.log ? 1 : 1);
    return Math.min(spec.max, Math.max(spec.min, Math.round(v / step) * step));
  };
  const input = h('input', { type: 'range' });
  input.min = String(spec.log ? 0 : spec.min);
  input.max = String(spec.log ? RANGE_STEPS : spec.max);
  input.step = String(spec.log ? 1 : (spec.step ?? 1));
  if (spec.id) input.dataset.id = spec.id;
  const val = h('span', { cls: 'val' });
  const back = backButton(() => spec.set(spec.game));
  const wrap = h(
    'div',
    { cls: 'sl' },
    h('div', { cls: 'head' }, h('span', {}, spec.name, spec.en ? h('span', { cls: 'en' }, ` (${spec.en})`) : null), val),
    input,
    h('div', { cls: 'foot' }, h('span', { cls: 'small', textContent: spec.ends ? `${spec.ends[0]} … ${spec.ends[1]} · в игре: ${fmt(spec.game)}` : `в игре: ${fmt(spec.game)}` }), spec.extra ?? null, back),
  );
  input.addEventListener('input', () => {
    spec.set(fromPos(Number(input.value)));
    changed();
  });
  updaters.push(() => {
    const v = spec.get();
    if (document.activeElement !== input) input.value = String(toPos(v));
    val.textContent = fmt(v);
    const diff = Math.abs(v - spec.game) > 1e-9;
    wrap.classList.toggle('changed', diff);
    back.classList.toggle('hidden', !diff);
    wrap.classList.toggle('disabled', spec.enabled ? !spec.enabled() : false);
  });
  return wrap;
}

function segmented<T extends string>(name: string, options: readonly (readonly [T, string, string?])[], get: () => T, set: (v: T) => void, game: T, id?: string): HTMLElement {
  const back = backButton(() => set(game));
  const buttons = options.map(([value, label, en]) => {
    const b = h('button', {}, label, en ? h('span', { cls: 'en' }, ` (${en})`) : null);
    b.dataset.value = value;
    b.addEventListener('click', () => {
      set(value);
      changed();
    });
    return b;
  });
  const gameLabel = options.find(([v]) => v === game)?.[1] ?? game;
  const wrap = h('div', { cls: 'seg-wrap' }, h('div', { cls: 'head' }, h('span', {}, name, h('span', { cls: 'small', textContent: ` · в игре: ${gameLabel}` })), back), h('div', { cls: 'seg' }, ...buttons));
  if (id) wrap.dataset.id = id;
  updaters.push(() => {
    const v = get();
    for (const b of buttons) b.classList.toggle('sel', b.dataset.value === v);
    wrap.classList.toggle('changed', v !== game);
    back.classList.toggle('hidden', v === game);
  });
  return wrap;
}

function toast(text: string): void {
  const el = h('div', { cls: 'toast', textContent: text });
  document.body.append(el);
  window.setTimeout(() => el.remove(), 1800);
}

/** В буфер обмена; не вышло (http, нет разрешения) — текст в поле и выделен: Ctrl+C. */
async function copy(text: string, fallback: HTMLTextAreaElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    fallback.hidden = true;
    toast('Скопировано');
  } catch {
    fallback.hidden = false;
    fallback.value = text;
    fallback.focus();
    fallback.select();
    toast('Выделено — нажмите Ctrl+C');
  }
}

// ——— блоки ———

const GROUP_NAMES: Readonly<Record<SourceGroup, string>> = {
  tap: 'Ноты тапа',
  motif: 'Мотив открытия (2 ноты)',
  sparkArp: 'Искры ★ и арпеджио ★★',
  hyperjump: 'Гиперпрыжок',
  ui: 'Кнопки интерфейса',
};

function trackName(id: string | null): string {
  if (id === null) return 'как в игре';
  const fromGame = current()?.hello.tracks.find((t) => t.id === id)?.name;
  return fromGame ?? musicFile.tracks.find((t) => t.id === id)?.name.ru ?? id;
}

function listenBlock(): HTMLElement {
  const toggles = h(
    'div',
    { cls: 'grid3' },
    toggle('Музыка', null, () => s.music, (v) => (s.music = v), GAME.music, 'music'),
    // порядок: длинные названия во втором ряду
    ...(['tap', 'ui', 'motif', 'sparkArp', 'hyperjump'] as const).map((g) => toggle(GROUP_NAMES[g], null, () => s.sources[g], (v) => (s.sources[g] = v), GAME.sources[g], `src-${g}`)),
  );
  const trackButtons = musicFile.tracks.map((t) => {
    const b = h('button', { cls: 'track', textContent: t.name.ru });
    b.dataset.id = `track-${t.id}`;
    b.addEventListener('click', () => {
      s.track = t.id;
      changed();
    });
    return b;
  });
  const gameTrackBtn = h('button', { cls: 'track', textContent: 'Как в игре' });
  gameTrackBtn.dataset.id = 'track-game';
  gameTrackBtn.addEventListener('click', () => {
    s.track = null;
    changed();
  });
  updaters.push(() => {
    const gameTrack = current()?.hello.gameTrack ?? null;
    gameTrackBtn.classList.toggle('sel', s.track === null);
    musicFile.tracks.forEach((t, i) => {
      trackButtons[i]?.classList.toggle('sel', s.track === t.id);
      trackButtons[i]?.classList.toggle('game-track', gameTrack === t.id);
    });
  });
  const volumes = h(
    'div',
    { cls: 'grid3' },
    slider({ name: 'Музыка', min: 0, max: 100, unit: '%', get: () => s.musicVolume, set: (v) => (s.musicVolume = v), game: GAME.musicVolume, id: 'music-volume' }),
    slider({ name: 'Эффекты', min: 0, max: 100, unit: '%', get: () => s.sfxVolume, set: (v) => (s.sfxVolume = v), game: GAME.sfxVolume, id: 'sfx-volume' }),
    slider({ name: 'Ноты тапа', min: -40, max: 0, step: 0.1, digits: 1, unit: 'дБ', get: () => s.tapGainDb, set: (v) => (s.tapGainDb = v), game: GAME.tapGainDb, id: 'tap-gain' }),
  );
  return h('section', { cls: 'card listen' }, h('h2', { textContent: 'Слушаем' }), toggles, h('h3', { textContent: 'Трек (без покупки, играет сразу)' }), h('div', { cls: 'grid4' }, gameTrackBtn, ...trackButtons), h('h3', { textContent: 'Громкость' }), volumes);
}

function processingBlock(): HTMLElement {
  return h(
    'section',
    { cls: 'card' },
    h('h2', { textContent: 'Обработка' }),
    h('div', { cls: 'row' }, toggle('Срез баса', 'high-pass', () => s.highpass.on, (v) => (s.highpass.on = v), GAME.highpass.on, 'hp-on')),
    slider({ name: 'Частота среза', min: 20, max: 400, log: true, unit: 'Гц', get: () => s.highpass.hz, set: (v) => (s.highpass.hz = v), game: GAME.highpass.hz, enabled: () => s.highpass.on, id: 'hp-hz' }),
    h('div', { cls: 'row' }, toggle('Приглушение баса', 'low-shelf', () => s.lowShelf.on, (v) => (s.lowShelf.on = v), GAME.lowShelf.on, 'ls-on')),
    slider({ name: 'Частота', min: 60, max: 500, log: true, unit: 'Гц', get: () => s.lowShelf.hz, set: (v) => (s.lowShelf.hz = v), game: GAME.lowShelf.hz, enabled: () => s.lowShelf.on, id: 'ls-hz' }),
    slider({ name: 'Усиление', min: -18, max: 6, step: 0.5, digits: 1, unit: 'дБ', get: () => s.lowShelf.gainDb, set: (v) => (s.lowShelf.gainDb = v), game: GAME.lowShelf.gainDb, enabled: () => s.lowShelf.on, id: 'ls-gain' }),
    h('div', { cls: 'row' }, toggle('Лимитер', 'limiter', () => s.limiter.on, (v) => (s.limiter.on = v), GAME.limiter.on, 'lim-on')),
    slider({ name: 'Порог', en: 'threshold', min: -40, max: 0, step: 0.5, digits: 1, unit: 'дБ', get: () => s.limiter.thresholdDb, set: (v) => (s.limiter.thresholdDb = v), game: GAME.limiter.thresholdDb, enabled: () => s.limiter.on }),
    slider({ name: 'Колено', en: 'knee', min: 0, max: 40, unit: 'дБ', get: () => s.limiter.kneeDb, set: (v) => (s.limiter.kneeDb = v), game: GAME.limiter.kneeDb, enabled: () => s.limiter.on }),
    slider({ name: 'Степень сжатия', en: 'ratio', min: 1, max: 20, unit: ': 1', get: () => s.limiter.ratio, set: (v) => (s.limiter.ratio = v), game: GAME.limiter.ratio, enabled: () => s.limiter.on }),
    slider({ name: 'Атака', en: 'attack', min: 0, max: 50, unit: 'мс', get: () => s.limiter.attackMs, set: (v) => (s.limiter.attackMs = v), game: GAME.limiter.attackMs, enabled: () => s.limiter.on }),
    slider({ name: 'Отпускание', en: 'release', min: 10, max: 1000, step: 10, unit: 'мс', get: () => s.limiter.releaseMs, set: (v) => (s.limiter.releaseMs = v), game: GAME.limiter.releaseMs, enabled: () => s.limiter.on }),
    h('p', { cls: 'small', textContent: 'Переключение без щелчков: сглаживание 20 мс.' }),
  );
}

function catcherBlock(): HTMLElement {
  const num = h('input', { cls: 'num', type: 'number', min: String(CATCHER_MIN_HZ), max: String(CATCHER_MAX_HZ), title: 'Частота, Гц' });
  num.dataset.id = 'catcher-hz-num';
  num.addEventListener('change', () => {
    const v = Number(num.value);
    if (Number.isFinite(v)) {
      s.catcher.hz = Math.round(clampHz(v));
      changed();
    }
  });
  const stepBtn = (dir: 1 | -1): HTMLButtonElement => {
    const b = h('button', { cls: 'btn small-btn', textContent: dir < 0 ? '◀' : '▶', title: 'Треть октавы' });
    b.addEventListener('click', () => {
      s.catcher.hz = Math.round(stepThirdOctave(s.catcher.hz, dir));
      changed();
    });
    return b;
  };
  updaters.push(() => {
    if (document.activeElement !== num) num.value = String(Math.round(s.catcher.hz));
  });
  const walkBtn = h('button', { cls: 'btn primary' });
  walkBtn.dataset.id = 'walk';
  const walkFields = (['fromHz', 'toHz', 'sec'] as const).map((key) => {
    const input = h('input', { cls: 'num', type: 'number', value: String(walk[key]) });
    input.addEventListener('change', () => {
      const v = Number(input.value);
      if (Number.isFinite(v) && v > 0) walk[key] = key === 'sec' ? v : clampHz(v);
    });
    return input;
  });
  walkBtn.addEventListener('click', () => {
    walk.on = !walk.on;
    walk.started = performance.now();
    if (walk.on && s.catcher.mode === 'off') s.catcher.mode = 'band';
    changed();
  });
  updaters.push(() => {
    walkBtn.textContent = walk.on ? 'Остановить прогулку' : 'Прогулка: пойти по частоте';
  });
  return h(
    'section',
    { cls: 'card' },
    h('h2', { textContent: 'Ловец частоты' }),
    segmented<CatcherMode>('Режим', [['off', 'Выкл'], ['band', 'Слушать только эту полосу', 'bandpass'], ['cut', 'Вырезать эту полосу', 'notch']], () => s.catcher.mode, (v) => (s.catcher.mode = v), GAME.catcher.mode, 'catcher-mode'),
    segmented<CatcherTarget>('Где', [['music', 'Музыка'], ['sfx', 'Эффекты'], ['all', 'Всё']], () => s.catcher.target, (v) => (s.catcher.target = v), GAME.catcher.target, 'catcher-target'),
    slider({ name: 'Частота', min: CATCHER_MIN_HZ, max: CATCHER_MAX_HZ, log: true, unit: 'Гц', get: () => s.catcher.hz, set: (v) => (s.catcher.hz = v), game: GAME.catcher.hz, id: 'catcher-hz', extra: h('span', { cls: 'row' }, stepBtn(-1), num, stepBtn(1)) }),
    slider({ name: 'Ширина', min: 0.2, max: 3, step: 0.1, digits: 1, unit: 'окт', ends: ['узко', 'широко'], get: () => s.catcher.widthOct, set: (v) => (s.catcher.widthOct = v), game: GAME.catcher.widthOct }),
    slider({ name: 'Глубина вырезания', min: -40, max: 0, unit: 'дБ', get: () => s.catcher.depthDb, set: (v) => (s.catcher.depthDb = v), game: GAME.catcher.depthDb, enabled: () => s.catcher.mode === 'cut' }),
    h('h3', { textContent: 'Прогулка: сама идёт по частоте от–до и обратно; Пробел пишет частоту в отметку' }),
    h('div', { cls: 'row' }, h('span', { cls: 'small', textContent: 'от, Гц' }), walkFields[0] ?? null, h('span', { cls: 'small', textContent: 'до, Гц' }), walkFields[1] ?? null, h('span', { cls: 'small', textContent: 'за, с' }), walkFields[2] ?? null, walkBtn),
  );
}

function loadBlock(): HTMLElement {
  const latencyNow = h('span', { cls: 'small' });
  const options: readonly (readonly [LatencyHint, string, string])[] = [
    ['interactive', 'Быстрый', 'interactive'],
    ['balanced', 'Средний', 'balanced'],
    ['playback', 'Надёжный', 'playback'],
  ];
  const buttons = options.map(([value, label, en]) => {
    const b = h('button', {}, label, h('span', { cls: 'en' }, ` (${en})`));
    b.dataset.value = value;
    b.addEventListener('click', () => {
      send({ type: 'reload', latency: value });
      toast('Игра перезапускается с новым буфером');
    });
    return b;
  });
  updaters.push(() => {
    const now = current()?.hello.latency ?? null;
    for (const b of buttons) b.classList.toggle('sel', b.dataset.value === now);
    latencyNow.textContent = ` · в игре: ${config.audio.latencyHint} · сейчас: ${now ?? '—'}`;
  });
  return h(
    'section',
    { cls: 'card' },
    h('h2', { textContent: 'Нагрузка и буфер' }),
    h('div', { cls: 'seg-wrap' }, h('div', { cls: 'head' }, h('span', {}, 'Размер буфера', latencyNow)), h('div', { cls: 'seg' }, ...buttons), h('span', { cls: 'small', textContent: 'Перезапускает игру; настройки панели вернутся сами.' })),
    slider({ name: 'Макс. голосов эффектов', min: 2, max: 16, unit: '', get: () => s.maxVoices, set: (v) => (s.maxVoices = v), game: GAME.maxVoices, id: 'max-voices' }),
    slider({ name: 'Затухание при вытеснении', min: 0, max: 60, unit: 'мс', get: () => s.fadeMs, set: (v) => (s.fadeMs = v), game: GAME.fadeMs, id: 'fade-ms', ends: ['0 — обрыв, как в 1.0.4', '60'] }),
  );
}

// ——— «Видно и слышно» ———

const canvas = h('canvas', { cls: 'spectrum' });
const tip = h('div', { cls: 'tip', hidden: true });
let hoverX: number | null = null;
const meters = {
  peak: h('div', { cls: 'big' }),
  rms: h('div', { cls: 'big' }),
  overs: h('div', { cls: 'big' }),
  clicks: h('div', { cls: 'big' }),
  oversWhen: h('div', { cls: 'small' }),
  clicksWhen: h('div', { cls: 'small' }),
};
const statsBox = h('div', { cls: 'stats' });
const journal = h('div', { cls: 'journal' });

const xOfHz = (hz: number, w: number): number => (Math.log(hz / SPECTRUM_MIN_HZ) / Math.log(SPECTRUM_MAX_HZ / SPECTRUM_MIN_HZ)) * w;
const hzOfX = (x: number, w: number): number => SPECTRUM_MIN_HZ * (SPECTRUM_MAX_HZ / SPECTRUM_MIN_HZ) ** (x / w);

function drawSpectrum(bands: readonly number[] | null): void {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hgt * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
  }
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hgt);
  const plotH = hgt - 28;
  // зона дребезга
  const z0 = xOfHz(RATTLE_ZONE_HZ[0], w);
  const z1 = xOfHz(RATTLE_ZONE_HZ[1], w);
  g.fillStyle = 'rgba(240, 180, 41, 0.14)';
  g.fillRect(z0, 0, z1 - z0, plotH);
  g.fillStyle = '#f0b429';
  g.font = '20px system-ui, sans-serif';
  g.fillText('зона дребезга динамиков телефона', Math.min(z0 + 4, w - 340), 22);
  // сетка дБ
  g.strokeStyle = '#1c232c';
  g.fillStyle = '#6b7684';
  g.font = '16px system-ui, sans-serif';
  for (let db = -90; db <= -10; db += 20) {
    const y = plotH - ((db + 100) / 90) * plotH;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
    g.fillText(`${db}`, w - 34, y - 2);
  }
  // полосы
  const bw = w / SPECTRUM_BANDS;
  if (bands) {
    bands.forEach((v, i) => {
      peakHold[i] = Math.max(v, (peakHold[i] ?? 0) - 1.5);
      const bh = (v / 255) * plotH;
      const hz = SPECTRUM_MIN_HZ * (SPECTRUM_MAX_HZ / SPECTRUM_MIN_HZ) ** ((i + 0.5) / SPECTRUM_BANDS);
      g.fillStyle = hz >= RATTLE_ZONE_HZ[0] && hz <= RATTLE_ZONE_HZ[1] ? '#f0b429' : '#58a6ff';
      g.fillRect(i * bw, plotH - bh, Math.max(1, bw - 1), bh);
      g.fillStyle = '#ffffff';
      g.fillRect(i * bw, plotH - ((peakHold[i] ?? 0) / 255) * plotH, Math.max(1, bw - 1), 2);
    });
  }
  // ловец
  if (s.catcher.mode !== 'off') {
    const x = xOfHz(s.catcher.hz, w);
    g.strokeStyle = s.catcher.mode === 'band' ? '#7ee2a0' : '#e5484d';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, plotH);
    g.stroke();
    g.lineWidth = 1;
  }
  // ось частот
  g.fillStyle = '#9aa5b1';
  g.font = '18px system-ui, sans-serif';
  for (const [hz, label] of [[30, 'Гц'], [50, '50'], [100, '100'], [250, '250'], [500, '500'], [1000, '1к'], [2000, '2к'], [5000, '5к'], [10000, '10к']] as const) {
    const x = xOfHz(hz, w);
    g.fillText(label, Math.min(x - 8, w - 70), hgt - 6);
  }
  if (hoverX !== null && bands) {
    const hz = hzOfX(hoverX, w);
    const level = bands[bandOfHz(hz)] ?? 0;
    tip.hidden = false;
    tip.textContent = `${ru(hz, 0)} Гц · ${ru(bandDb(level), 0)} дБ`;
    tip.style.left = `${Math.min(hoverX + 12, w - 200)}px`;
    tip.style.top = '30px';
  } else tip.hidden = true;
}

function seeBlock(): HTMLElement {
  canvas.addEventListener('mousemove', (e) => {
    hoverX = e.offsetX;
  });
  canvas.addEventListener('mouseleave', () => {
    hoverX = null;
  });
  const freeze = h('button', { cls: 'btn small-btn', textContent: 'Заморозить' });
  freeze.dataset.id = 'freeze';
  freeze.addEventListener('click', () => {
    frozen = frozen ? null : [...(current()?.state?.spectrum ?? [])];
    freeze.textContent = frozen ? 'Оживить' : 'Заморозить';
  });
  const resetPeaks = h('button', { cls: 'btn small-btn', textContent: 'Сбросить пики' });
  resetPeaks.addEventListener('click', () => peakHold.fill(0));
  const resetCounters = h('button', { cls: 'btn small-btn', textContent: 'Обнулить счётчики' });
  resetCounters.addEventListener('click', () => send({ type: 'resetCounters' }));
  const meter = (title: string, big: HTMLElement, when?: HTMLElement): HTMLElement => h('div', { cls: 'meter' }, h('div', { cls: 'small', textContent: title }), big, when ?? null);
  return h(
    'section',
    { cls: 'card' },
    h('h2', { textContent: 'Видно и слышно' }),
    h('div', { cls: 'spectrum-wrap' }, canvas, tip),
    h('div', { cls: 'meters' }, meter('Пик, дБFS', meters.peak), meter('Средний, дБFS', meters.rms), meter('Перегрузы (≥ −0,1 дБFS)', meters.overs, meters.oversWhen), meter('Щелчки', meters.clicks, meters.clicksWhen)),
    h('div', { cls: 'row' }, freeze, resetPeaks, resetCounters),
    slider({ name: 'Чувствительность к щелчкам', min: 1, max: 10, unit: '', ends: ['грубо', 'тонко'], get: () => s.clickSensitivity, set: (v) => (s.clickSensitivity = v), game: GAME.clickSensitivity }),
    h('h3', { textContent: 'Состояние' }),
    statsBox,
    h('h3', { textContent: 'Журнал звука (последние 30)' }),
    journal,
  );
}

function updateTelemetry(): void {
  const g = current();
  const st = g?.state ?? null;
  drawSpectrum(frozen ?? st?.spectrum ?? null);
  if (!st) return;
  meters.peak.textContent = ru(st.peakDb);
  meters.rms.textContent = ru(st.rmsDb);
  meters.overs.textContent = String(st.overs);
  meters.overs.parentElement?.classList.toggle('alarm', st.overs > 0);
  meters.oversWhen.textContent = st.lastOverT !== null ? `последний: ${elapsedText(st.lastOverT)}` : '—';
  const detectorOk = st.clickDetector === 'ok';
  meters.clicks.textContent = detectorOk ? String(st.clicks) : '—';
  meters.clicks.parentElement?.classList.toggle('alarm', detectorOk && st.clicks > 0);
  meters.clicksWhen.textContent = detectorOk ? (st.lastClickT !== null ? `последний: ${elapsedText(st.lastClickT)}` : '—') : detectorText(st.clickDetector);
  const ms = (v: number | null): string => (v === null ? '—' : `${ru(v)} мс`);
  const rows: [string, string][] = [
    ['Частота', `${st.sampleRate} Гц`],
    ['Задержка (base / output)', `${ms(st.baseLatencyMs)} / ${ms(st.outputLatencyMs)}`],
    ['Контекст', st.contextState === 'running' ? 'работает' : st.contextState],
    ['Сбои буфера (playoutStats)', st.playout ? `${st.playout.fallbackFramesEvents ?? '—'}` : 'браузер не даёт'],
    ['fps', ru(st.fps, 0)],
    ['Длинные кадры > 50 мс', String(st.longFrames)],
    ['Тела / частицы', `${st.bodies} / ${st.particles}`],
    ['Голоса', String(st.voices)],
    ['Вытеснения', String(st.evictions)],
    ['Трек', trackName(st.track)],
    ['От старта игры', elapsedText(st.t)],
    ['Буфер', st.latency],
  ];
  statsBox.replaceChildren(...rows.map(([k, v]) => h('div', {}, h('span', { textContent: `${k}: ` }), v)));
  const lines = [...st.events].reverse().map((e) => h('div', { cls: e.kind, textContent: eventText(e) }));
  journal.replaceChildren(...lines);
}

// ——— верх и отметки ———

const linkText = h('span');
const gameSelect = h('select');
const crackBtn = h('button', { cls: 'crack' }, 'ТРЕСК ТУТ', h('small', { textContent: 'или Пробел' }));
crackBtn.dataset.id = 'crack';
const marksList = h('div', { cls: 'marks' });
const fallback = h('textarea', { cls: 'fallback', hidden: true, readOnly: true });

function addMark(): void {
  const g = current();
  if (!g?.state) {
    toast('Нет связи с игрой — отметку не к чему привязать');
    return;
  }
  const mark: LabMark = {
    n: marks.length + 1,
    clock: clockText(new Date()),
    state: g.state,
    settings: clone(s),
    device: g.hello.device,
    userAgent: g.hello.userAgent,
    trackName: trackName(g.state.track),
    catcherHz: s.catcher.mode !== 'off' || walk.on ? Math.round(s.catcher.hz) : null,
  };
  marks.push(mark);
  saveJson(MARKS_KEY, marks);
  crackBtn.classList.add('flash');
  window.setTimeout(() => crackBtn.classList.remove('flash'), 200);
  renderMarks();
}

function renderMarks(): void {
  marksList.replaceChildren(
    ...(marks.length === 0
      ? [h('div', { cls: 'small', textContent: 'Отметок нет. Услышали треск — жмите «ТРЕСК ТУТ» или Пробел.' })]
      : [...marks].reverse().map((m) => h('div', { textContent: `${m.n}. ${m.clock} · от старта ${elapsedText(m.state.t)} · ${m.trackName} · пик ${ru(m.state.peakDb)} дБ · щелчки ${m.state.clickDetector === 'ok' ? m.state.clicks : '—'}${m.catcherHz !== null ? ` · ловец ${m.catcherHz} Гц` : ''}` }))),
  );
}

function marksBlock(): HTMLElement {
  const report = h('button', { cls: 'btn primary', textContent: 'Скопировать отчёт' });
  report.dataset.id = 'copy-report';
  report.addEventListener('click', () => {
    const g = current();
    void copy(formatReport({ marks, game: GAME, settings: clone(s), device: g?.hello.device ?? '—', latency: g?.hello.latency ?? config.audio.latencyHint }), fallback);
  });
  const cfg = h('button', { cls: 'btn', textContent: 'Скопировать для config.json' });
  cfg.dataset.id = 'copy-config';
  cfg.addEventListener('click', () => void copy(configSnippet(clone(s), current()?.hello.latency ?? config.audio.latencyHint), fallback));
  const clear = h('button', { cls: 'btn', textContent: 'Очистить отметки' });
  clear.addEventListener('click', () => {
    marks = [];
    saveJson(MARKS_KEY, marks);
    renderMarks();
  });
  renderMarks();
  return h('section', { cls: 'card' }, h('h2', { textContent: 'Отметки' }), h('div', { cls: 'row' }, report, cfg, clear), marksList, fallback);
}

function preset(kind: 'game' | 'raw' | 'music' | 'notes'): void {
  if (kind === 'game') {
    Object.assign(s, clone(GAME));
    walk.on = false;
  } else if (kind === 'raw') {
    s.highpass.on = false;
    s.lowShelf.on = false;
    s.limiter.on = false;
    s.catcher.mode = 'off';
  } else if (kind === 'music') {
    s.music = true;
    for (const g of SOURCE_GROUPS) s.sources[g] = false;
  } else {
    s.music = false;
    for (const g of SOURCE_GROUPS) s.sources[g] = g === 'tap';
  }
  changed();
}

function topBar(): HTMLElement {
  const presets: readonly [Parameters<typeof preset>[0], string][] = [
    ['game', 'Как в игре сейчас'],
    ['raw', 'Без обработки'],
    ['music', 'Только музыка'],
    ['notes', 'Только ноты'],
  ];
  gameSelect.addEventListener('change', () => {
    selected = gameSelect.value || null;
    pushSettings();
    for (const u of updaters) u();
  });
  crackBtn.addEventListener('click', addMark);
  const link = h('div', { cls: 'link' }, linkText, gameSelect);
  updaters.push(() => {
    const g = current();
    const ok = online(g);
    link.classList.toggle('ok', ok);
    linkText.replaceChildren(h('span', { cls: 'dot' }), ok && g ? `игра на связи: ${g.hello.device}` : 'нет связи с игрой — откройте игру с ?lab=1');
    const ids = [...games.keys()].filter((id) => online(games.get(id) ?? null));
    gameSelect.hidden = ids.length < 2;
    const want = ids.join(',');
    if (gameSelect.dataset.ids !== want) {
      gameSelect.dataset.ids = want;
      gameSelect.replaceChildren(...ids.map((id) => h('option', { value: id, textContent: `${games.get(id)?.hello.device ?? id} · ${id}` })));
    }
    if (selected) gameSelect.value = selected;
  });
  return h(
    'header',
    { cls: 'top' },
    link,
    h(
      'div',
      { cls: 'presets' },
      ...presets.map(([kind, label]) => {
        const b = h('button', { textContent: label });
        b.dataset.id = `preset-${kind}`;
        b.addEventListener('click', () => preset(kind));
        return b;
      }),
    ),
    crackBtn,
  );
}

// ——— связь ———

let received = 0;

function onMessage(message: GameMessage): void {
  const now = performance.now();
  if (message.type === 'state') received += 1;
  if (message.type === 'hello') {
    const known = games.get(message.id);
    games.set(message.id, { hello: message, state: known?.state ?? null, seenMs: now });
  } else {
    const g = games.get(message.id);
    if (!g) return;
    g.state = message;
    g.seenMs = now;
  }
  // выбранная игра пропала (перезапуск, смена буфера) — берём самую свежую на связи
  if (!online(current())) {
    const fresh = [...games.entries()].filter(([, g]) => online(g)).sort((a, b) => b[1].seenMs - a[1].seenMs)[0];
    if (fresh && fresh[0] !== selected) {
      selected = fresh[0];
      for (const u of updaters) u();
    }
  }
  const g = current();
  // игра показала не наши настройки (только что запустилась или перезапущена) — отправить снова
  if (g && message.id === selected && message.type === 'state' && JSON.stringify(message.applied) !== JSON.stringify(s) && now - lastSentMs > RESEND_MS) pushSettings();
  if (message.type === 'hello' && message.id === selected) for (const u of updaters) u();
}

function tickWalk(): void {
  if (!walk.on) return;
  s.catcher.hz = Math.round(walkHz(walk.fromHz, walk.toHz, walk.sec, (performance.now() - walk.started) / 1000));
  pushSettings();
  for (const u of updaters) u();
}

function main(): void {
  const root = document.getElementById('lab');
  if (!root) return;
  root.append(topBar(), h('div', { cls: 'main' }, listenBlock(), seeBlock()), h('div', { cls: 'lower' }, processingBlock(), catcherBlock(), loadBlock(), marksBlock()));
  for (const u of updaters) u();
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    addMark();
  });
  hot?.on(LAB_EVENTS.state, onMessage);
  hot?.send(LAB_EVENTS.panelHello, {});
  // после перезапуска dev-сервера сокет переподключается: панель снова представляется
  hot?.on('vite:ws:connect', () => hot.send(LAB_EVENTS.panelHello, {}));
  let lastLink = '';
  const frame = (): void => {
    updateTelemetry();
    const linkState = `${selected}:${online(current())}`;
    if (linkState !== lastLink) {
      lastLink = linkState;
      for (const u of updaters) u();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.setInterval(tickWalk, 200);
  // для e2e: состояние панели
  (window as unknown as Record<string, unknown>).__cosmoLabPanel = { received: () => received, settings: s, games, marks: () => marks, selected: () => selected, report: () => formatReport({ marks, game: GAME, settings: clone(s), device: current()?.hello.device ?? '—', latency: current()?.hello.latency ?? config.audio.latencyHint }) };
}

main();
