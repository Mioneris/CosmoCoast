import { describe, expect, it } from 'vitest';
import { ManualClock } from '../../src/core/clock';
import type { GameEvent } from '../../src/core/events';
import { config } from '../../src/data';
import { CalmDeck, CalmModel } from '../../src/game/model/calm-model';
import { GameSession } from '../../src/game/session';
import { makeCore } from '../core/helpers';

const calm = (): CalmModel => new CalmModel(config.calm, new CalmDeck(config.calm.count, () => 0.5));

describe('GameSession', () => {
  it('рассылает события команды всем подписчикам, отписка работает', () => {
    const session = new GameSession(makeCore(), new ManualClock(), config.input.guardMs, calm());
    const a: GameEvent[] = [];
    const b: GameEvent[] = [];
    session.subscribe((e) => a.push(...e));
    const off = session.subscribe((e) => b.push(...e));
    session.run((c) => c.tick(16));
    expect(a.some((e) => e.type === 'BodySpawned')).toBe(true);
    off();
    session.run((c) => c.toggleSound());
    expect(a.at(-1)).toEqual({ type: 'SoundChanged', on: false });
    expect(b.some((e) => e.type === 'SoundChanged')).toBe(false);
  });

  it('armGuard глушит ввод на input.guardMs по часам сессии', () => {
    const clock = new ManualClock(1000);
    const session = new GameSession(makeCore(), clock, config.input.guardMs, calm());
    expect(session.inputBlocked()).toBe(false);
    session.armGuard();
    expect(session.inputBlocked()).toBe(true);
    clock.advance(config.input.guardMs);
    expect(session.inputBlocked()).toBe(false);
  });
});
