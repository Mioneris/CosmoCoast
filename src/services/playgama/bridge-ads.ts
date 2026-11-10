// AdsPort на Playgama Bridge (wiki «Interstitial», «Rewarded»; docs/playgama.md, §3; Required steps 7, 8).
// Методы показа Bridge возвращают void, исход приходит только событиями состояния:
//   interstitial: loading → opened → closed | failed (не время или не поддержан — сразу loading → failed);
//   rewarded:     loading → opened → rewarded и closed в любом порядке | failed.
// Правила: награда только при состоянии rewarded; после closed ждём окно ads.lateRewardMs — пришёл rewarded,
// значит watched, иначе closed; rewarded после окна награды не даёт. Своих таймеров показа нет: когда
// interstitial реально показывается, решает Bridge. Таймеры ниже — только ожидание ответа на уже сделанный
// вызов, чтобы молчание Bridge не подвесило игру.
import type { AdResult, AdsPort, RewardedResult } from '../ports';
import type { AdsJournal } from './ads-journal';
import type { BridgeAdvertisementApi, BridgeEventNames } from './bridge-api';

/** Таймер: запускает fn через ms, возвращает отмену. В тестах — управляемый. */
export type StartTimer = (fn: () => void, ms: number) => () => void;

const browserTimer: StartTimer = (fn, ms) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

export interface BridgeAdsOptions {
  readonly lateRewardMs: number;
  readonly journal: AdsJournal;
  /**
   * config.ads.waitMs: сколько ждать первого события после вызова показа (start) и сколько — открытия
   * после loading (load). Истекло — исход unavailable, игра идёт дальше.
   */
  readonly waitMs: { readonly start: number; readonly load: number };
  readonly startTimer?: StartTimer;
}

type AdKind = 'interstitial' | 'rewarded';

interface ActiveAd {
  readonly kind: AdKind;
  onState(state: string): void;
}

export class BridgeAds implements AdsPort {
  private active: ActiveAd | null = null;
  private readonly startTimer: StartTimer;
  private readonly waitMs: { readonly start: number; readonly load: number };

  constructor(
    private readonly ads: BridgeAdvertisementApi,
    events: BridgeEventNames,
    private readonly options: BridgeAdsOptions,
  ) {
    this.startTimer = options.startTimer ?? browserTimer;
    this.waitMs = options.waitMs;
    ads.on(events.INTERSTITIAL_STATE_CHANGED, (state) => this.onState('interstitial', String(state)));
    ads.on(events.REWARDED_STATE_CHANGED, (state) => this.onState('rewarded', String(state)));
  }

  /** Кнопки rewarded скрыты, когда платформа его не поддерживает (Required step 8). */
  isRewardedAvailable(): boolean {
    return this.ads.isRewardedSupported === true;
  }

  showInterstitial(placement?: string): Promise<AdResult> {
    return this.show('interstitial', placement, (settle, wait) => {
      let opened = false;
      return (state) => {
        if (state === 'loading') wait(this.waitMs.load, 'unavailable');
        else if (state === 'opened') {
          opened = true;
          wait(null);
        } else if (state === 'closed') settle(opened ? 'watched' : 'closed');
        else if (state === 'failed') settle('error');
      };
    });
  }

  showRewarded(placement?: string): Promise<RewardedResult> {
    if (!this.isRewardedAvailable()) {
      this.options.journal.log(`result rewarded ${placement ?? ''}: unavailable (not supported)`);
      return Promise.resolve('unavailable');
    }
    return this.show('rewarded', placement, (settle, wait) => {
      let opened = false;
      let rewarded = false;
      let closed = false;
      return (state) => {
        if (state === 'loading') wait(this.waitMs.load, 'unavailable');
        else if (state === 'opened') {
          opened = true;
          wait(null);
        } else if (state === 'rewarded') {
          // запоздалая награда чужого показа не наша: наша бывает только в показе, который открылся
          if (!opened) {
            this.options.journal.log('state rewarded ignored (this show was not opened)');
            return;
          }
          rewarded = true;
          // награда есть; ждём закрытия рекламы, но не вечно
          if (closed) settle('watched');
          else wait(this.waitMs.load, 'watched');
        } else if (state === 'closed') {
          if (closed) return;
          closed = true;
          if (rewarded) settle('watched');
          else wait(this.options.lateRewardMs, 'closed');
        } else if (state === 'failed') settle(rewarded ? 'watched' : 'error');
      };
    });
  }

  /**
   * Общий ход показа: одна реклама за раз; settle завершает показ исходом, wait переставляет таймер
   * ожидания (null — ждать без срока: реклама открыта и идёт сколько идёт).
   */
  private show(
    kind: AdKind,
    placement: string | undefined,
    reactions: (settle: (result: AdResult) => void, wait: (ms: number | null, onTimeout?: AdResult) => void) => (state: string) => void,
  ): Promise<AdResult> {
    const label = `${kind} ${placement ?? ''}`.trim();
    const { journal } = this.options;
    if (this.active) {
      journal.log(`result ${label}: unavailable (busy: ${this.active.kind})`);
      return Promise.resolve('unavailable');
    }
    return new Promise<AdResult>((resolve) => {
      let cancelTimer: (() => void) | null = null;
      let done = false;
      const settle = (result: AdResult): void => {
        if (done) return;
        done = true;
        cancelTimer?.();
        this.active = null;
        journal.log(`result ${label}: ${result}`);
        resolve(result);
      };
      const wait = (ms: number | null, onTimeout: AdResult = 'unavailable'): void => {
        cancelTimer?.();
        cancelTimer = ms === null ? null : this.startTimer(() => settle(onTimeout), ms);
      };
      this.active = { kind, onState: reactions(settle, wait) };
      wait(this.waitMs.start, 'unavailable');
      journal.log(`${label}: show`);
      try {
        if (kind === 'interstitial') this.ads.showInterstitial(placement ?? null);
        else this.ads.showRewarded(placement ?? null);
      } catch {
        settle('error');
      }
    });
  }

  private onState(kind: AdKind, state: string): void {
    const owner = this.active?.kind === kind ? this.active : null;
    this.options.journal.log(`state ${kind}: ${state}${owner ? '' : ' (no active show)'}`);
    owner?.onState(state);
  }
}
