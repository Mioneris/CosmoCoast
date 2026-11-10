// События ядра → аналитика (docs/architecture.md, «Аналитика»): имена snake_case, данные плоские.
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../src/core/events';
import { config } from '../../src/data';
import { AnalyticsDirector, analyticsEvents } from '../../src/game/analytics-director';
import { popCues } from '../../src/game/audio-map/audio-map';
import type { AnalyticsData } from '../../src/services/ports';

const atlas = { n: 1, m: 50 } as never;

describe('analyticsEvents', () => {
  it('обучение, прыжок, карточка, тема и трек', () => {
    const events: GameEvent[] = [
      { type: 'HintDismissed', hint: 'tapHint' },
      { type: 'HintDismissed', hint: 'atlasHint' },
      { type: 'HintDismissed', hint: 'jumpHint' },
      { type: 'JumpStarted', from: 1, to: 2, via: 'bar', clearedIds: [] },
      { type: 'CardUnlocked', speciesId: 'moon', tier: 'common', bonus: 10, atlas },
      { type: 'ThemeUnlocked', id: 'dawn', via: 'rewarded' },
      { type: 'TrackUnlocked', id: 'calm-ambient', via: 'dust' },
      { type: 'DustChanged', dust: 5, delta: 1 },
    ];
    expect(analyticsEvents(events, true)).toEqual([
      { name: 'tutorial_step', data: { step: 'tap' } },
      { name: 'tutorial_step', data: { step: 'atlas' } },
      { name: 'tutorial_step', data: { step: 'jump' } },
      { name: 'sector_jump', data: { from: 1, to: 2, via: 'bar' } },
      { name: 'species_found', data: { id: 'moon', tier: 'common' } },
      { name: 'theme_unlocked', data: { id: 'dawn', via: 'rewarded' } },
      { name: 'music_unlocked', data: { id: 'calm-ambient', via: 'dust' } },
    ]);
  });

  it('rewarded_offered — только когда кнопки rewarded видны', () => {
    const events: GameEvent[] = [{ type: 'ChargeFull' }, { type: 'JumpReady', target: 2, sameSector: false, rareFindOffered: true }, { type: 'JumpReady', target: 2, sameSector: false, rareFindOffered: false }];
    expect(analyticsEvents(events, true)).toEqual([
      { name: 'rewarded_offered', data: { kind: 'supernova' } },
      { name: 'rewarded_offered', data: { kind: 'rareFind' } },
    ]);
    expect(analyticsEvents(events, false)).toEqual([]);
  });

  it('имена snake_case, значения — строки, числа, логические', () => {
    const sent: { name: string; data?: AnalyticsData }[] = [];
    const director = new AnalyticsDirector({ send: (name, data) => sent.push(data ? { name, data } : { name }) }, () => true);
    director.handle([{ type: 'ChargeFull' }, { type: 'JumpStarted', from: 2, to: 3, via: 'purchase', clearedIds: [1, 2] }]);
    expect(sent).toHaveLength(2);
    for (const event of sent) {
      expect(event.name).toMatch(/^[a-z]+(_[a-z]+)*$/);
      for (const value of Object.values(event.data ?? {})) expect(['string', 'number', 'boolean']).toContain(typeof value);
    }
  });
});

describe('хвост Ф8: сдвиг высоты по размеру — из config.audio.sizeSemitones', () => {
  it('S, M, L берут сдвиг из данных, а не из кода', () => {
    for (const size of ['S', 'M', 'L'] as const) {
      const [cue] = popCues({ kind: 'planet', tier: 'common', size, wave: null }, config.audio);
      expect(cue?.semitones, size).toBe(config.audio.sizeSemitones[size]);
    }
    const custom = { ...config.audio, sizeSemitones: { S: 1, M: 0, L: -1 } };
    expect(popCues({ kind: 'star', tier: 'common', size: 'S', wave: null }, custom)[0]?.semitones).toBe(1);
    expect(popCues({ kind: 'star', tier: 'common', size: 'L', wave: null }, custom)[0]?.semitones).toBe(-1);
  });
});
