// Проигрыватель музыки поверх MusicMixer: две постоянные деки HTMLAudioElement → MediaElementSource →
// GainNode в общем AudioContext (spec «Музыка»: стрим, файл не декодируется целиком). Элементов всегда
// два: при смене трека у свободной деки меняется src, у затихшей он снимается (буфер освобождается).
// Громкость деки = уровень кроссфейда × плавный повтор по месту в треке; сам повтор — loop элемента.
import { loopGain, type DeckIndex, type MixerAction, type MusicMixer } from './music-mixer';

/** Сглаживание шага громкости между кадрами, с. */
const GAIN_SMOOTH_SEC = 0.03;

interface DeckNodes {
  readonly el: HTMLAudioElement;
  readonly gain: GainNode;
  track: string | null;
  startSec: number;
  /** play() отклонён браузером (нет жеста): не повторять каждый кадр, ждать следующего касания. */
  blocked: boolean;
}

export interface MusicPlayerDeps {
  readonly context: AudioContext;
  readonly output: AudioNode;
  readonly mixer: MusicMixer;
  readonly urlOf: (trackId: string) => string | undefined;
  readonly loopFadeSec: number;
}

export class MusicPlayer {
  private readonly decks: DeckNodes[];

  constructor(private readonly deps: MusicPlayerDeps) {
    this.decks = ([0, 1] as const).map((i) => this.createDeck(i));
  }

  /** Выполнить решения модели: загрузить трек на деку или освободить её. */
  apply(actions: readonly MixerAction[], canPlay: boolean): void {
    for (const action of actions) {
      const deck = this.decks[action.deck];
      if (!deck) continue;
      if (action.type === 'release') this.release(deck);
      else this.load(action.deck, deck, action.trackId, action.startSec, canPlay);
    }
  }

  /** Кадр: громкости дек и пуск/пауза элементов. canPlay — звук разрешён и контекст запущен. */
  tick(canPlay: boolean): void {
    const { context, mixer, loopFadeSec } = this.deps;
    this.decks.forEach((deck, i) => {
      const index = i as DeckIndex;
      const level = deck.track === null ? 0 : mixer.level(index) * loopGain(deck.el.currentTime, deck.el.duration, loopFadeSec);
      deck.gain.gain.setTargetAtTime(level, context.currentTime, GAIN_SMOOTH_SEC);
      this.syncPlayback(index, deck, canPlay);
    });
  }

  /** Касание игрока: браузер снова разрешает play(), пробуем сразу внутри жеста (iOS). */
  kick(canPlay: boolean): void {
    this.decks.forEach((deck, i) => {
      deck.blocked = false;
      this.syncPlayback(i as DeckIndex, deck, canPlay);
    });
  }

  /** Сколько мс превью сыграно: currentTime деки трека минус место старта; null — трек не готов на деке. */
  playedMs(trackId: string): number | null {
    const index = this.decks.findIndex((d) => d.track === trackId);
    const deck = this.decks[index];
    if (!deck || !this.deps.mixer.isReady(index as DeckIndex, trackId)) return null;
    return Math.max(0, (deck.el.currentTime - deck.startSec) * 1000);
  }

  get elementCount(): number {
    return this.decks.length;
  }

  debug(): { track: string | null; paused: boolean; level: number; timeSec: number }[] {
    return this.decks.map((deck, i) => ({ track: deck.track, paused: deck.el.paused, level: this.deps.mixer.level(i as DeckIndex), timeSec: deck.el.currentTime }));
  }

  private createDeck(index: DeckIndex): DeckNodes {
    const { context, output, mixer } = this.deps;
    const el = new Audio();
    el.preload = 'auto';
    el.loop = true;
    const gain = context.createGain();
    gain.gain.value = 0;
    context.createMediaElementSource(el).connect(gain).connect(output);
    const deck: DeckNodes = { el, gain, track: null, startSec: 0, blocked: false };
    el.addEventListener('loadedmetadata', () => {
      if (deck.track === null || deck.startSec <= 0) return;
      const last = Number.isFinite(el.duration) ? Math.max(0, el.duration - 1) : deck.startSec;
      el.currentTime = Math.min(deck.startSec, last);
    });
    el.addEventListener('canplay', () => {
      if (deck.track !== null && !el.seeking) mixer.onReady(index, deck.track);
    });
    el.addEventListener('error', () => {
      if (deck.track !== null) this.apply(mixer.onError(index, deck.track), false);
    });
    return deck;
  }

  private load(index: DeckIndex, deck: DeckNodes, trackId: string, startSec: number, canPlay: boolean): void {
    const url = this.deps.urlOf(trackId);
    deck.track = trackId;
    deck.startSec = startSec;
    deck.blocked = false;
    if (url === undefined) {
      this.apply(this.deps.mixer.onError(index, trackId), canPlay);
      return;
    }
    deck.el.src = url;
    deck.el.load();
  }

  private release(deck: DeckNodes): void {
    deck.track = null;
    deck.gain.gain.setTargetAtTime(0, this.deps.context.currentTime, GAIN_SMOOTH_SEC);
    deck.el.pause();
    deck.el.removeAttribute('src');
    deck.el.load();
  }

  private syncPlayback(index: DeckIndex, deck: DeckNodes, canPlay: boolean): void {
    const { el } = deck;
    const want = canPlay && deck.track !== null && this.deps.mixer.shouldPlay(index);
    if (want && el.paused && !deck.blocked) {
      el.play().catch(() => {
        deck.blocked = true;
      });
    } else if (!want && !el.paused) {
      el.pause();
    }
  }
}
