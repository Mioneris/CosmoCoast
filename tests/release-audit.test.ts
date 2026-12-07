// Геометрия и разбор PNG для release-audit (tools/release-audit): числа аудита совпадают с раскладкой игры.
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { HUD_LAYOUT, PAUSE_LAYOUT, SCREEN_LAYOUT, ZONE as GAME_ZONE, hudButtonBoxes, layoutFor } from '../src/game/layout';
import { config } from '../src/data';
import { landscapeField } from '../src/core/flight/field';
import { HUD_BOXES, TAP, WINDOWS, ZONE, boxInWindow, closePointInWindow, hudBoxesFor, hudFitOf, insideWindow, orientationOf, tapPointsFor, toWindow, zoneInWindow, zoneWidthOf } from '../tools/release-audit/hud-points.mjs';
import { decodePng } from '../tools/release-audit/png.mjs';

describe('release-audit: геометрия', () => {
  it('зона и коробки HUD те же, что в game/layout.ts', () => {
    expect(ZONE).toEqual({ width: GAME_ZONE.width, height: GAME_ZONE.height });
    const boxes = hudButtonBoxes();
    expect(HUD_BOXES.pause).toEqual(boxes.pause);
    expect(HUD_BOXES.sound).toEqual(boxes.sound);
    expect(HUD_BOXES.atlas).toEqual(boxes.atlas);
    expect(HUD_BOXES.themes).toEqual(boxes.themes);
    const { dust, sectorChip } = HUD_LAYOUT;
    expect(HUD_BOXES.dust).toEqual({ x: dust.cx - dust.width / 2, y: dust.cy - dust.height / 2, width: dust.width, height: dust.height });
    expect(HUD_BOXES.sectorChip).toEqual({ x: sectorChip.x, y: sectorChip.y, width: sectorChip.width, height: sectorChip.height });
  });

  it('точки нажатия — центры кнопок игры', () => {
    expect(TAP.firstBody).toEqual({ x: config.onboarding.firstBody.x, y: config.onboarding.firstBody.y });
    expect(TAP.pause).toEqual({ x: HUD_LAYOUT.pause.cx, y: HUD_LAYOUT.pause.cy });
    expect(TAP.sound).toEqual({ x: HUD_LAYOUT.sound.cx, y: HUD_LAYOUT.sound.cy });
    expect(TAP.atlas).toEqual({ x: HUD_LAYOUT.atlas.cx, y: HUD_LAYOUT.atlas.cy });
    expect(TAP.discovery).toEqual({ x: HUD_LAYOUT.discovery.cx, y: HUD_LAYOUT.discovery.cy });
    expect(TAP.close).toEqual({ x: SCREEN_LAYOUT.close.cx, y: SCREEN_LAYOUT.close.cy });
    expect(TAP.resume).toEqual({ x: PAUSE_LAYOUT.resume.cx, y: PAUSE_LAYOUT.resume.cy });
  });

  it('ландшафтные коробки и точки аудита совпадают с layoutFor', () => {
    const wins: readonly (readonly [number, number])[] = [[1280, 720], [1920, 1080], [2560, 1080], [844, 390]];
    for (const [w, h] of wins) {
      expect(orientationOf(w, h)).toBe('landscape');
      const W = zoneWidthOf(w, h);
      const set = layoutFor('landscape', W, hudFitOf(w, h));
      const boxes = hudButtonBoxes(set.hud);
      const hb = hudBoxesFor(w, h);
      expect(hb.pause).toEqual(boxes.pause);
      expect(hb.sound).toEqual(boxes.sound);
      expect(hb.atlas).toEqual(boxes.atlas);
      expect(hb.themes).toEqual(boxes.themes);
      expect(hb.dust).toEqual({ x: set.hud.dust.cx - set.hud.dust.width / 2, y: set.hud.dust.cy - set.hud.dust.height / 2, width: set.hud.dust.width, height: set.hud.dust.height });
      expect(hb.sectorChip).toEqual({ x: set.hud.sectorChip.x, y: set.hud.sectorChip.y, width: set.hud.sectorChip.width, height: set.hud.sectorChip.height });
      const tap = tapPointsFor(w, h);
      expect(tap.pause).toEqual({ x: set.hud.pause.cx, y: set.hud.pause.cy });
      expect(tap.sound).toEqual({ x: set.hud.sound.cx, y: set.hud.sound.cy });
      expect(tap.atlas).toEqual({ x: set.hud.atlas.cx, y: set.hud.atlas.cy });
      expect(tap.discovery).toEqual({ x: set.hud.discovery.cx, y: set.hud.discovery.cy });
      expect(tap.resume).toEqual({ x: set.pause.resume.cx, y: set.pause.resume.cy });
      expect(tap.firstBody).toEqual(landscapeField(config.flight, W).firstBody);
    }
    expect(orientationOf(412, 915)).toBe('portrait');
    expect(closePointInWindow(1280, 720).y).toBeCloseTo(40 * (720 / 540));
    expect(closePointInWindow(1280, 720).x).toBeCloseTo((960 - 56) * (720 / 540));
  });

  it('зона вписана по меньшей стороне и стоит по центру окна; HUD внутри окна во всех окнах проверки', () => {
    expect(zoneInWindow(540, 960)).toEqual({ scale: 1, left: 0, top: 0 });
    // ландшафт (Ф26): высота зоны 540, ширина по окну в [702, 1260]
    expect(zoneInWindow(1920, 1080)).toMatchObject({ scale: 2, zoneWidth: 960, left: 0, top: 0 });
    expect(zoneInWindow(1280, 720)).toMatchObject({ scale: 720 / 540, zoneWidth: 960, left: 0 });
    expect(toWindow({ x: 630, y: 270 }, 2560, 1080)).toEqual({ x: 1280, y: 540 });
    expect(WINDOWS.map((w) => `${w.width}x${w.height}`)).toEqual(['360x640', '412x915', '640x640', '1280x720', '1920x1080', '2560x1080']);
    for (const win of WINDOWS) {
      for (const box of Object.values(hudBoxesFor(win.width, win.height))) expect(insideWindow(boxInWindow(box, win.width, win.height), win.width, win.height)).toBe(true);
    }
    expect(insideWindow({ x: -5, y: 0, width: 10, height: 10 }, 100, 100)).toBe(false);
    expect(insideWindow({ x: 95, y: 0, width: 10, height: 10 }, 100, 100)).toBe(false);
  });
});

describe('release-audit: PNG', () => {
  const crc = (bytes: Buffer): number => {
    let c = 0xffffffff;
    for (const byte of bytes) {
      c ^= byte;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(Buffer.concat([Buffer.from(type, 'ascii'), body])));
    return Buffer.concat([head, Buffer.from(type, 'ascii'), body, tail]);
  };
  /** PNG 3×2 RGB: строки с фильтрами Sub (1) и Up (2). */
  const sample = (): Buffer => {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(3, 0);
    header.writeUInt32BE(2, 4);
    header.set([8, 2, 0, 0, 0], 8);
    const rows = Buffer.from([1, 10, 20, 30, 5, 5, 5, 5, 5, 5, 2, 1, 2, 3, 1, 2, 3, 1, 2, 3]);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  };

  it('разбирает размер и пиксели с фильтрами строк', () => {
    const png = decodePng(sample());
    expect([png.width, png.height]).toEqual([3, 2]);
    expect(png.at(0, 0)).toEqual([10, 20, 30]);
    expect(png.at(2, 0)).toEqual([20, 30, 40]);
    expect(png.at(0, 1)).toEqual([11, 22, 33]);
    expect(png.at(2, 1)).toEqual([21, 32, 43]);
    // координаты за краем прижимаются к краю
    expect(png.at(99, 99)).toEqual([21, 32, 43]);
  });

  it('не PNG — ошибка', () => {
    expect(() => decodePng(Buffer.from('не png'))).toThrow(/PNG/);
  });
});
