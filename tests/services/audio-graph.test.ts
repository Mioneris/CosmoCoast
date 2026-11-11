// Фабрика графа звука на заглушке AudioContext: порядок узлов и числа из config.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { buildAudioGraph, describeGraph } from '../../src/services/audio/audio-graph';

class FakeParam {
  value = 0;
}
class FakeNode {
  readonly targets: FakeNode[] = [];
  constructor(readonly kind: string) {}
  connect(node: FakeNode): FakeNode {
    this.targets.push(node);
    return node;
  }
}
class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
  constructor() {
    super('gain');
  }
}
class FakeBiquad extends FakeNode {
  type = '';
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  readonly gain = new FakeParam();
  constructor() {
    super('biquad');
  }
}
class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  constructor() {
    super('compressor');
  }
}
class FakeContext {
  readonly destination = new FakeNode('destination');
  createGain = (): FakeGain => new FakeGain();
  createBiquadFilter = (): FakeBiquad => new FakeBiquad();
  createDynamicsCompressor = (): FakeCompressor => new FakeCompressor();
}

describe('buildAudioGraph', () => {
  const ctx = new FakeContext();
  const graph = buildAudioGraph(ctx as unknown as BaseAudioContext, config.audio);
  const node = (n: unknown): FakeNode => n as FakeNode;

  it('цепочка: шина → highpass → lowshelf → мастер музыки → лимитер → destination', () => {
    const chain = [graph.musicInput, graph.highpass, graph.lowShelf, graph.musicMaster, graph.output, ctx.destination].map(node);
    for (let i = 0; i < chain.length - 1; i++) expect(chain[i]?.targets).toEqual([chain[i + 1]]);
  });

  it('числа берутся из config', () => {
    const { musicFilter: f, limiter: l } = config.audio;
    expect(graph.musicInput.gain.value).toBe(config.audio.musicGain);
    expect(describeGraph(graph)).toEqual({
      highpass: { type: 'highpass', frequency: f.highpassHz, q: Math.SQRT1_2 },
      lowShelf: { type: 'lowshelf', frequency: f.lowShelfHz, gainDb: f.lowShelfGainDb },
      limiter: { thresholdDb: l.thresholdDb, kneeDb: l.kneeDb, ratio: l.ratio, attackSec: l.attackMs / 1000, releaseSec: l.releaseMs / 1000 },
    });
  });
});
