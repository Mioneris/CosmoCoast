// Граф лаборатории (Ф23, только dev, ?lab=1): перекладывает цепочку audio-graph.ts так, чтобы каждый узел можно
// было обойти без щелчка, шины музыки и эффектов глушились отдельно, а на музыку, эффекты или весь выход вставлялся
// «ловец частоты». Без лаборатории граф игры не трогается.
//
//   musicInput → [high-pass] → [low-shelf] → musicMaster → шина музыки → ловец(музыка) ┐
//   эффекты Phaser (masterVolumeNode) → шина эффектов → ловец(эффекты) ─────────────────┴→ сумма → [лимитер] → ловец(всё) → destination
//                                                                                                                  └→ анализатор, детектор щелчков
// [узел] — ступень с обходом: вход → узел → «мокрый» gain и вход → «сухой» gain, переключение рампой SMOOTH_SEC.
import type { AudioGraph } from '../../services/audio/audio-graph';
import { ANALYSER_MAX_DB, ANALYSER_MIN_DB, FFT_SIZE, qForOctaves, type CatcherTarget, type LabSettings } from './protocol';

/** Сглаживание переключений, с (План Ф23: 20 мс). */
export const SMOOTH_SEC = 0.02;

interface Stage {
  readonly input: GainNode;
  readonly output: GainNode;
  readonly wet: GainNode;
  readonly dry: GainNode;
}

function stage(ctx: BaseAudioContext, node: AudioNode): Stage {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const wet = ctx.createGain();
  const dry = ctx.createGain();
  dry.gain.value = 0;
  input.connect(node);
  node.connect(wet);
  wet.connect(output);
  input.connect(dry);
  dry.connect(output);
  return { input, output, wet, dry };
}

export interface LabGraphDebug {
  readonly musicBus: number;
  readonly sfxBus: number;
  readonly musicInput: number;
  readonly bypass: { readonly highpass: boolean; readonly lowShelf: boolean; readonly limiter: boolean };
  readonly highpassHz: number;
  readonly lowShelf: { readonly hz: number; readonly gainDb: number };
  readonly limiter: { readonly thresholdDb: number; readonly kneeDb: number; readonly ratio: number; readonly attackSec: number; readonly releaseSec: number };
  /** Вставленный ловец: где, тип биквада, частота, Q, усиление; null — ловца нет. */
  readonly catcher: { readonly target: CatcherTarget; readonly type: string; readonly hz: number; readonly q: number; readonly gainDb: number } | null;
}

export class LabGraph {
  readonly analyser: AnalyserNode;
  /** Сюда подключается детектор щелчков (после лимитера и ловца «всё»). */
  readonly tap: GainNode;
  private readonly musicBus: GainNode;
  private readonly sfxBus: GainNode;
  private readonly hp: Stage;
  private readonly ls: Stage;
  private readonly lim: Stage;
  private readonly catchers: Readonly<Record<CatcherTarget, { stage: Stage; filter: BiquadFilterNode }>>;
  private settings: LabSettings | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly graph: AudioGraph,
    sfxOut: AudioNode,
  ) {
    const { musicInput, highpass, lowShelf, musicMaster, output } = graph;
    for (const node of [musicInput, highpass, lowShelf, musicMaster, output, sfxOut]) node.disconnect();
    this.hp = stage(ctx, highpass);
    this.ls = stage(ctx, lowShelf);
    this.lim = stage(ctx, output);
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    const catcher = (): { stage: Stage; filter: BiquadFilterNode } => {
      const filter = ctx.createBiquadFilter();
      const st = stage(ctx, filter);
      st.wet.gain.value = 0;
      st.dry.gain.value = 1;
      return { stage: st, filter };
    };
    this.catchers = { music: catcher(), sfx: catcher(), all: catcher() };
    const sum = ctx.createGain();
    this.tap = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = FFT_SIZE;
    this.analyser.minDecibels = ANALYSER_MIN_DB;
    this.analyser.maxDecibels = ANALYSER_MAX_DB;
    this.analyser.smoothingTimeConstant = 0.5;

    musicInput.connect(this.hp.input);
    this.hp.output.connect(this.ls.input);
    this.ls.output.connect(musicMaster);
    musicMaster.connect(this.musicBus);
    this.musicBus.connect(this.catchers.music.stage.input);
    this.catchers.music.stage.output.connect(sum);
    sfxOut.connect(this.sfxBus);
    this.sfxBus.connect(this.catchers.sfx.stage.input);
    this.catchers.sfx.stage.output.connect(sum);
    sum.connect(this.lim.input);
    this.lim.output.connect(this.catchers.all.stage.input);
    this.catchers.all.stage.output.connect(this.tap);
    this.tap.connect(ctx.destination);
    this.tap.connect(this.analyser);
  }

  /** Применить настройки панели: переключения и громкости — рампой SMOOTH_SEC, параметры узлов — сглаженно. */
  apply(s: LabSettings, gameSfxGain: number): void {
    const now = this.ctx.currentTime;
    const ramp = (param: AudioParam, value: number): void => {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(value, now + SMOOTH_SEC);
    };
    const smooth = (param: AudioParam, value: number): void => {
      if (Math.abs(param.value - value) < 1e-9) return;
      param.setTargetAtTime(value, now, SMOOTH_SEC / 3);
    };
    const bypass = (st: Stage, on: boolean): void => {
      ramp(st.wet.gain, on ? 1 : 0);
      ramp(st.dry.gain, on ? 0 : 1);
    };
    const { highpass, lowShelf, output } = this.graph;
    bypass(this.hp, s.highpass.on);
    bypass(this.ls, s.lowShelf.on);
    bypass(this.lim, s.limiter.on);
    smooth(highpass.frequency, s.highpass.hz);
    smooth(lowShelf.frequency, s.lowShelf.hz);
    smooth(lowShelf.gain, s.lowShelf.gainDb);
    output.threshold.value = s.limiter.thresholdDb;
    output.knee.value = s.limiter.kneeDb;
    output.ratio.value = s.limiter.ratio;
    output.attack.value = s.limiter.attackMs / 1000;
    output.release.value = s.limiter.releaseMs / 1000;
    ramp(this.musicBus.gain, s.music ? 1 : 0);
    // громкость музыки: 100 % = усиление 1 на входе шины (в игре audio.musicGain); эффекты — доля от audio.sfxGain
    ramp(this.graph.musicInput.gain, s.musicVolume / 100);
    ramp(this.sfxBus.gain, gameSfxGain > 0 ? s.sfxVolume / 100 / gameSfxGain : s.sfxVolume / 100);
    for (const target of ['music', 'sfx', 'all'] as const) {
      const { stage: st, filter } = this.catchers[target];
      const active = s.catcher.mode !== 'off' && s.catcher.target === target;
      if (active) {
        const type: BiquadFilterType = s.catcher.mode === 'band' ? 'bandpass' : 'peaking';
        if (filter.type !== type) filter.type = type;
        smooth(filter.frequency, s.catcher.hz);
        smooth(filter.Q, qForOctaves(s.catcher.widthOct));
        smooth(filter.gain, s.catcher.mode === 'cut' ? s.catcher.depthDb : 0);
      }
      ramp(st.wet.gain, active ? 1 : 0);
      ramp(st.dry.gain, active ? 0 : 1);
    }
    this.settings = s;
  }

  debug(): LabGraphDebug {
    const { highpass, lowShelf, output } = this.graph;
    const s = this.settings;
    const active = s && s.catcher.mode !== 'off' ? this.catchers[s.catcher.target].filter : null;
    return {
      musicBus: this.musicBus.gain.value,
      sfxBus: this.sfxBus.gain.value,
      musicInput: this.graph.musicInput.gain.value,
      bypass: { highpass: s ? !s.highpass.on : false, lowShelf: s ? !s.lowShelf.on : false, limiter: s ? !s.limiter.on : false },
      highpassHz: highpass.frequency.value,
      lowShelf: { hz: lowShelf.frequency.value, gainDb: lowShelf.gain.value },
      limiter: { thresholdDb: output.threshold.value, kneeDb: output.knee.value, ratio: output.ratio.value, attackSec: output.attack.value, releaseSec: output.release.value },
      catcher: active && s ? { target: s.catcher.target, type: active.type, hz: active.frequency.value, q: active.Q.value, gainDb: active.gain.value } : null,
    };
  }
}
