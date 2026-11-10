// Ход рекламы и планировщик сейва (Ф9): flush до и после рекламы, причина тишины 'ad', самобудка игры,
// награда только на живом кадре (очередь), InputGuard; склейка записи по save.autosaveSec.
import { describe, expect, it } from 'vitest';
import { GameCore } from '../../src/core/game-core';
import { createSeededRng } from '../../src/core/random';
import { config, gameData } from '../../src/data';
import { AdFlow, type AdHost } from '../../src/services/ads/ad-flow';
import { MemoryStorage } from '../../src/services/local/memory-storage';
import type { AdResult, AdsPort, AnalyticsData, SilenceReason, StoragePort } from '../../src/services/ports';
import { SaveScheduler, type SaveSource } from '../../src/services/save/save-scheduler';

const flushMicrotasks = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

interface FlowRig {
  flow: AdFlow;
  log: string[];
  /** Завершить показ рекламы исходом. */
  finishAd(result: AdResult): void;
  /** Следующий живой кадр игры. */
  frame(): void;
}

function flowRig(reject = false): FlowRig {
  const log: string[] = [];
  let finish: ((result: AdResult) => void) | null = null;
  let frame: (() => void) | null = null;
  const show = (kind: string, placement?: string): Promise<AdResult> => {
    log.push(`show:${kind}:${placement ?? ''}`);
    if (reject) return Promise.reject(new Error('boom'));
    return new Promise((resolve) => (finish = resolve));
  };
  const inner: AdsPort = { isRewardedAvailable: () => true, showInterstitial: (p) => show('interstitial', p), showRewarded: (p) => show('rewarded', p) };
  const host: AdHost = {
    wake: () => log.push('wake'),
    whenActive: () => new Promise<void>((resolve) => (frame = resolve)),
    armGuard: () => log.push('guard'),
  };
  const flow = new AdFlow({
    ads: inner,
    audio: { pauseAll: (reason: SilenceReason) => log.push(`pause:${reason}`), resumeAll: (reason: SilenceReason) => log.push(`resume:${reason}`) },
    saver: {
      block: (reason: string, on: boolean) => log.push(`${on ? 'block' : 'unblock'}:${reason}`),
      flush: () => {
        log.push('flush');
        return Promise.resolve();
      },
    },
    host,
    analytics: { send: (name: string, data?: AnalyticsData) => log.push(`${name}:${JSON.stringify(data)}`) },
  });
  return { flow, log, finishAd: (result) => finish?.(result), frame: () => frame?.() };
}

describe('AdFlow', () => {
  it('порядок: сейв и тишина до показа; после — звук, самобудка, живой кадр, фильтр ввода, сейв', async () => {
    const { flow, log, finishAd, frame } = flowRig();
    const result = flow.showInterstitial('jump');
    expect(log).toEqual(['flush', 'block:show', 'pause:ad', 'show:interstitial:jump']);
    finishAd('watched');
    await flushMicrotasks();
    expect(log.slice(4)).toEqual(['resume:ad', 'unblock:show', 'wake']);
    frame();
    expect(await result).toBe('watched');
    expect(log.slice(7)).toEqual(['guard', 'flush', 'ad_finished:{"kind":"interstitial","placement":"jump","result":"watched"}']);
  });

  it('награда стоит в очереди, пока игра не активна: исход rewarded приходит только с живым кадром', async () => {
    const { flow, finishAd, frame } = flowRig();
    const core = new GameCore({ data: gameData, rng: createSeededRng(3), save: null });
    let granted = false;
    const flowDone = flow.showRewarded('doubleDust').then((result) => {
      // так делает rewarded-flow: награда только после watched
      if (result === 'watched') granted = core.grantRewarded({ kind: 'doubleDust' }).some((e) => e.type === 'DoubleDustChanged');
    });
    finishAd('watched');
    await flushMicrotasks();
    // реклама закрыта, игра разбужена, но кадра ещё не было (вкладка скрыта, цикл стоит) — награды нет
    expect(granted).toBe(false);
    expect(core.status().doubleDust.active).toBe(false);
    frame();
    await flowDone;
    expect(granted).toBe(true);
    expect(core.status().doubleDust.active).toBe(true);
  });

  it('любой исход, кроме watched, ничего не меняет; игра будится при каждом', async () => {
    for (const outcome of ['closed', 'unavailable', 'error'] as const) {
      const { flow, log, finishAd, frame } = flowRig();
      const result = flow.showRewarded('theme');
      finishAd(outcome);
      await flushMicrotasks();
      frame();
      expect(await result).toBe(outcome);
      expect(log).toContain('wake');
      expect(log).toContain('resume:ad');
    }
  });

  it('сбой адаптера рекламы — исход error, тишина снята, игра разбужена', async () => {
    const { flow, log, frame } = flowRig(true);
    const result = flow.showRewarded('track');
    await flushMicrotasks();
    frame();
    expect(await result).toBe('error');
    expect(log.filter((l) => l === 'resume:ad' || l === 'wake')).toEqual(['resume:ad', 'wake']);
    expect(log.filter((l) => l.endsWith(':show'))).toEqual(['block:show', 'unblock:show']);
  });
});

class Source implements SaveSource {
  value = 0;
  dirty = false;
  change(): void {
    this.value += 1;
    this.dirty = true;
  }
  serialize(): string {
    return JSON.stringify({ v: 1, value: this.value });
  }
  hasUnsavedChanges(): boolean {
    return this.dirty;
  }
  markSaved(): void {
    this.dirty = false;
  }
}

const AUTOSAVE_MS = config.save.autosaveSec * 1000;

describe('SaveScheduler', () => {
  it('ключевое событие пишет сразу, одним вызовом', async () => {
    const source = new Source();
    const storage = new MemoryStorage();
    const saver = new SaveScheduler(source, storage, AUTOSAVE_MS);
    source.change();
    saver.request();
    await saver.flush();
    expect(storage.writes).toBe(1);
    expect(await storage.load()).toBe(source.serialize());
    expect(source.dirty).toBe(false);
  });

  it('прочие изменения склеиваются: запись не чаще раза в save.autosaveSec и только если есть что писать', async () => {
    const source = new Source();
    const storage = new MemoryStorage();
    const saver = new SaveScheduler(source, storage, AUTOSAVE_MS);
    // 5 минут игры по кадру 16 мс, пыль меняется каждый кадр
    for (let t = 0; t < 5 * 60_000; t += 16) {
      source.change();
      saver.tick(16);
      await Promise.resolve();
    }
    await flushMicrotasks();
    expect(storage.writes).toBeGreaterThanOrEqual(9);
    expect(storage.writes).toBeLessThanOrEqual(11);
    // изменений нет — автосейв молчит
    const before = storage.writes;
    await saver.flush();
    const flushed = storage.writes;
    expect(flushed - before).toBeLessThanOrEqual(1);
    for (let t = 0; t < 2 * 60_000; t += 16) saver.tick(16);
    expect(storage.writes).toBe(flushed);
  });

  it('flush пишет только несохранённое; тот же JSON второй раз не пишется', async () => {
    const source = new Source();
    const storage = new MemoryStorage();
    const saver = new SaveScheduler(source, storage, AUTOSAVE_MS, source.serialize());
    await saver.flush();
    saver.request();
    await saver.flush();
    expect(storage.writes).toBe(0);
    source.change();
    await saver.flush();
    await saver.flush();
    expect(storage.writes).toBe(1);
  });

  it('пока идёт запись, новые просьбы уходят одним следующим вызовом', async () => {
    const source = new Source();
    const release: (() => void)[] = [];
    const written: string[] = [];
    const slow: StoragePort = {
      load: () => Promise.resolve(null),
      save: (json) => new Promise<void>((resolve) => release.push(() => (written.push(json), resolve()))),
    };
    const saver = new SaveScheduler(source, slow, AUTOSAVE_MS);
    source.change();
    saver.request();
    for (let i = 0; i < 5; i++) {
      source.change();
      saver.request();
    }
    expect(release).toHaveLength(1);
    release[0]?.();
    await flushMicrotasks();
    expect(release).toHaveLength(2);
    release[1]?.();
    await flushMicrotasks();
    expect(written).toEqual(['{"v":1,"value":1}', '{"v":1,"value":6}']);
    expect(release).toHaveLength(2);
  });

  it('сбой записи не теряет изменения: следующий повод пишет снова', async () => {
    const source = new Source();
    let fail = true;
    const written: string[] = [];
    const flaky: StoragePort = {
      load: () => Promise.resolve(null),
      save: (json) => (fail ? Promise.reject(new Error('down')) : (written.push(json), Promise.resolve())),
    };
    const saver = new SaveScheduler(source, flaky, AUTOSAVE_MS);
    source.change();
    saver.request();
    await flushMicrotasks();
    expect(written).toEqual([]);
    fail = false;
    await saver.flush();
    expect(written).toEqual(['{"v":1,"value":1}']);
  });

  it('ядро как источник: открытая за рекламу тема переживает «перезагрузку» через хранилище', async () => {
    const storage = new MemoryStorage();
    const core = new GameCore({ data: gameData, rng: createSeededRng(5), save: await storage.load() });
    const saver = new SaveScheduler(core, storage, AUTOSAVE_MS, null);
    const themeId = gameData.themes[2]?.id ?? '';
    const events = core.grantRewarded({ kind: 'theme', id: themeId });
    if (events.some((e) => e.type === 'SaveRequested')) saver.request();
    await saver.flush();
    const reloaded = new GameCore({ data: gameData, rng: createSeededRng(5), save: await storage.load() });
    expect(reloaded.status().theme).toBe(themeId);
    expect(storage.writes).toBe(1);
  });
});
