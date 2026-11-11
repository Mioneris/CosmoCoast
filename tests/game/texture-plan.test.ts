// Текстуры из SVG (Ф7): ключи кеша, подстановка палитр, стартовый набор, план прогрева, очередь растеризации.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { species } from '../../src/data';
import { bootProgress, barFillWidth } from '../../src/game/model/boot-progress';
import { RasterQueue } from '../../src/game/model/raster-queue';
import {
  BODY_TEXTURE_PX,
  applyPalette,
  TAIL_TEXTURE_PX,
  bodyKey,
  bodyRequest,
  flightRequests,
  hasSplitTail,
  headKey,
  headRequest,
  tailKey,
  tailRequest,
  fxRequest,
  framesOf,
  hasPlaceholders,
  iconRequest,
  startRequests,
  svgDataUrl,
  warmupRequests,
  type AssetGroup,
  type AssetNames,
} from '../../src/game/model/texture-plan';

const ASSETS = resolve(import.meta.dirname, '../../assets');
const GROUPS: readonly AssetGroup[] = ['bodies', 'heads', 'tails', 'fx', 'bg', 'icons', 'emblems'];
const dirOf = (g: AssetGroup): string => (g === 'heads' || g === 'tails' ? join('bodies', g) : g);
const names = Object.fromEntries(GROUPS.map((g) => [g, readdirSync(join(ASSETS, dirOf(g))).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4))])) as unknown as AssetNames;
const svgOf = (group: AssetGroup, name: string): string => readFileSync(join(ASSETS, dirOf(group), `${name}.svg`), 'utf8');

describe('ключи кеша и подстановка палитр', () => {
  it('ключ тела — «вид:палитра»', () => {
    expect(bodyKey('comet-ice', 1)).toBe('comet-ice:1');
    const s = species.find((x) => x.id === 'comet-ice');
    if (!s) throw new Error('нет comet-ice');
    expect(bodyRequest(s, 1).key).toBe('comet-ice:1');
    expect(bodyRequest(s, 0).width).toBe(BODY_TEXTURE_PX);
  });

  it('applyPalette подставляет все четыре цвета', () => {
    const svg = '<svg><circle fill="{base}"/><circle fill="{light}"/><path fill="{dark}"/><g fill="{glow}"/><i fill="{base}"/></svg>';
    const out = applyPalette(svg, { base: '#111111', light: '#222222', dark: '#333333', glow: '#444444' });
    expect(out).toBe('<svg><circle fill="#111111"/><circle fill="#222222"/><path fill="#333333"/><g fill="#444444"/><i fill="#111111"/></svg>');
  });

  it('у каждого тела и каждой палитры после подстановки не остаётся {плейсхолдеров}', () => {
    for (const s of species) {
      for (const [i, p] of s.palettes.entries()) {
        const out = applyPalette(svgOf('bodies', s.id), p);
        expect(hasPlaceholders(out), `${s.id}:${i}`).toBe(false);
        expect(out).toContain('<svg');
      }
    }
  });

  it('все файлы тел species.json существуют, у иконок type-* и тел красится {base}', () => {
    for (const s of species) expect(names.bodies, s.id).toContain(s.id);
    const icon = iconRequest('type-comet');
    expect(hasPlaceholders(applyPalette(svgOf('icons', 'type-comet'), icon.palette ?? { base: '', light: '', dark: '', glow: '' }))).toBe(false);
    for (const name of names.icons.filter((n) => n.startsWith('type-'))) expect(svgOf('icons', name)).toContain('{base}');
  });

  it('data-URL несёт явный размер растра', () => {
    const url = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>', 256, 128);
    const decoded = decodeURIComponent(url.slice(url.indexOf(',') + 1));
    expect(decoded).toContain('width="256" height="128"');
  });

  it('streak переворачивается (голова снизу), остальные FX нет', () => {
    expect(fxRequest('streak').flipY).toBe(true);
    expect(fxRequest('glow').flipY).toBe(false);
  });
});

const splitPairs = (list: typeof species): number => list.filter(hasSplitTail).reduce((n, s) => n + s.palettes.length, 0);

describe('голова и хвост комет и метеоров (Ф19)', () => {
  const split = species.filter(hasSplitTail);

  it('hx,hy есть ровно у 8 комет и 2 метеоров; у остальных тело — одна картинка', () => {
    expect(split.map((s) => s.kind).sort()).toEqual([...Array(8).fill('comet'), ...Array(2).fill('meteor')].sort());
    const other = species.find((s) => !hasSplitTail(s));
    if (!other) throw new Error('нет обычного вида');
    expect(flightRequests(other, 0).map((r) => r.key)).toEqual([bodyKey(other.id, 0)]);
  });

  it('ключи «вид:палитра:head» и «…:tail», размеры 256×256 и 256×128, группы heads и tails', () => {
    const comet = split[0];
    if (!comet) throw new Error('нет кометы');
    expect(headRequest(comet, 1)).toMatchObject({ key: `${comet.id}:1:head`, group: 'heads', name: comet.id, width: BODY_TEXTURE_PX, height: BODY_TEXTURE_PX });
    expect(tailRequest(comet, 1)).toMatchObject({ key: `${comet.id}:1:tail`, group: 'tails', name: comet.id, ...TAIL_TEXTURE_PX });
    expect(flightRequests(comet, 1).map((r) => r.key)).toEqual([headKey(comet.id, 1), tailKey(comet.id, 1)]);
  });

  it('для каждого вида с хвостом есть SVG головы и хвоста, плейсхолдеры подставляются целиком', () => {
    for (const s of split) {
      expect(names.heads, s.id).toContain(s.id);
      expect(names.tails, s.id).toContain(s.id);
      s.palettes.forEach((_, i) => {
        for (const r of [headRequest(s, i), tailRequest(s, i)]) {
          if (!r.palette) throw new Error('нет палитры');
          expect(hasPlaceholders(applyPalette(svgOf(r.group, r.name), r.palette)), r.key).toBe(false);
        }
      });
    }
  });

  it('SVG хвоста 2:1 (viewBox -100 -25 100 50) — под растр 256×128', () => {
    for (const s of split) expect(svgOf('tails', s.id)).toContain('viewBox="-100 -25 100 50"');
  });
});

describe('стартовый набор', () => {
  const requests = startRequests(species, names);
  const keys = new Set(requests.map((r) => r.key));

  it('все пары «вид + палитра» сектора 1 (16 штук; у комет и метеоров — голова и хвост), видов других секторов нет', () => {
    const sector1 = species.filter((s) => s.sector === 1);
    expect(sector1.reduce((n, s) => n + s.palettes.length, 0)).toBe(16);
    for (const s of sector1) {
      s.palettes.forEach((_, i) => {
        if (hasSplitTail(s)) {
          expect(keys.has(headKey(s.id, i)), `${s.id}:${i} голова`).toBe(true);
          expect(keys.has(tailKey(s.id, i)), `${s.id}:${i} хвост`).toBe(true);
          expect(keys.has(bodyKey(s.id, i)), `${s.id}:${i} целиком (атлас берёт лениво)`).toBe(false);
        } else expect(keys.has(bodyKey(s.id, i)), `${s.id}:${i}`).toBe(true);
      });
    }
    for (const s of species.filter((x) => x.sector > 1)) expect(keys.has(bodyKey(s.id, 0)), s.id).toBe(false);
  });

  it('плюс общие: FX, фон, иконки, эмблемы и луна; ключи уникальны', () => {
    for (const g of ['fx', 'bg', 'icons', 'emblems'] as const) expect(requests.filter((r) => r.group === g).length).toBe(names[g].length);
    expect(keys.has('moon')).toBe(true);
    expect(keys.size).toBe(requests.length);
    expect(requests.length).toBe(16 + splitPairs(species.filter((s) => s.sector === 1)) + names.fx.length + names.bg.length + names.icons.length + names.emblems.length + 1);
  });
});

describe('прогрев на гиперпрыжке', () => {
  it('только недостающие пары видов 1..максимум, новый сектор первым', () => {
    const have = new Set(startRequests(species, names).map((r) => r.key));
    const plan = warmupRequests(species, 2, (k) => have.has(k));
    const sector2 = species.filter((s) => s.sector === 2);
    expect(plan.length).toBe(sector2.reduce((n, s) => n + s.palettes.length, 0) + splitPairs(sector2));
    expect(plan.every((r) => species.find((s) => s.id === r.name)?.sector === 2)).toBe(true);
    const upTo3 = warmupRequests(species, 3, (k) => have.has(k));
    expect(species.find((s) => s.id === upTo3[0]?.name)?.sector).toBe(3);
    expect(upTo3.some((r) => species.find((s) => s.id === r.name)?.sector === 2)).toBe(true);
    expect(upTo3.some((r) => species.find((s) => s.id === r.name)?.sector === 4)).toBe(false);
  });

  it('не больше 4 за кадр: порции framesOf', () => {
    const plan = warmupRequests(species, 5, () => false);
    const frames = framesOf(plan, 4);
    expect(frames.every((f) => f.length <= 4)).toBe(true);
    expect(frames.flat().length).toBe(plan.length);
    expect(frames.length).toBe(Math.ceil(plan.length / 4));
  });
});

describe('очередь растеризации', () => {
  const makeQueue = (): { queue: RasterQueue<string, string>; registered: string[]; flush: () => Promise<void> } => {
    const registered: string[] = [];
    const queue = new RasterQueue<string, string>(
      (r) => Promise.resolve(r),
      (key) => registered.push(key),
    );
    return { queue, registered, flush: () => new Promise((done) => setTimeout(done, 0)) };
  };

  it('pump(max) регистрирует не больше max за вызов, повторы не дублируются', async () => {
    const { queue, registered, flush } = makeQueue();
    for (let i = 0; i < 10; i++) queue.enqueue(`k${i}`, `r${i}`, 1);
    queue.enqueue('k0', 'r0', 1);
    expect(queue.size).toBe(10);
    await flush();
    expect(queue.pump(4)).toBe(4);
    expect(queue.pump(4)).toBe(4);
    expect(queue.pump(4)).toBe(2);
    expect(queue.pump(4)).toBe(0);
    expect(registered.length).toBe(10);
    expect(queue.pending).toBe(0);
    expect(queue.isReady('k9')).toBe(true);
  });

  it('тело на экране (приоритет 0) обгоняет прогрев и фон; фоновых за вызов не больше backgroundMax', async () => {
    const { queue, registered, flush } = makeQueue();
    for (let i = 0; i < 5; i++) queue.enqueue(`bg${i}`, '', 2);
    queue.enqueue('warm', '', 1);
    queue.enqueue('visible', '', 1);
    queue.enqueue('visible', '', 0);
    await flush();
    queue.pump(4, 1);
    expect(registered).toEqual(['visible', 'warm', 'bg0']);
  });

  it('сбой декодирования не вешает очередь: ключ регистрируется пустым', async () => {
    const registered: [string, string | null][] = [];
    const queue = new RasterQueue<string, string>(
      () => Promise.reject(new Error('decode')),
      (key, _r, src) => registered.push([key, src]),
    );
    queue.enqueue('bad', '', 0);
    await new Promise((done) => setTimeout(done, 0));
    queue.pump(1);
    expect(registered).toEqual([['bad', null]]);
  });
});

describe('прогресс загрузки', () => {
  it('доля готовых стартовых текстур', () => {
    const ready = new Set(['a', 'b']);
    expect(bootProgress(['a', 'b', 'c', 'd'], (k) => ready.has(k))).toBe(0.5);
    expect(bootProgress([], () => false)).toBe(1);
  });

  it('заливка полосы: 0 при нуле, не меньше высоты при малом прогрессе, ширина при полном', () => {
    expect(barFillWidth(0, 340, 14)).toBe(0);
    expect(barFillWidth(0.01, 340, 14)).toBe(14);
    expect(barFillWidth(1, 340, 14)).toBe(340);
  });
});
