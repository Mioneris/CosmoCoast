// AdsPort на фейковом Bridge (Ф9; docs/playgama.md §3): исход только по событиям, награда только при
// состоянии rewarded, порядок closed / rewarded любой, окно поздней награды ads.lateRewardMs.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { AdsJournal } from '../../src/services/playgama/ads-journal';
import { BridgeAds } from '../../src/services/playgama/bridge-ads';
import type { AdResult } from '../../src/services/ports';
import { FakeBridge, FakeTimers } from './fake-bridge';

const LATE = config.ads.lateRewardMs;
const AD_WAIT_MS = config.ads.waitMs;

interface Rig {
  bridge: FakeBridge;
  timers: FakeTimers;
  ads: BridgeAds;
  lines: string[];
}

function rig(): Rig {
  const bridge = new FakeBridge();
  const timers = new FakeTimers();
  const lines: string[] = [];
  const journal = new AdsJournal(() => 0, (line) => lines.push(line));
  const ads = new BridgeAds(bridge.advertisement, bridge.EVENT_NAME, { lateRewardMs: LATE, waitMs: AD_WAIT_MS, journal, startTimer: timers.start });
  return { bridge, timers, ads, lines };
}

/** Состояние обещания без ожидания: исход или 'pending'. */
async function peek(promise: Promise<AdResult>): Promise<AdResult | 'pending'> {
  return Promise.race([promise, Promise.resolve('pending' as const)]);
}

describe('BridgeAds: rewarded', () => {
  it('closed → rewarded в окне — watched', async () => {
    const { bridge, timers, ads } = rig();
    const result = ads.showRewarded('doubleDust');
    expect(bridge.shown).toEqual(['rewarded:doubleDust']);
    for (const state of ['loading', 'opened', 'closed']) bridge.rewarded(state);
    timers.advance(LATE - 1);
    expect(await peek(result)).toBe('pending');
    bridge.rewarded('rewarded');
    expect(await result).toBe('watched');
  });

  it('rewarded → closed — watched сразу на закрытии', async () => {
    const { bridge, ads } = rig();
    const result = ads.showRewarded();
    for (const state of ['loading', 'opened', 'rewarded']) bridge.rewarded(state);
    expect(await peek(result)).toBe('pending');
    bridge.rewarded('closed');
    expect(await result).toBe('watched');
  });

  it('closed без rewarded: после окна — closed; rewarded после окна награды не даёт', async () => {
    const { bridge, timers, ads, lines } = rig();
    const result = ads.showRewarded();
    for (const state of ['loading', 'opened', 'closed']) bridge.rewarded(state);
    timers.advance(LATE);
    expect(await result).toBe('closed');
    bridge.rewarded('rewarded');
    expect(lines.at(-1)).toContain('state rewarded: rewarded (no active show)');
    // следующий показ не получает чужую награду
    const next = ads.showRewarded();
    for (const state of ['loading', 'opened', 'closed']) bridge.rewarded(state);
    timers.advance(LATE);
    expect(await next).toBe('closed');
  });

  it('failed — error; не поддержан — unavailable без вызова Bridge', async () => {
    const { bridge, ads } = rig();
    const failed = ads.showRewarded();
    for (const state of ['loading', 'failed']) bridge.rewarded(state);
    expect(await failed).toBe('error');

    bridge.adState.isRewardedSupported = false;
    expect(ads.isRewardedAvailable()).toBe(false);
    expect(await ads.showRewarded()).toBe('unavailable');
    expect(bridge.shown).toHaveLength(1);
  });

  it('Bridge молчит после вызова — unavailable через ожидание старта; награды нет', async () => {
    const { timers, ads } = rig();
    const result = ads.showRewarded();
    timers.advance(AD_WAIT_MS.start - 1);
    expect(await peek(result)).toBe('pending');
    timers.advance(1);
    expect(await result).toBe('unavailable');
  });

  it('rewarded без closed не вешает игру: watched после ожидания', async () => {
    const { bridge, timers, ads } = rig();
    const result = ads.showRewarded();
    for (const state of ['loading', 'opened', 'rewarded']) bridge.rewarded(state);
    timers.advance(AD_WAIT_MS.load);
    expect(await result).toBe('watched');
  });

  it('открытая реклама идёт без срока: таймеров нет, пока не придёт closed', async () => {
    const { bridge, timers, ads } = rig();
    const result = ads.showRewarded();
    for (const state of ['loading', 'opened']) bridge.rewarded(state);
    expect(timers.pending).toBe(0);
    timers.advance(10 * 60_000);
    expect(await peek(result)).toBe('pending');
  });
});

describe('BridgeAds: interstitial', () => {
  it('opened → closed — watched; место показа уходит в Bridge', async () => {
    const { bridge, ads } = rig();
    const result = ads.showInterstitial('jump');
    expect(bridge.shown).toEqual(['interstitial:jump']);
    for (const state of ['loading', 'opened', 'closed']) bridge.interstitial(state);
    expect(await result).toBe('watched');
  });

  it('Bridge решил не показывать (loading → failed сразу) — error, игра идёт дальше', async () => {
    const { bridge, ads } = rig();
    bridge.adsFailAtOnce = true;
    expect(await ads.showInterstitial('atlasClose')).toBe('error');
  });

  it('второй показ, пока идёт первый, — unavailable без вызова Bridge', async () => {
    const { bridge, ads } = rig();
    const first = ads.showInterstitial('jump');
    bridge.interstitial('loading');
    expect(await ads.showRewarded()).toBe('unavailable');
    expect(await ads.showInterstitial('themesClose')).toBe('unavailable');
    expect(bridge.shown).toEqual(['interstitial:jump']);
    for (const state of ['opened', 'closed']) bridge.interstitial(state);
    expect(await first).toBe('watched');
  });

  it('журнал [bridge-ads]: вызов, состояния и исход по порядку', async () => {
    const { bridge, ads, lines } = rig();
    const result = ads.showInterstitial('jump');
    for (const state of ['loading', 'opened', 'closed']) bridge.interstitial(state);
    await result;
    expect(lines).toEqual([
      '[bridge-ads] interstitial jump: show',
      '[bridge-ads] state interstitial: loading',
      '[bridge-ads] state interstitial: opened',
      '[bridge-ads] state interstitial: closed',
      '[bridge-ads] result interstitial jump: watched',
    ]);
  });
});
