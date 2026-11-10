// Прыжок и rewarded в игровом слое: оверлей, строка сектора «Поехали!», таймлайн гиперпрыжка,
// видимость кнопок rewarded, таймер ×2 (docs/STYLE.md, «Оверлей прыжка», «Гиперпрыжок, 1.5 с»; spec «Прыжок»).
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data';
import { hyperjumpFrame, hyperjumpPhase, nebulaStartMs, type HyperjumpParams } from '../../src/game/model/hyperjump-timeline';
import { jumpOverlayView } from '../../src/game/model/jump-overlay-model';
import { formatTimer, rewardedView } from '../../src/game/model/rewarded-model';
import { sectorRowView } from '../../src/game/model/shop-model';
import { outcomeOf } from '../../src/game/rewarded-flow';
import { makeCore, saveJson } from '../core/helpers';

const total = config.jump.hyperjumpSec * 1000;
const params: HyperjumpParams = { totalMs: total, flashAlphaMax: config.jump.flashAlphaMax, zoomMax: config.jump.zoomMax };
const frameAt = (ms: number, p: HyperjumpParams = params) => hyperjumpFrame(ms, p);
const samples = Array.from({ length: 301 }, (_, i) => i * 5);

describe('заголовок оверлея: название вместо номера', () => {
  it('ui.jump.title в обеих локалях с {name}, без {n}', async () => {
    for (const lang of ['ru', 'en']) {
      const loc = (await import(`../../locales/${lang}.json`)).default as Record<string, string>;
      expect(loc['ui.jump.title']).toContain('{name}');
      expect(loc['ui.jump.title']).not.toContain('{n}');
      expect(loc['ui.jump.noOthers']).toBeUndefined();
    }
  });
});

describe('модель оверлея прыжка', () => {
  it('«Редкая находка» — только если ядро предлагает и rewarded доступен', () => {
    const info = { target: 2, sameSector: false, mode: 'fly' as const, rareFindOffered: true };
    expect(jumpOverlayView(info, true).showRareFind).toBe(true);
    expect(jumpOverlayView(info, false).showRareFind).toBe(false);
    expect(jumpOverlayView({ ...info, rareFindOffered: false }, true).showRareFind).toBe(false);
  });

  it('buy → цена на кнопке, без строки «ещё N»; fly с нехваткой → строка need', () => {
    const buy = jumpOverlayView({ target: 3, sameSector: false, mode: 'buy', price: 500, rareFindOffered: false }, true);
    expect(buy).toEqual({ target: 3, mode: 'buy', price: 500, need: null, showRareFind: false });
    const fly = jumpOverlayView({ target: 2, sameSector: true, mode: 'fly', need: 490, needSector: 3, rareFindOffered: false }, true);
    expect(fly).toEqual({ target: 2, mode: 'fly', price: null, need: { sector: 3, n: 490 }, showRareFind: false });
  });

  it('по JumpReady ядра: открыт один сектор → sameSector; открыты два → цель 2 и редкая находка', () => {
    const full = { species: { 'comet-ice': 1 }, jumpProgress: config.jump.progressTarget - 1 };
    const one = makeCore(saveJson({ ...full, jumpProgress: config.jump.progressTarget }));
    const ready = one.openJumpOverlay().find((e) => e.type === 'JumpReady');
    expect(ready).toMatchObject({ target: 1, sameSector: true, mode: 'fly', need: 120, needSector: 2 });
    const two = makeCore(saveJson({ ...full, jumpProgress: config.jump.progressTarget, sectors: [1, 2] }));
    const next = two.openJumpOverlay().find((e) => e.type === 'JumpReady');
    expect(next).toMatchObject({ target: 2, sameSector: false, mode: 'fly', rareFindOffered: true });
    if (next?.type !== 'JumpReady') throw new Error('нет JumpReady');
    expect(jumpOverlayView(next, true).showRareFind).toBe(true);
  });
});

describe('строка сектора: «Поехали!»', () => {
  const price = config.sectors[1]?.price ?? 0;

  it('куплен и не посещён → go; после перезагрузки или прилёта → open/here', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price }));
    expect(core.sectorRows().map(sectorRowView)[1]).toMatchObject({ action: 'buy', dimmed: false });
    core.buySector(2);
    expect(core.sectorRows().map(sectorRowView)[1]).toMatchObject({ action: 'go' });
    expect(core.sectorRows().map(sectorRowView)[0]).toMatchObject({ action: 'here' });
    expect(makeCore(core.serialize()).sectorRows().map(sectorRowView)[1]).toMatchObject({ action: 'fly' });
  });

  it('следующий сектор после покупки — «Купить» (α .5, пока не хватает пыли)', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, dust: price }));
    core.buySector(2);
    expect(core.sectorRows().map(sectorRowView)[2]).toMatchObject({ action: 'buy', dimmed: true });
  });
});

describe('таймлайн гиперпрыжка (STYLE «Гиперпрыжок, 1.5 с»)', () => {
  it('начало: штрихи ×1, скорость ×1, ничего не светится', () => {
    expect(frameAt(0)).toMatchObject({ phase: 'accelerate', streakLength: 1, speed: 1, glowAlpha: 0, zoom: 1, vignetteAlpha: 0, flashAlpha: 0, labelAlpha: 0 });
  });

  it('0.00–0.30: штрихи ×1 → ×14 и скорость ×1 → ×12 по ease-in, монотонно', () => {
    let prevLen = 0;
    let prevSpeed = 0;
    for (const ms of samples.filter((m) => m <= 300)) {
      const f = frameAt(ms);
      expect(f.streakLength).toBeGreaterThanOrEqual(prevLen);
      expect(f.speed).toBeGreaterThanOrEqual(prevSpeed);
      prevLen = f.streakLength;
      prevSpeed = f.speed;
    }
    expect(frameAt(300)).toMatchObject({ streakLength: 14, speed: 12 });
    // ease-in: к середине разгона штрихи заметно короче линейной середины
    expect(frameAt(150).streakLength).toBeLessThan(1 + 13 / 2);
  });

  it('0.30–1.00: glow до .55, zoom до config.jump.zoomMax, виньетка .35', () => {
    expect(frameAt(300)).toMatchObject({ glowAlpha: 0, zoom: 1, vignetteAlpha: 0 });
    const mid = frameAt(650);
    expect(mid.glowAlpha).toBeCloseTo(0.275, 5);
    expect(mid.phase).toBe('cruise');
    const peak = frameAt(1000);
    expect(peak.glowAlpha).toBeCloseTo(0.55, 5);
    expect(peak.vignetteAlpha).toBeCloseTo(0.35, 5);
    expect(peak.zoom).toBeCloseTo(config.jump.zoomMax, 5);
  });

  it('zoom никогда не выше config.jump.zoomMax (≤ 1.06), glow ≤ .55, виньетка ≤ .35', () => {
    for (const ms of samples) {
      const f = frameAt(ms);
      expect(f.zoom).toBeLessThanOrEqual(config.jump.zoomMax + 1e-9);
      expect(f.glowAlpha).toBeLessThanOrEqual(0.55 + 1e-9);
      expect(f.vignetteAlpha).toBeLessThanOrEqual(0.35 + 1e-9);
    }
    expect(config.jump.zoomMax).toBeLessThanOrEqual(1.06);
  });

  it('1.00–1.20: одна белая вспышка α ≤ .6 без мерцания (один горб: рост, пик в 1.10, спад)', () => {
    const flashes = samples.map((m) => frameAt(m).flashAlpha);
    const lit = flashes.map((a, i) => ({ a, ms: i * 5 })).filter((x) => x.a > 0);
    expect(lit[0]?.ms).toBeGreaterThanOrEqual(1000);
    expect(lit[lit.length - 1]?.ms).toBeLessThanOrEqual(1200);
    expect(Math.max(...flashes)).toBeCloseTo(config.jump.flashAlphaMax, 5);
    expect(Math.max(...flashes)).toBeLessThanOrEqual(0.6 + 1e-9);
    let direction = 1;
    let reversals = 0;
    for (let i = 1; i < flashes.length; i++) {
      const prev = flashes[i - 1] ?? 0;
      const cur = flashes[i] ?? 0;
      if (cur === prev) continue;
      const d = cur > prev ? 1 : -1;
      if (d !== direction) {
        reversals += 1;
        direction = d;
      }
    }
    expect(reversals).toBe(1);
    expect(frameAt(1100).flashAlpha).toBeCloseTo(config.jump.flashAlphaMax, 5);
    expect(frameAt(1200).flashAlpha).toBe(0);
    expect(frameAt(1300).flashAlpha).toBe(0);
  });

  it('надпись: фейд-ин на 1.00–1.20, держится, гаснет к концу', () => {
    expect(frameAt(900).labelAlpha).toBe(0);
    expect(frameAt(1100).labelAlpha).toBeCloseTo(0.5, 5);
    expect(frameAt(1200).labelAlpha).toBe(1);
    expect(frameAt(1300).labelAlpha).toBe(1);
    expect(frameAt(1500).labelAlpha).toBe(0);
  });

  it('1.20–1.50: штрихи сжимаются обратно в точки, свечение и зум гаснут', () => {
    expect(frameAt(1200).streakLength).toBe(14);
    expect(frameAt(1350).streakLength).toBeCloseTo(7.5, 5);
    const end = frameAt(1500);
    expect(end).toMatchObject({ phase: 'done', streakLength: 1, speed: 1, glowAlpha: 0, zoom: 1, vignetteAlpha: 0 });
  });

  it('фазы по времени и порядок: accelerate → cruise → flash → settle → done', () => {
    expect([0, 299, 300, 999, 1000, 1199, 1200, 1499, 1500].map((m) => hyperjumpPhase(m, total))).toEqual([
      'accelerate', 'accelerate', 'cruise', 'cruise', 'flash', 'flash', 'settle', 'settle', 'done',
    ]);
  });

  it('при другой длительности фазы масштабируются, таблица остаётся той же', () => {
    const slow: HyperjumpParams = { ...params, totalMs: 3000 };
    expect(frameAt(1500, slow)).toEqual(frameAt(750));
    expect(hyperjumpPhase(3000, 3000)).toBe('done');
  });

  it('туманность нового сектора наплывает 400 мс и кончается к концу прыжка', () => {
    expect(nebulaStartMs(total, 400)).toBe(1100);
    expect(nebulaStartMs(300, 400)).toBe(0);
  });
});

describe('rewarded в HUD: видимость кнопок', () => {
  const status = (chargeFull: boolean, active = false, remainingMs = 0, discoveryAvailable = true, discoveryPending = false) => ({ chargeFull, discoveryAvailable, discoveryPending, doubleDust: { active, remainingMs } });

  it('без доступной рекламы «Новый вид» (с кольцом) и «×2» скрыты', () => {
    expect(rewardedView(status(true), false)).toMatchObject({ discoveryVisible: false, discoveryReady: false, doubleOffer: false });
  });

  it('реклама доступна: кольцо видно всегда, «готово» — при полном заряде; «×2» — пока не активно', () => {
    expect(rewardedView(status(false), true)).toMatchObject({ discoveryVisible: true, discoveryReady: false, doubleOffer: true, doubleActive: false });
    expect(rewardedView(status(true), true)).toMatchObject({ discoveryVisible: true, discoveryReady: true });
  });

  it('«Новый вид»: без неоткрытых видов в пуле кнопка скрыта даже при полном заряде; пока награда ждёт тела — не готова', () => {
    expect(rewardedView(status(true, false, 0, false), true)).toMatchObject({ discoveryVisible: false, discoveryReady: false, doubleOffer: true });
    expect(rewardedView(status(true, false, 0, true, true), true)).toMatchObject({ discoveryVisible: true, discoveryReady: false });
  });

  it('активный эффект: «×2 m:ss» показывается и без рекламы, кнопка предложения скрыта', () => {
    expect(rewardedView(status(false, true, 161_000), true)).toMatchObject({ doubleOffer: false, doubleActive: true, doubleTimer: '2:41' });
    expect(rewardedView(status(false, true, 161_000), false)).toMatchObject({ doubleOffer: false, doubleActive: true });
  });

  it('формат таймера: секунды округляются вверх, 180 с = 3:00, ноль = 0:00', () => {
    expect(formatTimer(180_000)).toBe('3:00');
    expect(formatTimer(179_001)).toBe('3:00');
    expect(formatTimer(59_000)).toBe('0:59');
    expect(formatTimer(1)).toBe('0:01');
    expect(formatTimer(0)).toBe('0:00');
    expect(formatTimer(-5)).toBe('0:00');
  });

  it('таймер ×2 по ядру стоит без tick (пауза, атлас, «Темы», оверлей) и идёт с tick', () => {
    const core = makeCore(saveJson({ species: { 'comet-ice': 1 }, jumpProgress: config.jump.progressTarget }));
    core.grantRewarded({ kind: 'doubleDust' });
    core.openJumpOverlay();
    core.openAtlas();
    core.closeAtlas();
    const before = core.status().doubleDust.remainingMs;
    expect(formatTimer(before)).toBe('3:00');
    core.tick(1000);
    expect(formatTimer(core.status().doubleDust.remainingMs)).toBe('2:59');
  });
});

describe('исходы рекламы', () => {
  it('награда только при watched; отказ — молча, ошибка и недоступность — «не удалось»', () => {
    expect(outcomeOf('watched')).toBe('granted');
    expect(outcomeOf('closed')).toBe('closed');
    expect(outcomeOf('error')).toBe('failed');
    expect(outcomeOf('unavailable')).toBe('failed');
  });
});
