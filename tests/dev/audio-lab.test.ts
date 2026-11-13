// Аудио-лаборатория Ф23: чистая часть протокола — полосы спектра, пики, детектор щелчков, имя устройства,
// журнал событий, отличия от игры, отчёт и секция для config.json.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { ClickDetector, OVER_LEVEL, clickRatio } from '../../src/dev/audio-lab/click-detector';
import {
  FFT_SIZE,
  SPECTRUM_BANDS,
  bandCenterHz,
  bandEdgeHz,
  bandOfHz,
  buildBands,
  configSnippet,
  deviceName,
  diffSettings,
  eventText,
  formatMark,
  formatReport,
  gameSettings,
  groupOf,
  qForOctaves,
  stepThirdOctave,
  topPeaks,
  walkHz,
  type GameState,
  type LabMark,
  type LabSettings,
} from '../../src/dev/audio-lab/protocol';

const SR = 48000;
const binOf = (hz: number): number => Math.round(hz / (SR / FFT_SIZE));

describe('спектр: бины анализатора → 160 логарифмических полос', () => {
  it('края полос: 20 Гц … 20 кГц, каждая следующая выше', () => {
    expect(bandEdgeHz(0)).toBeCloseTo(20, 6);
    expect(bandEdgeHz(SPECTRUM_BANDS)).toBeCloseTo(20000, 3);
    for (let i = 1; i <= SPECTRUM_BANDS; i++) expect(bandEdgeHz(i)).toBeGreaterThan(bandEdgeHz(i - 1));
  });

  it('тон 1 кГц попадает в свою полосу; узкие полосы низа берут ближайший бин', () => {
    const bins = new Uint8Array(FFT_SIZE / 2);
    bins[binOf(1000)] = 200;
    bins[binOf(80)] = 150;
    const bands = buildBands(bins, SR);
    expect(bands).toHaveLength(SPECTRUM_BANDS);
    expect(bands[bandOfHz(1000)]).toBe(200);
    expect(Math.max(...bands.slice(bandOfHz(70), bandOfHz(90) + 1))).toBe(150);
    expect(bands[bandOfHz(5000)]).toBe(0);
    expect(bands.every((v) => v >= 0 && v <= 255)).toBe(true);
  });

  it('тишина — нулевые полосы, пиков нет', () => {
    const bands = buildBands(new Uint8Array(FFT_SIZE / 2), SR);
    expect(bands.every((v) => v === 0)).toBe(true);
    expect(topPeaks(bands)).toEqual([]);
  });

  it('три самых громких горба, один горб — один пик', () => {
    const bands = new Array<number>(SPECTRUM_BANDS).fill(0);
    const hump = (i: number, v: number): void => {
      bands[i - 1] = v - 20;
      bands[i] = v;
      bands[i + 1] = v - 20;
    };
    hump(bandOfHz(100), 220);
    hump(bandOfHz(1000), 180);
    hump(bandOfHz(5000), 120);
    hump(bandOfHz(12000), 90);
    const peaks = topPeaks(bands, 3);
    expect(peaks.map((p) => p.level)).toEqual([220, 180, 120]);
    expect(peaks[0]?.hz).toBeCloseTo(bandCenterHz(bandOfHz(100)), 0);
  });
});

describe('детектор щелчков', () => {
  const sine = (hz: number, n: number, offset = 0, amp = 0.3): Float32Array => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * (i + offset)) / SR));
  const feed = (d: ClickDetector, blocks: number, hz = 220, spike: number | null = null, from = 0): number => {
    let clicks = 0;
    for (let b = from; b < from + blocks; b++) {
      const block = sine(hz, 128, b * 128);
      if (spike !== null && b === spike) block[64] = (block[64] ?? 0) + 0.5;
      clicks += d.process([block, block]).clicks;
    }
    return clicks;
  };

  it('ровный тон не даёт щелчков, скачок — даёт ровно один', () => {
    const d = new ClickDetector();
    expect(feed(d, 400)).toBe(0);
    expect(feed(d, 50, 220, 425, 400)).toBe(1);
  });

  it('стык блоков без разрыва — не щелчок (последний отсчёт переносится)', () => {
    const d = new ClickDetector();
    expect(feed(d, 1000, 440)).toBe(0);
  });

  it('чувствительность: выше — ниже порог; тихий скачок ловится только на высокой', () => {
    expect(clickRatio(10)).toBeLessThan(clickRatio(1));
    const run = (sens: number): number => {
      const d = new ClickDetector();
      d.sensitivity = sens;
      let clicks = 0;
      for (let b = 0; b < 400; b++) {
        const block = sine(220, 128, b * 128);
        if (b === 300) block[10] = (block[10] ?? 0) + 0.08;
        clicks += d.process([block]).clicks;
      }
      return clicks;
    };
    expect(run(10)).toBe(1);
    expect(run(1)).toBe(0);
  });

  it('перегруз — отсчёт не ниже −0,1 дБFS', () => {
    const d = new ClickDetector();
    const block = new Float32Array(128).fill(0.5);
    block[3] = OVER_LEVEL;
    block[4] = -1;
    expect(d.process([block]).overs).toBe(2);
  });
});

describe('ловец частоты', () => {
  it('Q по ширине в октавах: октава ≈ 1,414, уже — больше', () => {
    expect(qForOctaves(1)).toBeCloseTo(Math.SQRT2, 3);
    expect(qForOctaves(1 / 3)).toBeGreaterThan(qForOctaves(1));
  });

  it('шаг ◀ ▶ — треть октавы, в пределах 20 Гц … 16 кГц', () => {
    expect(stepThirdOctave(100, 1)).toBeCloseTo(100 * 2 ** (1 / 3), 6);
    expect(stepThirdOctave(20, -1)).toBe(20);
    expect(stepThirdOctave(16000, 1)).toBe(16000);
  });

  it('«Прогулка» идёт от–до и обратно по логарифму', () => {
    expect(walkHz(60, 240, 10, 0)).toBeCloseTo(60, 6);
    expect(walkHz(60, 240, 10, 5)).toBeCloseTo(120, 6);
    expect(walkHz(60, 240, 10, 10)).toBeCloseTo(240, 6);
    expect(walkHz(60, 240, 10, 15)).toBeCloseTo(120, 6);
  });
});

describe('имя устройства и журнал', () => {
  it('телефон, ПК и headless узнаются', () => {
    expect(deviceName('Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')).toBe('Android SM-A546B · Chrome 131');
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari 17');
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 YaBrowser/24.12.0.0')).toBe('Windows · Яндекс 24');
    expect(deviceName('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36')).toBe('Linux · Chrome (headless) 140');
  });

  it('строка журнала по-русски', () => {
    expect(eventText({ t: 0, clock: '12:03:45', kind: 'play', slot: 'pop-note-C5', source: 'tap', gainDb: -20.7 })).toBe('12:03:45 нота C5 (тап) −20,7 дБ');
    expect(eventText({ t: 0, clock: '12:03:46', kind: 'evict', slot: 'pop-note-Cs4', source: 'tap', gainDb: null, fadeMs: 12 })).toBe('12:03:46 вытеснена нота C#4 (тап), затухание 12 мс');
    expect(eventText({ t: 0, clock: '12:03:47', kind: 'skip', slot: 'pop-rare-spark', source: 'spark', gainDb: null })).toBe('12:03:47 заглушена в лаборатории: искра ★ (искра)');
  });

  it('группы источников: искра и арпеджио — одна группа', () => {
    expect(groupOf('spark')).toBe('sparkArp');
    expect(groupOf('arp')).toBe('sparkArp');
    expect(groupOf('motif')).toBe('motif');
  });
});

describe('отличия, отметка, отчёт, config', () => {
  const game = gameSettings(config.audio);
  const changed: LabSettings = { ...game, music: false, highpass: { on: true, hz: 150 }, catcher: { ...game.catcher, mode: 'cut', hz: 125 } };

  it('настройки игры — из config.json', () => {
    expect(game.highpass.hz).toBe(config.audio.musicFilter.highpassHz);
    expect(game.lowShelf.gainDb).toBe(config.audio.musicFilter.lowShelfGainDb);
    expect(game.limiter.thresholdDb).toBe(config.audio.limiter.thresholdDb);
    expect(game.tapGainDb).toBe(config.audio.melody.gainDb);
    expect(game.maxVoices).toBe(config.audio.maxVoices);
    expect(game.fadeMs).toBe(config.audio.evictFadeMs);
    expect(game.musicVolume).toBe(config.audio.musicGain * 100);
    expect(diffSettings(game, game)).toEqual([]);
  });

  it('отличия называют орган, значение и значение игры', () => {
    const diff = diffSettings(changed, game);
    expect(diff.map((d) => d.label)).toEqual(['Музыка', 'Срез баса (high-pass)', 'Ловец частоты']);
    expect(diff[1]).toEqual({ label: 'Срез баса (high-pass)', value: '150 Гц', game: `${config.audio.musicFilter.highpassHz} Гц` });
  });

  const bands = new Array<number>(SPECTRUM_BANDS).fill(0);
  bands[bandOfHz(120)] = 230;
  const state: GameState = {
    type: 'state',
    id: 'abc123',
    t: 83_000,
    spectrum: bands,
    peakDb: -6.2,
    rmsDb: -21.4,
    overs: 0,
    clicks: 3,
    lastOverT: null,
    lastClickT: 82_000,
    clickDetector: 'ok',
    sampleRate: SR,
    baseLatencyMs: 10.7,
    outputLatencyMs: 42.1,
    contextState: 'running',
    latency: 'interactive',
    playout: null,
    fps: 59.8,
    longFrames: 2,
    bodies: 5,
    particles: 120,
    voices: 4,
    evictions: 7,
    track: 'moon-dust',
    events: Array.from({ length: 12 }, (_, i) => ({ t: i, clock: `12:00:${String(i).padStart(2, '0')}`, kind: 'play' as const, slot: 'pop-note-C5', source: 'tap' as const, gainDb: -20.7 })),
    applied: changed,
  };
  const mark: LabMark = { n: 1, clock: '12:01:23', state, settings: changed, device: 'Android · Chrome 131', userAgent: 'UA', trackName: 'Лунная пыль', catcherHz: 125 };

  it('отметка: время, трек, отличия, 8 последних звуков, пики, счётчики, fps, задержки, устройство', () => {
    const text = formatMark(mark, game);
    expect(text).toContain('Отметка 1 — 12:01:23, от старта игры 01:23');
    expect(text).toContain('Трек: Лунная пыль');
    expect(text).toContain('Музыка: ВЫКЛ (в игре ВКЛ)');
    expect(text).toContain('Пики спектра: ');
    expect(text).toMatch(/Пики спектра: 1\d\d Гц/);
    expect(text).toContain('щелчки: 3');
    expect(text).toContain('fps 60, длинные кадры: 2');
    expect(text).toContain('задержка 10,7 мс / 42,1 мс');
    expect(text).toContain('Устройство: Android · Chrome 131');
    expect(text.split('\n').filter((l) => l.startsWith('  12:00:'))).toHaveLength(8);
  });

  it('щелчки по http — честное «недоступно»', () => {
    expect(formatMark({ ...mark, state: { ...state, clickDetector: 'http' } }, game)).toContain('щелчки: недоступно по http');
  });

  it('отчёт: устройство, настройки, отличия, все отметки', () => {
    const text = formatReport({ marks: [mark, { ...mark, n: 2 }], game, settings: changed, device: 'Android · Chrome 131', latency: 'interactive' });
    expect(text).toContain('Устройство: Android · Chrome 131, буфер interactive');
    expect(text).toContain('  Срез баса (high-pass): 150 Гц (в игре');
    expect(text).toContain('Отметок «ТРЕСК ТУТ»: 2');
    expect(text).toContain('Отметка 2 —');
  });

  it('секция для config.json — валидный JSON с ключами audio', () => {
    const json = JSON.parse(configSnippet({ ...changed, limiter: { ...changed.limiter, on: false } }, 'balanced')) as { audio: Record<string, unknown> };
    expect(json.audio).toMatchObject({ maxVoices: game.maxVoices, evictFadeMs: game.fadeMs, latencyHint: 'balanced', musicGain: config.audio.musicGain });
    expect(json.audio.musicFilter).toEqual({ highpassHz: 150, lowShelfHz: game.lowShelf.hz, lowShelfGainDb: game.lowShelf.gainDb });
    expect(json.audio.limiter).toEqual(config.audio.limiter);
    expect(json.audio._выключено).toEqual(['limiter']);
  });
});
