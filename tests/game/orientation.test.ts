// Выбор раскладки по форме окна (Ф26): гистерезис 1,3 / 1,25 из config.orientation.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { landscapeZoneWidth, pickLayout } from '../../src/game/model/orientation';

const cfg = config.orientation;
const win = (aspect: number): [number, number] => [Math.round(aspect * 1000), 1000];

describe('pickLayout', () => {
  it('числа гистерезиса — из config.orientation', () => {
    expect(cfg.landscapeFromAspect).toBe(1.3);
    expect(cfg.portraitBelowAspect).toBe(1.25);
  });

  it('из портрета: 1,29 остаётся портретом, 1,3 — ландшафт', () => {
    expect(pickLayout('portrait', ...win(1.29), cfg)).toBe('portrait');
    expect(pickLayout('portrait', ...win(1.3), cfg)).toBe('landscape');
    expect(pickLayout('portrait', 1.3, 1, cfg)).toBe('landscape');
  });

  it('из ландшафта: 1,25 и выше остаются ландшафтом, обратно только < 1,25', () => {
    expect(pickLayout('landscape', ...win(1.26), cfg)).toBe('landscape');
    expect(pickLayout('landscape', 1.25, 1, cfg)).toBe('landscape');
    expect(pickLayout('landscape', ...win(1.249), cfg)).toBe('portrait');
  });

  it('между порогами раскладка не дрожит: прежняя сохраняется', () => {
    for (const a of [1.26, 1.28, 1.299]) {
      expect(pickLayout('portrait', ...win(a), cfg)).toBe('portrait');
      expect(pickLayout('landscape', ...win(a), cfg)).toBe('landscape');
    }
  });

  it('окна: телефон и ПК, квадрат и 700×540 — портрет, 4:3 и шире — ландшафт', () => {
    const pick = (w: number, h: number): string => pickLayout('portrait', w, h, cfg);
    expect(pick(360, 640)).toBe('portrait');
    expect(pick(412, 915)).toBe('portrait');
    expect(pick(640, 640)).toBe('portrait');
    expect(pick(700, 540)).toBe('portrait');
    expect(pick(640, 480)).toBe('landscape');
    expect(pick(1024, 768)).toBe('landscape');
    expect(pick(844, 390)).toBe('landscape');
    expect(pick(1280, 720)).toBe('landscape');
    expect(pick(2560, 1080)).toBe('landscape');
  });

  it('нулевое и нечисловое окно не меняет раскладку', () => {
    expect(pickLayout('landscape', 0, 0, cfg)).toBe('landscape');
    expect(pickLayout('portrait', Number.NaN, 100, cfg)).toBe('portrait');
  });
});

describe('landscapeZoneWidth', () => {
  it('зажата в [minWidth, maxWidth]', () => {
    expect(landscapeZoneWidth(600, cfg.landscape)).toBe(702);
    expect(landscapeZoneWidth(960, cfg.landscape)).toBe(960);
    expect(landscapeZoneWidth(2000, cfg.landscape)).toBe(1260);
  });
});
