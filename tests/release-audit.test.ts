// Геометрия и разбор PNG для release-audit (tools/release-audit): числа аудита совпадают с раскладкой игры.
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { HUD_LAYOUT, PAUSE_LAYOUT, SCREEN_LAYOUT, ZONE as GAME_ZONE, hudButtonBoxes } from '../src/game/layout';
import { config } from '../src/data';
import { HUD_BOXES, TAP, WINDOWS, ZONE, boxInWindow, insideWindow, toWindow, zoneInWindow } from '../tools/release-audit/hud-points.mjs';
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

  it('зона вписана по меньшей стороне и стоит по центру окна; HUD внутри окна во всех окнах проверки', () => {
    expect(zoneInWindow(540, 960)).toEqual({ scale: 1, left: 0, top: 0 });
    expect(zoneInWindow(1920, 1080)).toEqual({ scale: 1.125, left: (1920 - 540 * 1.125) / 2, top: 0 });
    expect(toWindow({ x: 270, y: 480 }, 2560, 1080)).toEqual({ x: 1280, y: 540 });
    expect(WINDOWS.map((w) => `${w.width}x${w.height}`)).toEqual(['360x640', '412x915', '640x640', '1280x720', '1920x1080', '2560x1080']);
    for (const win of WINDOWS) {
      for (const box of Object.values(HUD_BOXES)) expect(insideWindow(boxInWindow(box, win.width, win.height), win.width, win.height)).toBe(true);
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
