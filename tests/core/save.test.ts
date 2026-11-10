import { describe, expect, it } from 'vitest';
import { ManualClock } from '../../src/core/clock';
import { AutosaveGate } from '../../src/core/save/autosave';
import { newProgress, parseSave, parseSaveJson, serializeSave } from '../../src/core/save/save';
import { MemoryStorage } from '../../src/services/local/memory-storage';
import { catalog, config, data, makeCore, saveJson, speciesUpTo } from './helpers';

const firstTrack = data.tracks[0]?.id;

describe('сейв: схема v1', () => {
  it('новый игрок: сектор 1, бесплатные темы, первый трек, флаги сняты', () => {
    const p = newProgress(data);
    expect(p.sectors).toEqual([1]);
    expect(p.themes).toEqual(data.themes.filter((t) => t.price === 0).map((t) => t.id));
    expect(p.music).toEqual({ owned: [firstTrack], current: firstTrack });
    expect(Object.values(p.flags).every((f) => f === false)).toBe(true);
    expect(parseSaveJson(null, data, catalog)).toEqual(p);
    expect(parseSaveJson('{битый', data, catalog)).toEqual(p);
  });

  it('купленные виды и сектора не теряются при save → load', () => {
    const before = makeCore(saveJson({ dust: 5000, species: speciesUpTo(3), sectors: [1, 2, 3] }));
    before.buySector(4);
    before.closeAtlas();
    before.buyTheme('aurora');
    const json = before.serialize();
    const after = makeCore(json, 2);
    expect(after.snapshot()).toEqual(before.snapshot());
    expect(after.snapshot().sectors).toEqual([1, 2, 3, 4]);
    expect(Object.keys(after.snapshot().species).length).toBe(27);
    expect(after.snapshot().themes).toContain('aurora');
  });

  it('неизвестный id в сейве игнорируется (вид, сектор, тема, трек)', () => {
    const p = parseSave(
      { v: 1, species: { 'comet-ice': 2, 'no-such': 5 }, sectors: [1, 9], themes: ['nope'], theme: 'nope', music: { owned: ['ghost'], current: 'ghost' } },
      data,
      catalog,
    );
    expect(p.species).toEqual({ 'comet-ice': 2 });
    expect(p.sectors).toEqual([1]);
    expect(p.themes).not.toContain('nope');
    expect(p.theme).toBe(data.themes[0]?.id);
    expect(p.music.current).toBe(firstTrack);
  });

  it('сейв без поля music даёт первый трек', () => {
    const p = parseSave({ v: 1, dust: 10 }, data, catalog);
    expect(p.music).toEqual({ owned: [firstTrack], current: firstTrack });
  });

  it('music.current вне owned — первый открытый', () => {
    const second = data.tracks[1]?.id;
    const p = parseSave({ music: { owned: [second], current: data.tracks[2]?.id } }, data, catalog);
    expect(p.music.owned).toEqual([firstTrack, second]);
    expect(p.music.current).toBe(firstTrack);
  });

  it('инварианты: текущий сектор и тема — из открытых, сектора 1..max, числа в границах', () => {
    const p = parseSave(
      { sectors: [3], sector: 5, theme: 'synthwave', themes: [], dust: -5, charge: 9999, jumpProgress: 999, sound: 'да', flags: { firstJump: true, junk: true } },
      data,
      catalog,
    );
    expect(p.sectors).toEqual([1, 2, 3]);
    expect(p.sector).toBe(1);
    expect(p.theme).toBe(data.themes[0]?.id);
    expect(p.dust).toBe(0);
    expect(p.charge).toBe(config.discovery.chargeThreshold);
    expect(p.jumpProgress).toBe(config.jump.progressTarget);
    expect(p.sound).toBe(true);
    expect(p.flags.firstJump).toBe(true);
    expect(Object.keys(p.flags)).not.toContain('junk');
  });

  it('pity и сессия в сейв не пишутся: только поля схемы', () => {
    const json = JSON.parse(serializeSave(newProgress(data), 1)) as Record<string, unknown>;
    expect(Object.keys(json).sort()).toEqual(
      ['v', 'dust', 'charge', 'sound', 'species', 'sectors', 'sector', 'jumpProgress', 'themes', 'theme', 'music', 'flags'].sort(),
    );
  });
});

describe('несохранённые изменения и автосейв', () => {
  it('GameCore помечает изменения и снимает пометку после markSaved', () => {
    const core = makeCore();
    expect(core.hasUnsavedChanges()).toBe(false);
    core.toggleSound();
    expect(core.hasUnsavedChanges()).toBe(true);
    core.markSaved();
    expect(core.hasUnsavedChanges()).toBe(false);
  });

  it('автосейв не чаще save.autosaveSec и только при изменениях', () => {
    const clock = new ManualClock();
    const gate = new AutosaveGate(clock, config.save.autosaveSec);
    clock.advance(config.save.autosaveSec * 1000 - 1);
    expect(gate.isDue(true)).toBe(false);
    clock.advance(1);
    expect(gate.isDue(false)).toBe(false);
    expect(gate.isDue(true)).toBe(true);
    gate.markSaved();
    expect(gate.isDue(true)).toBe(false);
  });

  it('MemoryStorage: null у нового игрока, отдаёт записанное', async () => {
    const storage = new MemoryStorage();
    expect(await storage.load()).toBeNull();
    const core = makeCore();
    await storage.save(core.serialize());
    expect(makeCore(await storage.load()).snapshot()).toEqual(core.snapshot());
    expect(storage.writes).toBe(1);
  });
});
