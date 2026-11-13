// AudioWorklet детектора щелчков (Ф23, dev): считает щелчки и перегрузы на выходе после лимитера и раз в
// ≈ 1/30 с отдаёт суммы в порт. Звук не меняет (выходов нет). Грузится только при ?lab=1 в защищённом контексте.
import { ClickDetector } from './click-detector';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const REPORT_EVERY_SEC = 1 / 30;

class ClickProcessor extends AudioWorkletProcessor {
  private readonly detector = new ClickDetector();
  private clicks = 0;
  private overs = 0;
  private peak = 0;
  private frames = 0;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<{ sensitivity?: number }>) => {
      if (typeof event.data.sensitivity === 'number') this.detector.sensitivity = event.data.sensitivity;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    if (channels && channels.length > 0) {
      const r = this.detector.process(channels);
      this.clicks += r.clicks;
      this.overs += r.overs;
      if (r.peak > this.peak) this.peak = r.peak;
      this.frames += channels[0]?.length ?? 0;
    }
    if (this.frames >= sampleRate * REPORT_EVERY_SEC) {
      this.port.postMessage({ clicks: this.clicks, overs: this.overs, peak: this.peak });
      this.clicks = 0;
      this.overs = 0;
      this.peak = 0;
      this.frames = 0;
    }
    return true;
  }
}

registerProcessor('cosmo-click-detector', ClickProcessor);
