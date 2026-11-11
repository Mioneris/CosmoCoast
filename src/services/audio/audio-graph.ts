// Граф обработки звука (STYLE «Звук» → «Обработка на выходе»): музыкальная шина → high-pass → low-shelf →
// мастер музыки; общий выход (музыка и эффекты) → мягкий лимитер → destination. Чистая фабрика: принимает
// контекст, не знает про Phaser, поэтому тестируется на заглушке.
import type { Config } from '../../data/types';

const HIGHPASS_Q = Math.SQRT1_2;

export interface AudioGraph {
  /** Вход музыкальной шины (после musicGain). */
  readonly musicInput: GainNode;
  /** Мастер музыки: сюда пишется тишина (mute). */
  readonly musicMaster: GainNode;
  /** Общий выход: сюда подключаются музыка и эффекты; дальше лимитер и destination. */
  readonly output: DynamicsCompressorNode;
  readonly highpass: BiquadFilterNode;
  readonly lowShelf: BiquadFilterNode;
}

export interface AudioGraphDebug {
  readonly highpass: { readonly type: string; readonly frequency: number; readonly q: number };
  readonly lowShelf: { readonly type: string; readonly frequency: number; readonly gainDb: number };
  readonly limiter: { readonly thresholdDb: number; readonly kneeDb: number; readonly ratio: number; readonly attackSec: number; readonly releaseSec: number };
}

export function buildAudioGraph(context: BaseAudioContext, config: Pick<Config['audio'], 'musicGain' | 'musicFilter' | 'limiter'>): AudioGraph {
  const { musicFilter: filter, limiter } = config;
  const musicInput = context.createGain();
  musicInput.gain.value = config.musicGain;
  const highpass = context.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = filter.highpassHz;
  highpass.Q.value = HIGHPASS_Q;
  const lowShelf = context.createBiquadFilter();
  lowShelf.type = 'lowshelf';
  lowShelf.frequency.value = filter.lowShelfHz;
  lowShelf.gain.value = filter.lowShelfGainDb;
  const musicMaster = context.createGain();
  const output = context.createDynamicsCompressor();
  output.threshold.value = limiter.thresholdDb;
  output.knee.value = limiter.kneeDb;
  output.ratio.value = limiter.ratio;
  output.attack.value = limiter.attackMs / 1000;
  output.release.value = limiter.releaseMs / 1000;
  musicInput.connect(highpass);
  highpass.connect(lowShelf);
  lowShelf.connect(musicMaster);
  musicMaster.connect(output);
  output.connect(context.destination);
  return { musicInput, musicMaster, output, highpass, lowShelf };
}

export function describeGraph(graph: AudioGraph): AudioGraphDebug {
  const { highpass, lowShelf, output } = graph;
  return {
    highpass: { type: highpass.type, frequency: highpass.frequency.value, q: highpass.Q.value },
    lowShelf: { type: lowShelf.type, frequency: lowShelf.frequency.value, gainDb: lowShelf.gain.value },
    limiter: { thresholdDb: output.threshold.value, kneeDb: output.knee.value, ratio: output.ratio.value, attackSec: output.attack.value, releaseSec: output.release.value },
  };
}
