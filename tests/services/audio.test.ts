// Модели адаптера звука без браузера: причины тишины, лимит голосов, выбор формата, громкость слота, музыка.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { config, musicFile } from '../../src/data';
import { MUSIC_URLS, SFX_URLS } from '../../src/services/audio/audio-files';
import { MusicMixer, loopGain, type MixerAction } from '../../src/services/audio/music-mixer';
import { indexAudioUrls, pickSfxFormat, slotVolume } from '../../src/services/audio/sfx-format';
import { FADE_STOP_MARGIN_MS, beginRetire, retirePlan, type VoiceState } from '../../src/services/audio/voice-fade';
import { VoicePool } from '../../src/services/audio/voice-pool';
import { createAudioContext } from '../../src/services/audio/audio-context';
import { VolumeController, type MuteCause } from '../../src/services/audio/volume-controller';
import { SOUND_SLOTS } from '../../src/services/ports';

describe('VolumeController: причины тишины', () => {
  const setup = (): { vc: VolumeController; log: boolean[] } => {
    const log: boolean[] = [];
    return { vc: new VolumeController((silent) => log.push(silent)), log };
  };

  it('без причин звук есть; любая причина глушит', () => {
    const causes: MuteCause[] = ['player', 'platformAudio', 'platform', 'pause', 'ad', 'hidden'];
    for (const cause of causes) {
      const { vc, log } = setup();
      expect(vc.silent).toBe(false);
      vc.set(cause, true);
      expect(vc.silent, cause).toBe(true);
      vc.set(cause, false);
      expect(vc.silent, cause).toBe(false);
      expect(log).toEqual([true, false]);
    }
  });

  it('звук возвращается, только когда сняты все причины', () => {
    const { vc, log } = setup();
    vc.set('player', true);
    vc.set('ad', true);
    vc.set('hidden', true);
    vc.set('ad', false);
    vc.set('hidden', false);
    expect(vc.silent).toBe(true);
    expect(vc.list()).toEqual(['player']);
    vc.set('player', false);
    expect(vc.silent).toBe(false);
    expect(log).toEqual([true, false]);
  });

  it('кнопка звука снимает только свою причину: платформа остаётся', () => {
    const { vc } = setup();
    vc.set('platformAudio', true);
    vc.set('player', true);
    vc.set('player', false);
    expect(vc.silent).toBe(true);
  });

  it('повторная постановка и снятие чужой причины ничего не меняют', () => {
    const { vc, log } = setup();
    vc.set('pause', true);
    vc.set('pause', true);
    vc.set('ad', false);
    expect(log).toEqual([true]);
  });
});

describe('VoicePool: лимит голосов', () => {
  it('не больше audio.maxVoices: старейший вытесняется', () => {
    const pool = new VoicePool<number>(config.audio.maxVoices);
    const evicted: number[] = [];
    for (let i = 1; i <= config.audio.maxVoices + 3; i++) evicted.push(...pool.add(i));
    expect(pool.size).toBe(config.audio.maxVoices);
    expect(evicted).toEqual([1, 2, 3]);
  });

  it('доигравший голос освобождает место; drain снимает все', () => {
    const pool = new VoicePool<string>(2);
    pool.add('a');
    pool.add('b');
    pool.remove('a');
    expect(pool.add('c')).toEqual([]);
    expect(pool.drain()).toEqual(['b', 'c']);
    expect(pool.size).toBe(0);
  });
});

describe('формат и громкость эффектов', () => {
  it('OGG, если браузер его играет, иначе MP3', () => {
    expect(pickSfxFormat(() => 'probably')).toBe('ogg');
    expect(pickSfxFormat(() => 'maybe')).toBe('ogg');
    expect(pickSfxFormat(() => '')).toBe('mp3');
    expect(pickSfxFormat((mime) => (mime.includes('ogg') ? '' : 'probably'))).toBe('mp3');
  });

  it('громкость слота = 10^(дБ/20) × sfxGain', () => {
    expect(slotVolume('ui-tap', {}, 1)).toBe(1);
    expect(slotVolume('hyperjump', { hyperjump: -6 }, 1)).toBeCloseTo(0.501, 3);
    expect(slotVolume('hyperjump', { hyperjump: -20 }, 0.5)).toBeCloseTo(0.05, 5);
    expect(slotVolume('pop-star', { 'pop-star': 6 }, 1)).toBeCloseTo(1.995, 3);
  });

  it('адреса индексируются по имени файла и расширению', () => {
    const index = indexAudioUrls({ '../a/sfx/ui-tap.ogg': '/x/ui-tap-abc.ogg', '../a/sfx/ui-tap.mp3': '/x/ui-tap-def.mp3' });
    expect(index.get('ui-tap')).toEqual({ ogg: '/x/ui-tap-abc.ogg', mp3: '/x/ui-tap-def.mp3' });
  });

  it('у каждого слота есть файл OGG и MP3, у каждого трека — MP3', () => {
    for (const slot of SOUND_SLOTS) {
      expect(SFX_URLS.get(slot)?.ogg, slot).toBeTruthy();
      expect(SFX_URLS.get(slot)?.mp3, slot).toBeTruthy();
    }
    expect(SFX_URLS.size).toBe(SOUND_SLOTS.length);
    expect(SOUND_SLOTS).toHaveLength(31);
    expect(SFX_URLS.has('ui-new-card')).toBe(false);
    for (const track of musicFile.tracks) expect(MUSIC_URLS.get(track.id)?.mp3, track.id).toBeTruthy();
  });
});

describe('MusicMixer', () => {
  const timing = { crossfadeMs: config.audio.musicCrossfadeMs, previewMs: config.audio.musicPreviewMs };
  const mixer = (): MusicMixer => new MusicMixer(timing, (id) => (id === 'p' ? 36 : 0));
  const loads = (actions: MixerAction[]): string[] => actions.filter((a) => a.type === 'load').map((a) => (a.type === 'load' ? `${a.deck}:${a.trackId}@${a.startSec}` : ''));
  /** Готовность всех загружаемых дек + время. */
  const settle = (m: MusicMixer, ms: number): MixerAction[] => {
    for (const deck of [0, 1] as const) {
      const track = m.track(deck);
      if (track) m.onReady(deck, track);
    }
    const out: MixerAction[] = [];
    for (let t = 0; t < ms; t += 100) out.push(...m.tick(100));
    return out;
  };

  it('первый трек грузится на деку и нарастает за musicCrossfadeMs после готовности', () => {
    const m = mixer();
    expect(loads(m.setCurrent('a'))).toEqual(['0:a@0']);
    m.tick(500);
    expect(m.level(0)).toBe(0);
    m.onReady(0, 'a');
    m.tick(timing.crossfadeMs / 2);
    expect(m.level(0)).toBeCloseTo(0.5);
    m.tick(timing.crossfadeMs);
    expect(m.level(0)).toBe(1);
  });

  it('смена трека — кроссфейд: прежний звучит, пока новый грузится, затем дека освобождается', () => {
    const m = mixer();
    m.setCurrent('a');
    settle(m, 2000);
    expect(loads(m.setCurrent('b'))).toEqual(['1:b@0']);
    m.tick(1000);
    expect([m.level(0), m.level(1)]).toEqual([1, 0]);
    m.onReady(1, 'b');
    m.tick(timing.crossfadeMs / 2);
    expect(m.level(0)).toBeCloseTo(0.5);
    expect(m.level(1)).toBeCloseTo(0.5);
    const actions = m.tick(timing.crossfadeMs);
    expect(actions).toEqual([{ type: 'release', deck: 0 }]);
    expect([m.track(0), m.track(1)]).toEqual([null, 'b']);
  });

  it('10 переключений подряд занимают те же две деки, после затухания звучит только последний', () => {
    const m = mixer();
    m.setCurrent('t0');
    settle(m, 2000);
    for (let i = 1; i <= 10; i++) {
      for (const a of m.setCurrent(`t${i}`)) expect([0, 1]).toContain(a.deck);
      settle(m, 300);
    }
    settle(m, 4000);
    const tracks = [m.track(0), m.track(1)];
    expect(tracks.filter((tr) => tr !== null)).toEqual(['t10']);
  });

  it('превью: с места previewStartSec, состояние loading → playing, через musicPreviewMs возврат к текущему', () => {
    const m = mixer();
    m.setCurrent('a');
    settle(m, 2000);
    expect(loads(m.startPreview('p'))).toEqual(['1:p@36']);
    expect(m.previewStatus()).toEqual({ trackId: 'p', state: 'loading' });
    m.tick(5000);
    expect(m.level(0)).toBe(1);
    m.onReady(1, 'p');
    expect(m.previewStatus().state).toBe('playing');
    settle(m, timing.previewMs - 100);
    expect(m.previewStatus().trackId).toBe('p');
    expect([m.level(0), m.level(1)]).toEqual([0, 1]);
    expect(m.track(0)).toBe('a');
    expect(m.shouldPlay(0)).toBe(false);
    const back = settle(m, 200);
    expect(loads(back)).toEqual([]);
    expect(m.previewStatus().state).toBe('idle');
    settle(m, timing.crossfadeMs + 200);
    expect([m.track(0), m.track(1)]).toEqual(['a', null]);
    expect(m.level(0)).toBe(1);
  });

  it('превью по времени звука: кадры с обрезанным dt не продлевают его, конец — когда сыграно previewMs', () => {
    const m = mixer();
    m.setCurrent('a');
    settle(m, 2000);
    m.startPreview('p');
    m.tick(5000);
    m.onReady(1, 'p');
    // кадры по 50 мс, а звук прошёл за них по 120 мс
    for (let played = 0; played < timing.previewMs - 120; played += 120) m.tick(50, played);
    expect(m.previewStatus().state).toBe('playing');
    m.tick(50, timing.previewMs - 1);
    expect(m.previewStatus().state).toBe('playing');
    m.tick(50, timing.previewMs);
    expect(m.previewStatus().state).toBe('idle');
  });

  it('ошибка сети при превью: тихий возврат к прежнему фону', () => {
    const m = mixer();
    m.setCurrent('a');
    settle(m, 2000);
    m.startPreview('p');
    m.tick(1000);
    expect(m.onError(1, 'p')).toEqual([{ type: 'release', deck: 1 }]);
    expect(m.previewStatus().state).toBe('idle');
    m.tick(1000);
    expect(m.level(0)).toBe(1);
  });

  it('повторный тап останавливает превью; купленный во время превью трек играет дальше без перезапуска', () => {
    const m = mixer();
    m.setCurrent('a');
    settle(m, 2000);
    m.startPreview('p');
    settle(m, 3000);
    expect(m.stopPreview()).toEqual([]);
    settle(m, 3000);
    expect([m.track(0), m.track(1)]).toEqual(['a', null]);

    m.startPreview('p');
    settle(m, 3000);
    expect(loads(m.setCurrent('p'))).toEqual([]);
    expect(m.previewStatus().state).toBe('idle');
    settle(m, timing.previewMs + 3000);
    expect([m.track(0), m.track(1)]).toEqual([null, 'p']);
    expect(m.level(1)).toBe(1);
  });

  it('второе превью занимает деку первого, текущий трек остаётся на своей', () => {
    const m = mixer();
    m.setCurrent('a');
    settle(m, 2000);
    m.startPreview('p');
    settle(m, 3000);
    const actions = m.startPreview('q');
    expect(actions).toEqual([{ type: 'release', deck: 1 }, { type: 'load', deck: 1, trackId: 'q', startSec: 0 }]);
    expect(m.track(0)).toBe('a');
  });

  it('плавный повтор: затухание к концу и нарастание с начала', () => {
    const fade = config.audio.musicLoopFadeMs / 1000;
    expect(loopGain(60, 120, fade)).toBe(1);
    expect(loopGain(120 - fade / 2, 120, fade)).toBeCloseTo(0.5);
    expect(loopGain(120, 120, fade)).toBe(0);
    expect(loopGain(fade / 2, 120, fade)).toBeCloseTo(0.5);
    expect(loopGain(10, Number.NaN, fade)).toBe(1);
  });
});

describe('синтеза звука в коде нет (Playgama 3.3.2)', () => {
  const SRC = resolve(import.meta.dirname, '../../src');
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
  const SYNTH = /createOscillator|OscillatorNode|createPeriodicWave|createBuffer\(|createScriptProcessor|AudioWorklet|createConstantSource|createWaveShaper/;

  // src/dev/audio-lab — dev-лаборатория Ф23 (в сборку не попадает): AudioWorklet там только меряет выход, звука не создаёт
  const LAB = join(SRC, 'dev', 'audio-lab');

  it('в src нет осцилляторов, генерации буферов и обработчиков сэмплов — только файлы', () => {
    const hits = files(SRC).filter((f) => !f.startsWith(LAB) && SYNTH.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

describe('Снятие голоса без щелчка (Ф23, audio.evictFadeMs)', () => {
  it('звучащий голос затухает за fadeMs, stop — после конца рампы', () => {
    const plan = retirePlan(10, 9.5, config.audio.evictFadeMs);
    expect(plan.kind).toBe('fade');
    if (plan.kind !== 'fade') return;
    expect(plan.endSec).toBeCloseTo(10 + config.audio.evictFadeMs / 1000, 9);
    expect(plan.stopAfterMs).toBeGreaterThan(config.audio.evictFadeMs);
    expect(plan.stopAfterMs).toBe(config.audio.evictFadeMs + FADE_STOP_MARGIN_MS);
  });

  it('голос с отложенным стартом ещё тих — останавливается сразу; fadeMs 0 — обрыв, как в 1.0.4', () => {
    expect(retirePlan(10, 10.2, 12)).toEqual({ kind: 'stop' });
    expect(retirePlan(10, 9, 0)).toEqual({ kind: 'stop' });
    expect(retirePlan(10, 10, 12).kind).toBe('fade');
  });

  it('голос не снимается дважды', () => {
    const voice: { state: VoiceState } = { state: 'playing' };
    expect(beginRetire(voice)).toBe(true);
    expect(voice.state).toBe('fading');
    expect(beginRetire(voice)).toBe(false);
    voice.state = 'done';
    expect(beginRetire(voice)).toBe(false);
  });

  it('VoicePool.setMax: лишние старейшие голоса отдаются на снятие, новый лимит держится', () => {
    const pool = new VoicePool<number>(6);
    for (let i = 1; i <= 6; i++) pool.add(i);
    expect(pool.setMax(4)).toEqual([1, 2]);
    expect(pool.limit).toBe(4);
    expect(pool.add(7)).toEqual([3]);
    expect(pool.setMax(0)).toEqual([4, 5, 6]);
    expect(pool.limit).toBe(1);
  });
});

describe('AudioContext с latencyHint (Ф23)', () => {
  let last: AudioContextOptions | undefined;
  class FakeContext {
    readonly options: AudioContextOptions | undefined;
    constructor(options?: AudioContextOptions) {
      this.options = options;
      last = options;
    }
  }

  it('создаётся с latencyHint из config; webkit-фолбэк; без Web Audio — undefined', () => {
    expect(createAudioContext(config.audio.latencyHint, { AudioContext: FakeContext })).toBeInstanceOf(FakeContext);
    expect(last).toEqual({ latencyHint: config.audio.latencyHint });
    expect(createAudioContext('playback', { webkitAudioContext: FakeContext })).toBeInstanceOf(FakeContext);
    expect(last).toEqual({ latencyHint: 'playback' });
    expect(createAudioContext('interactive', {})).toBeUndefined();
  });

  it('конструктор не принял опции — контекст без них, как раньше', () => {
    let calls = 0;
    class Picky {
      readonly n: number;
      constructor(options?: AudioContextOptions) {
        calls += 1;
        if (options) throw new TypeError('no options');
        this.n = calls;
      }
    }
    expect(createAudioContext('balanced', { AudioContext: Picky })).toBeInstanceOf(Picky);
    expect(calls).toBe(2);
  });

  it('config.audio: evictFadeMs и latencyHint заданы', () => {
    expect(config.audio.evictFadeMs).toBeGreaterThanOrEqual(0);
    expect(['interactive', 'balanced', 'playback']).toContain(config.audio.latencyHint);
  });
});
