// Окно рекламы на фейковом Bridge (Ф10в): последовательность из реального QA Tool (reports/qa-cert-journal-1.txt),
// чужая реклама, реклама без PAUSE/AUDIO, пересечение с паузой вкладки и платформы. Вся цепочка настоящая:
// BridgePlatform → platform-wiring → PauseGate / VolumeController / SaveScheduler, BridgeAds → AdFlow, GameCore;
// подставлены только Bridge, цикл Phaser (счётчик кадров) и таймеры.
import { describe, expect, it } from 'vitest';
import { GameCore } from '../../src/core/game-core';
import { createSeededRng } from '../../src/core/random';
import { config, gameData } from '../../src/data';
import { PauseGate } from '../../src/game/pause-gate';
import { wirePlatformSignals } from '../../src/game/platform-wiring';
import { AdFlow } from '../../src/services/ads/ad-flow';
import { VolumeController } from '../../src/services/audio/volume-controller';
import type { AudioPort } from '../../src/services/ports';
import { AdsJournal } from '../../src/services/playgama/ads-journal';
import { BridgeAds } from '../../src/services/playgama/bridge-ads';
import { BridgePlatform } from '../../src/services/playgama/bridge-platform';
import { BridgeStorage } from '../../src/services/playgama/bridge-storage';
import { SaveScheduler } from '../../src/services/save/save-scheduler';
import { FakeBridge, FakeTimers } from './fake-bridge';

const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

class Rig {
  readonly bridge = new FakeBridge();
  readonly timers = new FakeTimers();
  readonly volume = new VolumeController(() => undefined);
  readonly lines: string[] = [];
  readonly core: GameCore;
  readonly saver: SaveScheduler;
  readonly platform: BridgePlatform;
  readonly gate: PauseGate;
  readonly flow: AdFlow;
  /** Цикл игры: стоит или идёт; frames — кадры, прошедшие на ходу. */
  looping = true;
  frames = 0;
  guards = 0;
  grants = 0;
  private readonly audio: AudioPort;

  constructor(prepare?: (bridge: FakeBridge) => void, savedJson: string | null = null) {
    prepare?.(this.bridge);
    this.core = new GameCore({ data: gameData, rng: createSeededRng(7), save: savedJson });
    const journal = new AdsJournal(() => 0, (line) => this.lines.push(line));
    this.platform = new BridgePlatform(this.bridge, journal);
    this.saver = new SaveScheduler(this.core, new BridgeStorage(this.bridge.storage), config.save.autosaveSec * 1000, savedJson);
    const audio = {
      pauseAll: (reason: string) => this.volume.set(reason as never, true),
      resumeAll: (reason: string) => this.volume.set(reason as never, false),
      setPlatformAudio: (enabled: boolean) => this.volume.set('platformAudio', !enabled),
    };
    this.audio = audio as unknown as AudioPort;
    this.gate = new PauseGate({ audio, saver: this.saver, sleep: () => (this.looping = false), wake: () => (this.looping = true) });
    wirePlatformSignals({ platform: this.platform, audio, saver: this.saver, gate: this.gate, armGuard: () => (this.guards += 1) });
    const ads = new BridgeAds(this.bridge.advertisement, this.bridge.EVENT_NAME, { lateRewardMs: config.ads.lateRewardMs, waitMs: config.ads.waitMs, journal, startTimer: this.timers.start });
    this.flow = new AdFlow({
      ads,
      audio: this.audio,
      saver: this.saver,
      host: { wake: () => this.gate.wakeAfterAd(), whenActive: () => Promise.resolve(), armGuard: () => (this.guards += 1) },
      analytics: { send: () => undefined },
    });
  }

  /** Кадр игры: идёт, только если цикл не стоит. */
  frame(): void {
    if (this.looping) this.frames += 1;
  }

  /** Как делает rewarded-flow: награда ядру только при watched. */
  async rewardedShow(kind: 'doubleDust' | 'discovery' = 'doubleDust'): Promise<string> {
    const result = await this.flow.showRewarded(kind);
    if (result === 'watched') {
      this.grants += 1;
      this.core.grantRewarded({ kind });
    }
    return result;
  }

  get sets(): number {
    return this.bridge.setCalls.length;
  }
}

describe('реклама открыта: игра стоит и молчит', () => {
  it('журнал QA Tool: show → loading → opened → pause on, audio off → closed → pause off, audio on; без награды сейв побайтно тот же', async () => {
    const rig = new Rig();
    rig.core.toggleSound();
    rig.core.toggleSound();
    await rig.saver.flush();
    const before = rig.bridge.stored.get('save');
    const setsBefore = rig.sets;
    const result = rig.rewardedShow();
    rig.bridge.rewarded('loading');
    rig.bridge.rewarded('opened');
    // между opened и PAUSE/AUDIO уже тихо и стоим: реклама сама — причина
    expect(rig.volume.silent).toBe(true);
    expect(rig.looping).toBe(false);
    rig.bridge.pause(true);
    rig.bridge.audio(false);
    // окно открыто: кадры не идут, звука нет, в storage не пишется — даже если игра «хочет» писать
    for (let i = 0; i < 30; i++) rig.frame();
    rig.core.toggleSound();
    rig.saver.request();
    rig.saver.tick(10 * config.save.autosaveSec * 1000);
    await rig.saver.flush();
    await flush();
    expect(rig.frames).toBe(0);
    expect(rig.volume.silent).toBe(true);
    expect(rig.sets).toBe(setsBefore);
    rig.core.toggleSound(); // состояние вернулось к исходному
    rig.bridge.rewarded('closed');
    rig.bridge.pause(false);
    rig.bridge.audio(true);
    rig.timers.advance(config.ads.lateRewardMs);
    expect(await result).toBe('closed');
    await flush();
    expect(rig.grants).toBe(0);
    expect(rig.looping).toBe(true);
    expect(rig.volume.list()).toEqual([]);
    expect(rig.guards).toBeGreaterThan(0);
    // до и после показа сейв тот же, и после закрытия без награды запись не шла
    expect(rig.bridge.stored.get('save')).toBe(before);
    expect(rig.sets).toBe(setsBefore);
  });

  it('те же события в порядке реального журнала: pause on и audio off после opened, потом closed, затем «дребезг» pause/audio после result', async () => {
    const rig = new Rig();
    const setsBefore = rig.sets;
    const result = rig.rewardedShow();
    const order = ['loading', 'opened'];
    for (const state of order) rig.bridge.rewarded(state);
    rig.bridge.pause(true);
    rig.bridge.audio(false);
    rig.bridge.rewarded('closed');
    rig.bridge.pause(false);
    rig.bridge.audio(true);
    rig.timers.advance(config.ads.lateRewardMs);
    expect(await result).toBe('closed');
    for (const on of [true, false, true, false]) {
      rig.bridge.pause(on);
      rig.bridge.audio(!on);
    }
    rig.frame();
    expect(rig.looping).toBe(true);
    expect(rig.volume.list()).toEqual([]);
    expect(rig.grants).toBe(0);
    expect(rig.sets).toBe(setsBefore);
  });

  it('награда: rewarded → closed — ядро получает её, сейв пишется после показа, а не во время', async () => {
    const rig = new Rig();
    const result = rig.rewardedShow('doubleDust');
    for (const state of ['loading', 'opened']) rig.bridge.rewarded(state);
    rig.bridge.pause(true);
    const setsDuring = rig.sets;
    rig.bridge.rewarded('rewarded');
    expect(rig.looping).toBe(false);
    rig.bridge.rewarded('closed');
    rig.bridge.pause(false);
    expect(await result).toBe('watched');
    expect(rig.grants).toBe(1);
    expect(rig.sets).toBe(setsDuring);
    expect(rig.core.status().doubleDust.active).toBe(true);
  });

  it('реклама без PAUSE и AUDIO: opened — тишина и пауза, closed — снято, InputGuard взведён', () => {
    const rig = new Rig();
    rig.bridge.interstitial('opened');
    expect(rig.volume.list()).toEqual(['adOpen']);
    expect(rig.looping).toBe(false);
    rig.bridge.interstitial('closed');
    expect(rig.volume.list()).toEqual([]);
    expect(rig.looping).toBe(true);
    expect(rig.guards).toBe(1);
    rig.bridge.rewarded('opened');
    expect(rig.looping).toBe(false);
    rig.bridge.rewarded('failed');
    expect(rig.looping).toBe(true);
  });

  it('чужая реклама (игра её не заказывала): тишина, пауза, ноль записей; closed — игра идёт сама; награды нет', async () => {
    const rig = new Rig();
    rig.core.toggleSound();
    const setsBefore = rig.sets;
    for (const state of ['loading', 'opened']) rig.bridge.rewarded(state);
    rig.core.toggleSound();
    rig.saver.request();
    rig.saver.tick(10 * config.save.autosaveSec * 1000);
    await flush();
    expect(rig.volume.silent).toBe(true);
    expect(rig.looping).toBe(false);
    expect(rig.sets).toBe(setsBefore);
    for (const state of ['rewarded', 'closed']) rig.bridge.rewarded(state);
    await flush();
    expect(rig.looping).toBe(true);
    expect(rig.volume.silent).toBe(false);
    expect(rig.grants).toBe(0);
    // изменённое состояние после рекламы записывается одним вызовом (не во время неё)
    expect(rig.sets).toBe(setsBefore + 1);
  });

  it('чужая реклама без изменений в состоянии: после closed в storage не пишется ничего', async () => {
    const rig = new Rig();
    rig.core.toggleSound();
    await rig.saver.flush();
    const setsBefore = rig.sets;
    rig.bridge.interstitial('opened');
    rig.saver.request();
    await rig.saver.flush();
    rig.bridge.interstitial('closed');
    await flush();
    expect(rig.sets).toBe(setsBefore);
  });

  it('старт с открытой рекламой (interstitial или rewarded): сразу тишина и пауза до closed', () => {
    for (const prepare of [(b: FakeBridge) => (b.adState.interstitialState = 'opened'), (b: FakeBridge) => (b.adState.rewardedState = 'opened')]) {
      const rig = new Rig(prepare);
      expect(rig.volume.list()).toEqual(['adOpen']);
      expect(rig.gate.paused).toBe(true);
      rig.bridge.interstitial('closed');
      rig.bridge.rewarded('closed');
      expect(rig.gate.paused).toBe(false);
      expect(rig.volume.silent).toBe(false);
    }
  });

  it('причины складываются: реклама + пауза платформы + скрытая вкладка; снятие одной не будит игру', () => {
    const rig = new Rig();
    rig.bridge.pause(true);
    rig.bridge.interstitial('opened');
    rig.gate.hold('hidden', true);
    rig.volume.set('hidden', true);
    rig.bridge.interstitial('closed');
    expect(rig.looping).toBe(false);
    expect(rig.volume.list()).toEqual(['hidden', 'platform']);
    rig.bridge.pause(false);
    expect(rig.looping).toBe(false);
    rig.volume.set('hidden', false);
    rig.gate.hold('hidden', false);
    expect(rig.looping).toBe(true);
    expect(rig.volume.list()).toEqual([]);
    // обратный порядок: реклама закрылась последней
    rig.gate.hold('hidden', true);
    rig.bridge.rewarded('opened');
    rig.gate.hold('hidden', false);
    expect(rig.looping).toBe(false);
    rig.bridge.rewarded('closed');
    expect(rig.looping).toBe(true);
  });

  it('чужая реклама: closed, затем rewarded, в ответ Bridge снова ставит pause on / audio off — игра всё равно просыпается', async () => {
    const rig = new Rig();
    for (const state of ['loading', 'opened']) rig.bridge.rewarded(state);
    rig.bridge.pause(true);
    rig.bridge.audio(false);
    rig.bridge.rewarded('closed');
    rig.bridge.pause(false);
    rig.bridge.audio(true);
    // как в журнале Bridge 2.4.1: награда после closed, и следом снова pause on / audio off
    rig.bridge.rewarded('rewarded');
    rig.bridge.pause(true);
    rig.bridge.audio(false);
    await new Promise((done) => setTimeout(done, 5));
    expect(rig.looping).toBe(true);
    expect(rig.volume.list()).toEqual([]);
  });

  it('пауза платформы, стоявшая до рекламы, после её закрытия остаётся; звук платформы, выключенный до рекламы, тоже', async () => {
    const rig = new Rig();
    rig.bridge.pause(true);
    rig.bridge.audio(false);
    rig.bridge.rewarded('opened');
    rig.bridge.rewarded('closed');
    rig.bridge.rewarded('rewarded');
    await new Promise((done) => setTimeout(done, 5));
    expect(rig.looping).toBe(false);
    expect(rig.volume.list()).toEqual(['platform', 'platformAudio']);
  });

  it('самобудка после нашей рекламы не будит игру под чужим окном рекламы и под скрытой вкладкой', async () => {
    const rig = new Rig();
    const result = rig.flow.showInterstitial('jump');
    for (const state of ['loading', 'opened']) rig.bridge.interstitial(state);
    rig.bridge.pause(true);
    rig.gate.hold('hidden', true);
    rig.bridge.interstitial('closed');
    await result;
    await flush();
    expect(rig.looping).toBe(false);
    rig.gate.hold('hidden', false);
    expect(rig.looping).toBe(true);
  });

  it('пауза платформы, которая не сняла сама, после нашей рекламы снимается самобудкой', async () => {
    const rig = new Rig();
    const result = rig.flow.showInterstitial('jump');
    for (const state of ['loading', 'opened']) rig.bridge.interstitial(state);
    rig.bridge.pause(true);
    rig.bridge.interstitial('closed');
    await result;
    await flush();
    expect(rig.looping).toBe(true);
  });
});

describe('награда: только состояние rewarded нашего открывшегося показа', () => {
  it('rewarded и closed чужого показа до нашего вызова нашему показу не засчитываются', async () => {
    const rig = new Rig();
    for (const state of ['loading', 'opened', 'closed', 'rewarded']) rig.bridge.rewarded(state);
    const result = rig.rewardedShow();
    for (const state of ['loading', 'opened', 'closed']) rig.bridge.rewarded(state);
    rig.timers.advance(config.ads.lateRewardMs);
    expect(await result).toBe('closed');
    expect(rig.grants).toBe(0);
  });

  it('запоздалый rewarded чужого показа, пришедший в наш показ до его opened, игнорируется', async () => {
    const rig = new Rig();
    const result = rig.rewardedShow();
    for (const state of ['loading', 'rewarded', 'opened', 'closed']) rig.bridge.rewarded(state);
    rig.timers.advance(config.ads.lateRewardMs);
    expect(await result).toBe('closed');
    expect(rig.grants).toBe(0);
  });

  it('повторный closed награды не создаёт и исход не меняет', async () => {
    const rig = new Rig();
    const result = rig.rewardedShow();
    for (const state of ['loading', 'opened', 'closed', 'closed']) rig.bridge.rewarded(state);
    rig.timers.advance(config.ads.lateRewardMs);
    expect(await result).toBe('closed');
    rig.bridge.rewarded('closed');
    rig.bridge.rewarded('rewarded');
    await flush();
    expect(rig.grants).toBe(0);
  });

  it('ни grantRewarded, ни storage.set после закрытия без награды (все варианты исхода)', async () => {
    for (const tail of [['closed'], ['failed'], ['closed', 'closed']]) {
      const rig = new Rig();
      await rig.saver.flush();
      const setsBefore = rig.sets;
      const result = rig.rewardedShow('discovery');
      for (const state of ['loading', 'opened', ...tail]) rig.bridge.rewarded(state);
      rig.timers.advance(config.ads.lateRewardMs);
      expect(await result).not.toBe('watched');
      await flush();
      expect(rig.grants).toBe(0);
      expect(rig.sets).toBe(setsBefore);
    }
  });
});
