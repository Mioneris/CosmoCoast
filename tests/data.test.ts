// Проверка данных вместо рантайм-валидатора (docs/architecture.md, «Данные и проверки»).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { config, musicFile, species, themesFile } from '../src/data';
import type { InterstitialPlacement, Kind, SizeClass, Tier } from '../src/data/types';
import { MAX_SHIFT_SEMITONES } from '../src/game/audio-map/audio-map';
import { pentatonicNotes, parseKey } from '../src/game/audio-map/tonality';
import { SOUND_SLOTS, noteSlot } from '../src/services/ports';
import en from '../locales/en.json';
import ru from '../locales/ru.json';

const ROOT = resolve(import.meta.dirname, '..');
const repoFile = (...parts: string[]): boolean => existsSync(resolve(ROOT, ...parts));

const KINDS: readonly Kind[] = ['comet', 'star', 'planet', 'asteroid', 'meteor', 'junk', 'anomaly', 'ship'];
const TIERS: readonly Tier[] = ['common', 'rare', 'legend'];
const SIZES: readonly SizeClass[] = ['S', 'M', 'L'];
const PLACEMENTS: readonly InterstitialPlacement[] = ['jump', 'atlasClose', 'themesClose', 'travel'];
const HEAD_KINDS: readonly Kind[] = ['comet', 'meteor'];
const HEX = /^#[0-9A-Fa-f]{6}$/;
const MAX_BG_LUMINANCE = 0.12; // STYLE: «относительная яркость любого фона темы ≤ 0.12»

const sectorCount = config.sectors.length;
const count = <T>(items: readonly T[], pred: (item: T) => boolean): number => items.filter(pred).length;
const isPositiveInt = (n: number): boolean => Number.isInteger(n) && n > 0;

/** Относительная яркость по WCAG 2.x. */
function relativeLuminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

describe('assets/species.json', () => {
  it('73 вида с уникальными id', () => {
    expect(species).toHaveLength(73);
    expect(new Set(species.map((s) => s.id)).size).toBe(species.length);
  });

  it('тиры 48 / 22 / 3, ★★ только у кораблей', () => {
    expect(count(species, (s) => s.tier === 'common')).toBe(48);
    expect(count(species, (s) => s.tier === 'rare')).toBe(22);
    expect(count(species, (s) => s.tier === 'legend')).toBe(3);
    for (const s of species) {
      expect(TIERS, s.id).toContain(s.tier);
      if (s.tier === 'legend') expect(s.kind, s.id).toBe('ship');
    }
  });

  it('сектора 8 + 10 + 14 + 18 + 23', () => {
    expect(config.sectors.map((sec) => count(species, (s) => s.sector === sec.id))).toEqual([8, 10, 14, 18, 23]);
  });

  it('тип известен, hit_r в пределах бокса, sizes — непустое подмножество S/M/L', () => {
    for (const s of species) {
      expect(KINDS, s.id).toContain(s.kind);
      expect(s.hit_r, s.id).toBeGreaterThan(0);
      expect(s.hit_r, s.id).toBeLessThanOrEqual(50);
      expect(s.sizes.length, s.id).toBeGreaterThan(0);
      expect(new Set(s.sizes).size, s.id).toBe(s.sizes.length);
      for (const size of s.sizes) expect(SIZES, s.id).toContain(size);
    }
  });

  it('голова hx,hy задана у комет и метеоров (64–80) и отсутствует у остальных', () => {
    for (const s of species) {
      if (HEAD_KINDS.includes(s.kind)) {
        for (const v of [s.hx, s.hy]) {
          expect(v, s.id).toBeGreaterThanOrEqual(64);
          expect(v, s.id).toBeLessThanOrEqual(80);
        }
      } else {
        expect([s.hx, s.hy], s.id).toEqual([null, null]);
      }
    }
  });

  it('палитры: 1–2 штуки, четыре цвета #RRGGBB', () => {
    for (const s of species) {
      expect(s.palettes.length, s.id).toBeGreaterThanOrEqual(1);
      expect(s.palettes.length, s.id).toBeLessThanOrEqual(2);
      for (const p of s.palettes) {
        for (const color of [p.base, p.light, p.dark, p.glow]) expect(color, s.id).toMatch(HEX);
      }
    }
  });

  it('у каждого id есть SVG в assets/bodies/', () => {
    for (const s of species) expect(repoFile('assets', 'bodies', `${s.id}.svg`), s.id).toBe(true);
  });
});

describe('config.json: сектора', () => {
  it('id идут 1..N подряд, N = release.sectors', () => {
    expect(config.sectors.map((s) => s.id)).toEqual(Array.from({ length: sectorCount }, (_, i) => i + 1));
    expect(config.release.sectors).toBe(sectorCount);
  });

  it('первый сектор бесплатный, цены растут', () => {
    expect(config.sectors[0]?.price).toBe(0);
    for (let i = 1; i < sectorCount; i++) {
      expect(config.sectors[i]?.price).toBeGreaterThan(config.sectors[i - 1]?.price ?? Infinity);
    }
  });

  it('сектор каждого вида есть в config.sectors, у каждого сектора есть виды и эмблема', () => {
    const ids = new Set<number>(config.sectors.map((s) => s.id));
    for (const s of species) expect(ids.has(s.sector), s.id).toBe(true);
    for (const sec of config.sectors) {
      expect(count(species, (s) => s.sector === sec.id), `sector ${sec.id}`).toBeGreaterThan(0);
      expect(repoFile('assets', 'emblems', `${sec.emblem}.svg`), sec.emblem).toBe(true);
    }
  });
});

describe('config.json: темп секторов (sectorTempo)', () => {
  const { spawnIntervalFactor, lifeFactor, sizeWeight } = config.sectorTempo;
  const series: Record<string, readonly number[]> = {
    spawnIntervalFactor,
    lifeFactor,
    'sizeWeight.S': sizeWeight.S,
    'sizeWeight.M': sizeWeight.M,
    'sizeWeight.L': sizeWeight.L,
  };

  it('каждый массив длиной ровно в число секторов, значения > 0', () => {
    for (const [name, values] of Object.entries(series)) {
      expect(values, name).toHaveLength(sectorCount);
      for (const v of values) expect(v, name).toBeGreaterThan(0);
    }
  });

  it('интервал спавна и жизнь тела не растут с сектором', () => {
    for (const [name, values] of Object.entries({ spawnIntervalFactor, lifeFactor })) {
      for (let i = 1; i < values.length; i++) {
        expect(values[i], `${name}[${i}]`).toBeLessThanOrEqual(values[i - 1] ?? -Infinity);
      }
    }
  });
});

describe('config.json: дозатор новых видов', () => {
  it('spawn.newCardGapSec — неотрицательные числа, по одному на сектор', () => {
    const gaps = config.spawn.newCardGapSec;
    expect(Array.isArray(gaps)).toBe(true);
    expect(gaps).toHaveLength(config.sectors.length);
    for (const g of gaps) {
      expect(Number.isFinite(g)).toBe(true);
      expect(g).toBeGreaterThanOrEqual(0);
    }
    expect(gaps[0]).toBe(0);
  });
});

describe('config.json: онбординг, цели, реклама, ввод, звук', () => {
  it('onboarding.firstBodySpeciesId есть в species.json и лежит в секторе 1', () => {
    const first = species.find((s) => s.id === config.onboarding.firstBodySpeciesId);
    expect(first).toBeDefined();
    expect(first?.sector).toBe(1);
  });

  it('onboarding.firstBody: x, y внутри зоны конечных точек (вне прямоугольника «×2»), size из sizes вида', () => {
    const { firstBody, firstBodySpeciesId } = config.onboarding;
    const { endZone } = config.flight;
    expect(firstBody.x).toBeGreaterThanOrEqual(endZone.xMin);
    expect(firstBody.x).toBeLessThanOrEqual(endZone.xMax);
    expect(firstBody.y).toBeGreaterThanOrEqual(endZone.yMin);
    expect(firstBody.y).toBeLessThanOrEqual(endZone.yMax);
    expect(firstBody.x > endZone.excluded.xMin && firstBody.y < endZone.excluded.yMax).toBe(false);
    const first = species.find((s) => s.id === firstBodySpeciesId);
    expect(first?.sizes).toContain(firstBody.size);
  });

  it('flight.satellites: целые 0 ≤ min ≤ max, ringIds — планеты из species.json', () => {
    const { planet, ring, ringIds } = config.flight.satellites;
    for (const [name, r] of Object.entries({ planet, ring })) {
      expect(Number.isInteger(r.min) && Number.isInteger(r.max), name).toBe(true);
      expect(r.min, name).toBeGreaterThanOrEqual(0);
      expect(r.max, name).toBeGreaterThanOrEqual(r.min);
    }
    expect(ringIds.length).toBeGreaterThan(0);
    for (const id of ringIds) expect(species.find((s) => s.id === id)?.kind, id).toBe('planet');
  });

  it('render.maxDevicePixelRatio в [1, 4], particles.max — положительное целое', () => {
    expect(config.render.maxDevicePixelRatio).toBeGreaterThanOrEqual(1);
    expect(config.render.maxDevicePixelRatio).toBeLessThanOrEqual(4);
    expect(isPositiveInt(config.particles.max)).toBe(true);
  });

  it('onboarding.hints и input.guardMs — положительные целые', () => {
    for (const [name, v] of Object.entries(config.onboarding.hints)) expect(isPositiveInt(v), name).toBe(true);
    expect(isPositiveInt(config.input.guardMs)).toBe(true);
  });

  it('balanceTargets.firstTenMinutes достижимы по данным', () => {
    const { minSector, minCards, minutes } = config.balanceTargets.firstTenMinutes;
    expect(minutes).toBeGreaterThan(0);
    expect(minSector).toBeGreaterThanOrEqual(1);
    expect(minSector).toBeLessThanOrEqual(config.release.sectors);
    expect(minCards).toBeGreaterThan(0);
    expect(minCards).toBeLessThanOrEqual(count(species, (s) => s.sector <= minSector));
  });

  it('Ф10а: discovery, ads.waitMs, analytics.maxEventsPerMinute, release.maxArchiveBytes заданы; supernova и её подписи нет', () => {
    expect(isPositiveInt(config.discovery.chargeThreshold)).toBe(true);
    expect(config.discovery.lifeFactor).toBeGreaterThanOrEqual(1);
    expect(isPositiveInt(config.ads.waitMs.start)).toBe(true);
    expect(isPositiveInt(config.ads.waitMs.load)).toBe(true);
    expect(config.ads.waitMs.load).toBeGreaterThan(config.ads.waitMs.start);
    expect(isPositiveInt(config.analytics.maxEventsPerMinute)).toBe(true);
    expect(isPositiveInt(config.release.maxArchiveBytes)).toBe(true);
    expect('supernova' in config).toBe(false);
    for (const locale of [en, ru] as Record<string, string>[]) {
      expect(locale['ui.rewarded.discovery']).toBeTruthy();
      expect('ui.rewarded.supernova' in locale).toBe(false);
    }
  });

  it('ads.interstitialPlacements ⊆ {jump, atlasClose, themesClose, travel}, requireFirstJump ⊆ placements; travel — в обоих списках (spec: перелёт, первая минута чистая)', () => {
    const { interstitialPlacements, requireFirstJump } = config.ads;
    for (const p of interstitialPlacements) expect(PLACEMENTS).toContain(p);
    for (const p of requireFirstJump) expect(interstitialPlacements).toContain(p);
    expect(interstitialPlacements).toContain('travel');
    expect(requireFirstJump).toContain('travel');
  });

  it('у каждого слота звука есть файл OGG и MP3; старых pop-<тип> нет', () => {
    for (const slot of SOUND_SLOTS) for (const ext of ['ogg', 'mp3']) expect(repoFile('assets', 'audio', 'sfx', `${slot}.${ext}`), `${slot}.${ext}`).toBe(true);
    for (const kind of ['comet', 'star', 'planet', 'asteroid', 'meteor', 'junk', 'anomaly']) expect(repoFile('assets', 'audio', 'sfx', `pop-${kind}.ogg`), kind).toBe(false);
  });

  it('audio.newCard: delayMs ≥ 0 (с Ф24 мотив без ноты тапа), noteGapMs > 0, нет слота ui-new-card, громкость мотива ≤ 0 дБ и не тише ноты тапа более чем на 1 дБ', () => {
    const { newCard, melody, slotGainDb } = config.audio;
    expect(newCard.delayMs).toBeGreaterThanOrEqual(0);
    expect(newCard.noteGapMs).toBeGreaterThan(0);
    expect(newCard.gainDb).toBeLessThanOrEqual(0);
    expect(newCard.gainDb).toBeGreaterThanOrEqual(melody.gainDb - 1);
    expect(Object.keys(slotGainDb)).not.toContain('ui-new-card');
  });

  it('audio.accent: gainDb ≤ 0 и не громче ноты тапа более чем на 1 дБ; sparkDelayMs.legend > 0', () => {
    const { accent, melody, sparkDelayMs } = config.audio;
    expect(accent.gainDb).toBeLessThanOrEqual(0);
    expect(accent.gainDb).toBeLessThanOrEqual(melody.gainDb + 1);
    expect(sparkDelayMs.legend).toBeGreaterThan(0);
  });

  it('audio.melody: веса шага > 0, ступени регистра S выше L, арпеджио ≥ 2 нот, nota-усиление ≤ 0 дБ', () => {
    const { melody, legendArp } = config.audio;
    expect(melody.stepWeights.length).toBe(2);
    for (const w of melody.stepWeights) expect(w).toBeGreaterThan(0);
    expect(melody.registerSteps.S).toBeGreaterThan(melody.registerSteps.M);
    expect(melody.registerSteps.L).toBeLessThan(melody.registerSteps.M);
    expect(melody.gainDb).toBeLessThanOrEqual(0);
    expect(Number.isInteger(legendArp.notes) && legendArp.notes >= 2).toBe(true);
  });

  it('music.json: у каждого трека key разбирается, ноты тапа в наборе C4…C6, tuneCents в пределах ±2 полутонов', () => {
    for (const track of musicFile.tracks) {
      const notes = pentatonicNotes(parseKey(track.key));
      expect(notes.length, track.id).toBeGreaterThanOrEqual(10);
      for (const midi of notes) expect(SOUND_SLOTS, track.id).toContain(noteSlot(midi));
      expect(Math.abs(track.tuneCents ?? 0) / 100, track.id).toBeLessThanOrEqual(MAX_SHIFT_SEMITONES);
    }
    expect(musicFile.tracks.find((t) => t.id === 'space-echo')?.tuneCents).toBe(-41);
  });
});

describe('themes.json', () => {
  const { themes } = themesFile;

  it('id уникальны, первая тема — «Тихая ночь», бесплатная', () => {
    expect(new Set(themes.map((th) => th.id)).size).toBe(themes.length);
    expect(themes[0]?.id).toBe('quiet-night');
    expect(themes[0]?.price).toBe(0);
  });

  it('цены — неотрицательные целые и не убывают', () => {
    for (let i = 0; i < themes.length; i++) {
      const price = themes[i]?.price ?? -1;
      expect(Number.isInteger(price) && price >= 0, themes[i]?.id).toBe(true);
      if (i > 0) expect(price, themes[i]?.id).toBeGreaterThanOrEqual(themes[i - 1]?.price ?? Infinity);
    }
  });

  it('цвета #RRGGBB, яркость верха и низа фона ≤ 0.12', () => {
    for (const th of themes) {
      for (const color of [th.top, th.bottom, th.particles, th.glow]) expect(color, th.id).toMatch(HEX);
      expect(relativeLuminance(th.top), `${th.id} top`).toBeLessThanOrEqual(MAX_BG_LUMINANCE);
      expect(relativeLuminance(th.bottom), `${th.id} bottom`).toBeLessThanOrEqual(MAX_BG_LUMINANCE);
    }
  });
});

describe('music.json', () => {
  const { tracks } = musicFile;
  const ladder = config.music.priceLadder;

  it('1 ≤ треков ≤ длины music.priceLadder, первый трек бесплатен', () => {
    expect(tracks.length).toBeGreaterThanOrEqual(1);
    expect(tracks.length).toBeLessThanOrEqual(ladder.length);
    expect(ladder[0]).toBe(0);
  });

  it('id уникальны', () => {
    expect(new Set(tracks.map((tr) => tr.id)).size).toBe(tracks.length);
  });

  it('previewStartSec, если задан, — число ≥ 0', () => {
    for (const tr of tracks) {
      if (tr.previewStartSec !== undefined) {
        expect(typeof tr.previewStartSec, tr.id).toBe('number');
        expect(tr.previewStartSec, tr.id).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('name и mood заданы на ru и en', () => {
    for (const tr of tracks) {
      for (const text of [tr.name, tr.mood]) {
        expect(text.ru.trim(), tr.id).not.toBe('');
        expect(text.en.trim(), tr.id).not.toBe('');
      }
    }
  });

  it('файл каждого трека лежит в assets/audio/music/<id>.mp3 (полный music.json читается с диска)', () => {
    const raw = JSON.parse(readFileSync(resolve(import.meta.dirname, '../music.json'), 'utf8')) as { tracks: { id: string; file: string }[] };
    expect(raw.tracks.map((tr) => tr.id)).toEqual(tracks.map((tr) => tr.id));
    for (const tr of raw.tracks) {
      expect(tr.file, tr.id).toBe(`assets/audio/music/${tr.id}.mp3`);
      expect(repoFile(tr.file), tr.id).toBe(true);
    }
  });

  it('в бандл идут только поля игры: адресов source и author нет', () => {
    for (const tr of tracks) expect(Object.keys(tr).every((k) => ['id', 'name', 'mood', 'previewStartSec', 'key', 'tuneCents'].includes(k)), tr.id).toBe(true);
    expect(JSON.stringify(musicFile)).not.toMatch(/https?:/);
  });
});

describe('config.json: полоска «до прыжка» (jump.bar, вариант F)', () => {
  const bar = config.jump.bar;
  it('звёзды: размеры и задержки на каждую, подъём [мин, макс], жизнь и защита пула в пределах пула частиц', () => {
    expect(bar.starSizes).toHaveLength(bar.starsPerPop);
    expect(bar.starDelayMs).toHaveLength(bar.starsPerPop);
    expect(bar.starRisePx).toHaveLength(2);
    expect(bar.starRisePx[0] ?? 0).toBeGreaterThan(0);
    expect(bar.starRisePx[1] ?? 0).toBeGreaterThanOrEqual(bar.starRisePx[0] ?? 0);
    expect(bar.starLifeMs).toBeGreaterThan(0);
    expect(bar.starPoolGuard).toBeLessThan(config.particles.max);
    expect(bar.fillStepMs).toBeGreaterThan(0);
  });

  it('мигание: цвет #RRGGBB, период > 0, три таблетки ореола с отступами и α, ореол не задевает чип сектора (y ≥ 146)', () => {
    expect(bar.blinkColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(bar.blinkPeriodSec).toBeGreaterThan(0);
    expect(bar.haloOffsets).toHaveLength(3);
    expect(bar.haloAlpha).toHaveLength(3);
    expect(bar.haloAlpha.every((a) => a > 0 && a <= 1)).toBe(true);
    // полоска y=124, высота 14: нижний край 131 + максимальный отступ ≤ 146 − 1
    expect(131 + Math.max(...bar.haloOffsets)).toBeLessThan(146);
    expect(bar.fadeOutMs).toBeGreaterThan(0);
  });
});

describe('assets/map: карта галактики', () => {
  const dir = resolve(__dirname, '../assets/map');
  const names = ['region-1', 'region-2', 'region-3', 'region-4', 'region-5', 'fog-edge', 'river'];
  it('ровно 7 файлов: region-1..5, fog-edge, river', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.svg')).sort();
    expect(files).toEqual(names.map((n) => `${n}.svg`).sort());
  });
  it.each(names)('%s.svg: без <text>, <image> и внешних ссылок', (name) => {
    const svg = readFileSync(resolve(dir, `${name}.svg`), 'utf8');
    expect(svg).toMatch(/<svg[\s>]/);
    expect(svg).not.toMatch(/<text[\s>]/i);
    expect(svg).not.toMatch(/<image[\s>]/i);
    expect(svg).not.toMatch(/(?:href|src)\s*=\s*["'](?!#)/i);
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org)/i);
  });
});
