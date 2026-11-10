// StoragePort на Bridge storage (Ф9): обе формы ответа get, круг «записал — перезагрузил — прочитал то же»,
// null и битый JSON → новый игрок с записью в консоль, один вызов на чтение и на запись.
import { describe, expect, it } from 'vitest';
import { GameCore } from '../../src/core/game-core';
import { createSeededRng } from '../../src/core/random';
import { config, gameData } from '../../src/data';
import { BridgeStorage, SAVE_KEY, saveJsonFrom, valueFromGet } from '../../src/services/playgama/bridge-storage';
import { FakeBridge, type GetShape } from './fake-bridge';

const setup = (shape: GetShape = 'array'): { bridge: FakeBridge; storage: BridgeStorage; warnings: string[] } => {
  const bridge = new FakeBridge();
  bridge.getShape = shape;
  const warnings: string[] = [];
  return { bridge, storage: new BridgeStorage(bridge.storage, (message) => warnings.push(message)), warnings };
};

describe('BridgeStorage', () => {
  it('новый игрок: ключа нет (null) — load() даёт null без предупреждений, в обеих формах ответа', async () => {
    for (const shape of ['array', 'object'] as const) {
      const { storage, warnings, bridge } = setup(shape);
      expect(await storage.load(), shape).toBeNull();
      expect(warnings).toEqual([]);
      // одно чтение, один ключ, tryParseJson передан явно
      expect(bridge.getCalls).toEqual([{ keys: [SAVE_KEY], tryParseJson: false }]);
    }
  });

  it('круг: записал — «перезагрузил» (новый адаптер и новое ядро) — прочитал то же, в обеих формах', async () => {
    for (const shape of ['array', 'object'] as const) {
      const { bridge, storage } = setup(shape);
      const core = new GameCore({ data: gameData, rng: createSeededRng(7), save: null });
      core.grantRewarded({ kind: 'theme', id: gameData.themes[2]?.id ?? '' });
      const json = core.serialize();
      await storage.save(json);
      expect(bridge.setCalls).toEqual([{ keys: [SAVE_KEY], values: [json] }]);

      const reloaded = new BridgeStorage(bridge.storage);
      const loaded = await reloaded.load();
      expect(loaded, shape).toBe(json);
      const again = new GameCore({ data: gameData, rng: createSeededRng(7), save: loaded });
      expect(again.serialize()).toBe(json);
      expect((JSON.parse(loaded ?? '{}') as { v: number }).v).toBe(config.save.schemaVersion);
    }
  });

  it('платформа вернула уже разобранный объект — он снова становится строкой сейва', async () => {
    const { bridge, storage } = setup();
    bridge.stored.set(SAVE_KEY, { v: 1, dust: 42 });
    expect(JSON.parse((await storage.load()) ?? 'null')).toEqual({ v: 1, dust: 42 });
  });

  it('битый JSON, не объект и сбой чтения — новый игрок с записью в консоль', async () => {
    for (const broken of ['{"v":1,', 'not json', '[1,2]', '42', 17, true]) {
      const { bridge, storage, warnings } = setup();
      bridge.stored.set(SAVE_KEY, broken);
      expect(await storage.load(), String(broken)).toBeNull();
      expect(warnings).toHaveLength(1);
    }
    const { bridge, storage, warnings } = setup();
    bridge.storageFails = true;
    expect(await storage.load()).toBeNull();
    expect(warnings).toHaveLength(1);
  });

  it('сбой записи — предупреждение и отказ обещания (решает планировщик), игра не падает', async () => {
    const { bridge, storage, warnings } = setup();
    bridge.storageFails = true;
    await expect(storage.save('{"v":1}')).rejects.toThrow('storage down');
    expect(warnings).toHaveLength(1);
  });

  it('valueFromGet и saveJsonFrom: формы ответа и проверка значения', () => {
    expect(valueFromGet(['a'], 'save')).toBe('a');
    expect(valueFromGet([null], 'save')).toBeNull();
    expect(valueFromGet([], 'save')).toBeNull();
    expect(valueFromGet({ save: 'a' }, 'save')).toBe('a');
    expect(valueFromGet({ save: null }, 'save')).toBeNull();
    expect(valueFromGet(undefined, 'save')).toBeNull();
    expect(saveJsonFrom('{"v":1}')).toBe('{"v":1}');
    expect(saveJsonFrom({ v: 1 })).toBe('{"v":1}');
    expect(saveJsonFrom('oops')).toBeNull();
  });
});
