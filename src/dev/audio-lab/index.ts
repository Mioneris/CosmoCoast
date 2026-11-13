// Аудио-лаборатория, игровая сторона (Ф23, только dev, ?lab=1): связь с панелью /audio-lab/ через канал Vite
// dev-сервера, применение команд к графу и адаптеру звука, телеметрия TELEMETRY_HZ. main.ts грузит модуль
// динамически под import.meta.env.DEV, поэтому в продакшн-сборку он не попадает.
import Phaser from 'phaser';
import type { Config, LatencyHint, MusicTrack } from '../../data/types';
import type { PerfStats } from '../../game/perf-stats';
import type { AudioLabAccess, GameAudio } from '../../services/audio/game-audio';
import { NOTE_SLOTS, sourceOfSlot, type SoundSlot, type SoundSource } from '../../services/ports';
import { LabGraph, type LabGraphDebug } from './lab-graph';
import {
  EVENTS_IN_STATE,
  FFT_SIZE,
  LAB_EVENTS,
  LONG_FRAME_MS,
  TELEMETRY_HZ,
  buildBands,
  clockText,
  deviceName,
  gameSettings,
  groupOf,
  toDb,
  type ClickDetectorState,
  type GameHello,
  type GameState,
  type LabCommand,
  type LabEvent,
  type LabSettings,
} from './protocol';

export interface AudioLabDeps {
  readonly audio: GameAudio;
  readonly labTrack: (id: string) => void;
  readonly gameTrack: () => string | null;
  readonly config: Config['audio'];
  readonly tracks: readonly MusicTrack[];
  readonly game: Phaser.Game;
  readonly stats: PerfStats;
  readonly latency: LatencyHint;
}

export interface AudioLabDebug {
  readonly id: string;
  readonly connected: boolean;
  readonly sent: number;
  readonly applied: LabSettings | null;
  readonly graph: LabGraphDebug | null;
  readonly clickDetector: ClickDetectorState;
}

const HELLO_EVERY_MS = 3000;
const TICK_CHECK_MS = 10;
const TICK_SLACK_MS = 6;

/** Запуск: ждёт подключения звука (attach на READY) и выходит на связь. Возвращает dev-хук состояния. */
export function startAudioLab(deps: AudioLabDeps): { debug: () => AudioLabDebug } {
  const lab = new AudioLab(deps);
  return { debug: () => lab.debug() };
}

class AudioLab {
  private readonly id = Math.random().toString(36).slice(2, 8);
  private readonly started = performance.now();
  private readonly game: LabSettings;
  private access: AudioLabAccess | null = null;
  private graph: LabGraph | null = null;
  private applied: LabSettings | null = null;
  private appliedTrack: string | null = null;
  private readonly events: LabEvent[] = [];
  private detector: ClickDetectorState = 'starting';
  private worklet: AudioWorkletNode | null = null;
  private overs = 0;
  private clicks = 0;
  private lastOverT: number | null = null;
  private lastClickT: number | null = null;
  private longFrames = 0;
  private sent = 0;
  private readonly bins = new Uint8Array(FFT_SIZE / 2);
  private readonly wave = new Float32Array(FFT_SIZE);
  private readonly hot = import.meta.hot;

  constructor(private readonly deps: AudioLabDeps) {
    this.game = gameSettings(deps.config);
    deps.game.events.on(Phaser.Core.Events.PRE_STEP, (_time: number, delta: number) => {
      if (delta > LONG_FRAME_MS) this.longFrames += 1;
    });
    this.hot?.on(LAB_EVENTS.command, (command: LabCommand) => this.onCommand(command));
    this.sendHello();
    window.setInterval(() => this.sendHello(), HELLO_EVERY_MS);
    // частая проверка вместо интервала 1/15 с: на занятом главном потоке (кадр 40–60 мс) интервал растягивается вдвое
    // расписание по сетке 1/15 с: опоздавший тик не сдвигает следующие, средняя частота держится
    const period = 1000 / TELEMETRY_HZ;
    let nextMs = performance.now();
    window.setInterval(() => {
      const now = performance.now();
      if (now < nextMs - TICK_SLACK_MS) return;
      nextMs = Math.max(nextMs + period, now - period);
      this.tick();
    }, TICK_CHECK_MS);
  }

  debug(): AudioLabDebug {
    return { id: this.id, connected: this.hot !== undefined, sent: this.sent, applied: this.applied, graph: this.graph?.debug() ?? null, clickDetector: this.detector };
  }

  private now(): number {
    return performance.now() - this.started;
  }

  private sendHello(): void {
    const hello: GameHello = {
      type: 'hello',
      id: this.id,
      device: deviceName(navigator.userAgent),
      userAgent: navigator.userAgent,
      latency: this.deps.latency,
      game: this.game,
      tracks: this.deps.tracks.map((t) => ({ id: t.id, name: t.name.ru })),
      gameTrack: this.deps.gameTrack(),
    };
    this.hot?.send(LAB_EVENTS.game, hello);
  }

  /** Звук подключается на READY: граф лаборатории строится, как только он есть. */
  private ensureGraph(): boolean {
    if (this.graph) return true;
    const access = this.deps.audio.labAccess();
    if (!access) return false;
    this.access = access;
    this.graph = new LabGraph(access.context, access.graph, access.manager.masterVolumeNode);
    access.setHook({
      beforePlay: (slot, source) => this.beforePlay(slot, source),
      played: (slot, source, gainDb) => this.pushEvent({ kind: 'play', slot, source, gainDb: gainDb ?? this.slotGainDb(slot) }),
      retired: (entry) => {
        if (entry.reason === 'evict') this.pushEvent({ kind: 'evict', slot: entry.slot, source: sourceOfSlot(entry.slot as SoundSlot), gainDb: null, fadeMs: entry.kind === 'fade' ? entry.fadeMs : 0 });
      },
    });
    void this.startDetector(access.context);
    if (this.applied) this.applySettings(this.applied);
    return true;
  }

  private beforePlay(slot: SoundSlot, source: SoundSource): { play: boolean; gainDb?: number } {
    const s = this.applied;
    if (!s) return { play: true };
    if (!s.sources[groupOf(source)]) {
      this.pushEvent({ kind: 'skip', slot, source, gainDb: null });
      return { play: false };
    }
    // громкость нот тапа из панели; мотив и арпеджио — со своей громкостью игры
    if (source === 'tap' && (NOTE_SLOTS as readonly string[]).includes(slot) && s.tapGainDb !== this.game.tapGainDb) return { play: true, gainDb: s.tapGainDb };
    return { play: true };
  }

  private slotGainDb(slot: string): number | null {
    if ((NOTE_SLOTS as readonly string[]).includes(slot)) return this.applied?.tapGainDb ?? this.deps.config.melody.gainDb;
    return this.deps.config.slotGainDb[slot] ?? null;
  }

  private pushEvent(e: Omit<LabEvent, 't' | 'clock'>): void {
    this.events.push({ ...e, t: Math.round(this.now()), clock: clockText(new Date()) });
    if (this.events.length > EVENTS_IN_STATE) this.events.shift();
  }

  private async startDetector(context: AudioContext): Promise<void> {
    if (!window.isSecureContext) {
      this.detector = 'http';
      return;
    }
    if (!context.audioWorklet) {
      this.detector = 'unsupported';
      return;
    }
    try {
      await context.audioWorklet.addModule(new URL('./click-worklet.ts', import.meta.url).href);
      const node = new AudioWorkletNode(context, 'cosmo-click-detector', { numberOfInputs: 1, numberOfOutputs: 0 });
      node.port.onmessage = (event: MessageEvent<{ clicks: number; overs: number }>) => {
        const t = Math.round(this.now());
        if (event.data.clicks > 0) {
          this.clicks += event.data.clicks;
          this.lastClickT = t;
        }
        if (event.data.overs > 0) {
          this.overs += event.data.overs;
          this.lastOverT = t;
        }
      };
      this.graph?.tap.connect(node);
      this.worklet = node;
      if (this.applied) node.port.postMessage({ sensitivity: this.applied.clickSensitivity });
      this.detector = 'ok';
    } catch {
      this.detector = 'error';
    }
  }

  private onCommand(command: LabCommand): void {
    switch (command.type) {
      case 'apply':
        this.applySettings(command.settings);
        return;
      case 'resetCounters':
        this.clicks = 0;
        this.overs = 0;
        this.lastClickT = null;
        this.lastOverT = null;
        this.longFrames = 0;
        return;
      case 'reload': {
        const url = new URL(window.location.href);
        url.searchParams.set('latency', command.latency);
        window.location.replace(url.toString());
        return;
      }
      default:
        return;
    }
  }

  private applySettings(s: LabSettings): void {
    this.applied = s;
    if (!this.ensureGraph() || !this.graph || !this.access) return;
    this.graph.apply(s, this.deps.config.sfxGain);
    this.access.setMaxVoices(s.maxVoices);
    this.access.setFadeMs(s.fadeMs);
    this.worklet?.port.postMessage({ sensitivity: s.clickSensitivity });
    const track = s.track ?? this.deps.gameTrack();
    if (track !== null && track !== this.appliedTrack) {
      this.appliedTrack = track;
      this.deps.labTrack(track);
    }
  }

  private tick(): void {
    if (!this.ensureGraph() || !this.graph || !this.access) return;
    const { context } = this.access;
    const analyser = this.graph.analyser;
    analyser.getByteFrequencyData(this.bins);
    analyser.getFloatTimeDomainData(this.wave);
    let peak = 0;
    let sum = 0;
    for (const x of this.wave) {
      const a = Math.abs(x);
      if (a > peak) peak = a;
      sum += x * x;
    }
    const limits = this.access.limits();
    const state: GameState = {
      type: 'state',
      id: this.id,
      t: Math.round(this.now()),
      spectrum: buildBands(this.bins, context.sampleRate),
      peakDb: round1(toDb(peak)),
      rmsDb: round1(toDb(Math.sqrt(sum / Math.max(1, this.wave.length)))),
      overs: this.overs,
      clicks: this.clicks,
      lastOverT: this.lastOverT,
      lastClickT: this.lastClickT,
      clickDetector: this.detector,
      sampleRate: context.sampleRate,
      baseLatencyMs: msOrNull(context.baseLatency),
      outputLatencyMs: msOrNull(context.outputLatency),
      contextState: context.state,
      latency: this.deps.latency,
      playout: playoutStats(context),
      fps: round1(this.deps.game.loop.actualFps),
      longFrames: this.longFrames,
      bodies: this.deps.stats.bodies,
      particles: this.deps.stats.particles,
      voices: limits.voices,
      evictions: limits.evictions,
      track: this.appliedTrack ?? this.deps.gameTrack(),
      events: [...this.events],
      applied: this.applied,
    };
    this.hot?.send(LAB_EVENTS.game, state);
    this.sent += 1;
  }
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const msOrNull = (sec: number | undefined): number | null => (typeof sec === 'number' && Number.isFinite(sec) ? round1(sec * 1000) : null);

/** context.playoutStats (Chrome): числовые поля как есть; нет — null. */
function playoutStats(context: AudioContext): Record<string, number> | null {
  const stats = (context as unknown as { playoutStats?: Record<string, unknown> }).playoutStats;
  if (!stats) return null;
  const out: Record<string, number> = {};
  for (const key of ['fallbackFramesEvents', 'fallbackFramesDuration', 'totalFramesDuration', 'averageLatency', 'minimumLatency', 'maximumLatency']) {
    const v = stats[key];
    if (typeof v === 'number') out[key] = round1(v);
  }
  return Object.keys(out).length > 0 ? out : null;
}
