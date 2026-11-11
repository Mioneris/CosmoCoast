// Модель музыки без DOM (spec «Музыка»): две деки, одна звучит. Смена трека и превью — кроссфейд
// audio.musicCrossfadeMs: новая дека нарастает, только когда её файл готов играть, прежняя до этого
// звучит как была (ошибка сети = тихий возврат к прежнему фону). Превью живёт audio.musicPreviewMs
// с момента готовности, затем возврат к текущему треку; дека текущего трека на время превью не
// освобождается и продолжает с того же места. Дек всегда две: переключения не копят элементы.
import type { PreviewStatus } from '../ports';

export type DeckIndex = 0 | 1;

export type MixerAction =
  | { readonly type: 'load'; readonly deck: DeckIndex; readonly trackId: string; readonly startSec: number }
  | { readonly type: 'release'; readonly deck: DeckIndex };

export interface MixerTiming {
  readonly crossfadeMs: number;
  readonly previewMs: number;
}

interface Deck {
  track: string | null;
  level: number;
  ready: boolean;
}

const DECKS: readonly DeckIndex[] = [0, 1];

/** Громкость по месту в треке: плавный повтор — затухание к концу и нарастание с начала (audio.musicLoopFadeMs). */
export function loopGain(positionSec: number, durationSec: number, fadeSec: number): number {
  if (!Number.isFinite(durationSec) || !Number.isFinite(positionSec) || fadeSec <= 0 || durationSec <= fadeSec * 2) return 1;
  return Math.max(0, Math.min(1, positionSec / fadeSec, (durationSec - positionSec) / fadeSec));
}

export class MusicMixer {
  private readonly decks: [Deck, Deck] = [
    { track: null, level: 0, ready: false },
    { track: null, level: 0, ready: false },
  ];
  private current: string | null = null;
  private preview: { id: string; leftMs: number } | null = null;

  constructor(
    private readonly timing: MixerTiming,
    /** С какого места играет превью трека (previewStartSec, по умолчанию 0). */
    private readonly previewStartSec: (trackId: string) => number,
  ) {}

  /** Фоновый трек (поле music сейва). Купленный во время превью трек продолжает играть без перезапуска. */
  setCurrent(trackId: string | null): MixerAction[] {
    const before = this.current;
    this.current = trackId;
    if (this.preview) {
      if (this.preview.id !== trackId) return this.dropOrphans(before);
      this.preview = null;
    }
    return [...this.ensure(trackId, 0), ...this.dropOrphans(before)];
  }

  startPreview(trackId: string): MixerAction[] {
    if (this.preview?.id === trackId) return [];
    this.preview = { id: trackId, leftMs: this.timing.previewMs };
    return this.ensure(trackId, this.previewStartSec(trackId));
  }

  stopPreview(): MixerAction[] {
    if (!this.preview) return [];
    this.preview = null;
    return this.ensure(this.current, 0);
  }

  /** Файл деки готов играть с нужного места. */
  onReady(deck: DeckIndex, trackId: string): void {
    const d = this.decks[deck];
    if (d.track === trackId) d.ready = true;
  }

  /** Файл не загрузился: дека освобождается, превью снимается, звучит прежний фон. */
  onError(deck: DeckIndex, trackId: string): MixerAction[] {
    const d = this.decks[deck];
    if (d.track !== trackId) return [];
    const actions: MixerAction[] = [this.release(deck)];
    if (this.preview?.id === trackId) {
      this.preview = null;
      if (this.current !== trackId) actions.push(...this.ensure(this.current, 0));
    }
    return actions;
  }

  /**
   * Шаг времени: уровни дек, отсчёт превью, освобождение затихших дек. previewPlayedMs — сколько превью реально сыграно
   * по времени аудиоэлемента (Ф17б): конец превью по нему, а не по сумме dt кадров (на медленной машине dt обрезан).
   * null — звука нет (тишина, тесты): отсчёт по dt, как раньше.
   */
  tick(dtMs: number, previewPlayedMs: number | null = null): MixerAction[] {
    const dt = Math.max(0, dtMs);
    const actions: MixerAction[] = [];
    const wanted = this.wanted;
    const target = DECKS.find((i) => wanted !== null && this.decks[i].track === wanted);
    const targetReady = target !== undefined && this.decks[target].ready;
    const step = this.timing.crossfadeMs > 0 ? dt / this.timing.crossfadeMs : 1;
    for (const i of DECKS) {
      const d = this.decks[i];
      if (d.track === null) continue;
      // новая дека растёт, когда готова; прежняя держится, пока новая грузится, и уходит вместе с её ростом
      const up = i === target ? targetReady : target !== undefined && !targetReady && d.ready && d.level > 0;
      d.level = Math.max(0, Math.min(1, d.level + (up ? step : -step)));
      if (d.level === 0 && i !== target && !this.kept(d.track)) actions.push(this.release(i));
    }
    if (this.preview && targetReady) {
      if (previewPlayedMs !== null) this.preview.leftMs = this.timing.previewMs - previewPlayedMs;
      else this.preview.leftMs -= dt;
      if (this.preview.leftMs <= 0) actions.push(...this.stopPreview());
    }
    return actions;
  }

  /** Состояние превью без времени: elapsedMs добавляет адаптер звука (время знает только аудиоэлемент). */
  previewStatus(): Omit<PreviewStatus, 'elapsedMs'> {
    if (!this.preview) return { trackId: null, state: 'idle' };
    const id = this.preview.id;
    const ready = DECKS.some((i) => this.decks[i].track === id && this.decks[i].ready);
    return { trackId: id, state: ready ? 'playing' : 'loading' };
  }

  isReady(deck: DeckIndex, trackId: string): boolean {
    const d = this.decks[deck];
    return d.track === trackId && d.ready;
  }

  /** Что должно звучать сейчас: превью или фоновый трек. */
  get wanted(): string | null {
    return this.preview?.id ?? this.current;
  }

  get currentTrack(): string | null {
    return this.current;
  }

  level(deck: DeckIndex): number {
    return this.decks[deck].level;
  }

  track(deck: DeckIndex): string | null {
    return this.decks[deck].track;
  }

  /** Элемент деки должен играть: слышен или готов нарастать. Затихшая дека текущего трека стоит на паузе. */
  shouldPlay(deck: DeckIndex): boolean {
    const d = this.decks[deck];
    return d.track !== null && (d.level > 0 || (d.track === this.wanted && d.ready));
  }

  /** Дека текущего трека не освобождается, пока идёт превью: возврат продолжит с того же места. */
  private kept(track: string): boolean {
    return this.preview !== null && track === this.current;
  }

  /** Трек должен быть на деке: если его нет, занять свободную или самую тихую (не деку текущего трека). */
  private ensure(trackId: string | null, startSec: number): MixerAction[] {
    if (trackId === null || DECKS.some((i) => this.decks[i].track === trackId)) return [];
    const candidates = DECKS.filter((i) => this.decks[i].track === null || !this.kept(this.decks[i].track ?? ''));
    const pool = candidates.length > 0 ? candidates : DECKS;
    const deck = [...pool].sort((a, b) => this.rank(a) - this.rank(b))[0] ?? 0;
    const actions: MixerAction[] = this.decks[deck].track === null ? [] : [this.release(deck)];
    this.decks[deck] = { track: trackId, level: 0, ready: false };
    actions.push({ type: 'load', deck, trackId, startSec });
    return actions;
  }

  /** Свободная дека — первая, дальше по громкости. */
  private rank(deck: DeckIndex): number {
    const d = this.decks[deck];
    return d.track === null ? -1 : d.level;
  }

  /** Прежний текущий трек больше не нужен и уже затих (стоял под превью) — освободить его деку. */
  private dropOrphans(previous: string | null): MixerAction[] {
    if (previous === null || previous === this.wanted || previous === this.current) return [];
    return DECKS.filter((i) => this.decks[i].track === previous && this.decks[i].level === 0).map((i) => this.release(i));
  }

  private release(deck: DeckIndex): MixerAction {
    this.decks[deck] = { track: null, level: 0, ready: false };
    return { type: 'release', deck };
  }
}
