// План текстур из SVG (docs/spec.md «Производительность и текстуры», STYLE «Список ассетов»): ключи кеша,
// подстановка палитры, размеры растра, стартовый набор и прогрев видов нового сектора. Чистая логика, без Phaser:
// сами SVG-строки приходят снаружи (textures/svg-sources.ts), растеризует textures/texture-store.ts.
import type { Palette, Species } from '../../data/types';

export type AssetGroup = 'bodies' | 'heads' | 'tails' | 'fx' | 'bg' | 'icons' | 'emblems' | 'map';

/** Что растеризовать: источник (группа + имя файла без .svg), палитра, размер растра и ключ текстуры. */
export interface TextureRequest {
  readonly key: string;
  readonly group: AssetGroup;
  readonly name: string;
  /** null — SVG без плейсхолдеров цвета. */
  readonly palette: Palette | null;
  readonly width: number;
  readonly height: number;
  /** Перевернуть по вертикали (streak: в SVG голова сверху, в игре — снизу). */
  readonly flipY: boolean;
}

/** Растр тела: потолок spec («256×256»). */
export const BODY_TEXTURE_PX = 256;
/** Хвост кометы и метеора: бокс 100×50 ед., растр 256×128 (STYLE «Живой хвост»). */
export const TAIL_TEXTURE_PX = { width: 256, height: 128 } as const;
const MOON_TEXTURE_PX = 128;
const ICON_TEXTURE_PX = 128;
const EMBLEM_TEXTURE_PX = 256;
/** Перчатка-подсказка показывается 96 логических px, на DPR 2 это 192. */
const HAND_TEXTURE_PX = 192;

/** Размеры FX и фона (STYLE «Список ассетов»), с запасом ×2 под DPR там, где мелко. */
const FX_PX: Readonly<Record<string, readonly [number, number]>> = {
  glow: [128, 128],
  spark: [64, 64],
  streak: [32, 128],
  chunk: [96, 96],
  'ring-shock': [256, 256],
  sparkle4: [128, 128],
  dust: [64, 64],
  dot: [32, 32],
};
const BG_PX: Readonly<Record<string, readonly [number, number]>> = {
  'nebula-blob': [256, 256],
  'star-dot': [32, 32],
  'star-spark': [64, 64],
};

/** Ключи общих текстур (фон, FX, луна). */
export const TEX = {
  glow: 'fx:glow',
  spark: 'fx:spark',
  streak: 'fx:streak',
  chunk: 'fx:chunk',
  ringShock: 'fx:ring-shock',
  sparkle4: 'fx:sparkle4',
  dust: 'fx:dust',
  dot: 'fx:dot',
  nebula: 'bg:nebula-blob',
  starDot: 'bg:star-dot',
  starSpark: 'bg:star-spark',
  moon: 'moon',
  /** Виньетка рисуется кодом (STYLE: градиент темы и виньетка генерируются Canvas), не SVG. */
  vignette: 'fx-vignette',
} as const;

/** Диск луны в боксе 100 (moon.svg: r 24): по нему считается размер спрайта. */
export const MOON_DISC_UNITS = 24;

export const bodyKey = (speciesId: string, paletteIndex: number): string => `${speciesId}:${paletteIndex}`;
export const headKey = (speciesId: string, paletteIndex: number): string => `${speciesId}:${paletteIndex}:head`;
export const tailKey = (speciesId: string, paletteIndex: number): string => `${speciesId}:${paletteIndex}:tail`;
export const iconKey = (name: string): string => `icon:${name}`;
export const emblemKey = (name: string): string => `emblem:${name}`;

const WHITE_PALETTE: Palette = { base: '#FFFFFF', light: '#FFFFFF', dark: '#FFFFFF', glow: '#FFFFFF' };

export function paletteOf(species: Species, paletteIndex: number): Palette {
  const palette = species.palettes[paletteIndex] ?? species.palettes[0];
  if (!palette) throw new Error(`У вида ${species.id} нет палитр`);
  return palette;
}

/** Подстановка {base} {light} {dark} {glow} в SVG. */
export function applyPalette(svg: string, palette: Palette): string {
  return svg.replaceAll('{base}', palette.base).replaceAll('{light}', palette.light).replaceAll('{dark}', palette.dark).replaceAll('{glow}', palette.glow);
}

/** Остались ли в SVG неподставленные плейсхолдеры вида {имя}. */
export const hasPlaceholders = (svg: string): boolean => /\{[a-z]+\}/.test(svg);

/** SVG → data-URL с явными width/height (иначе у файла только с viewBox размер по умолчанию 300×150). */
export function svgDataUrl(svg: string, width: number, height: number): string {
  const sized = svg.replace('<svg ', `<svg width="${width}" height="${height}" `);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
}

export function bodyRequest(species: Species, paletteIndex: number): TextureRequest {
  return { key: bodyKey(species.id, paletteIndex), group: 'bodies', name: species.id, palette: paletteOf(species, paletteIndex), width: BODY_TEXTURE_PX, height: BODY_TEXTURE_PX, flipY: false };
}

/** Голова кометы или метеора без хвоста (assets/bodies/heads/<id>.svg): бокс 100×100, как исходник. */
export function headRequest(species: Species, paletteIndex: number): TextureRequest {
  return { key: headKey(species.id, paletteIndex), group: 'heads', name: species.id, palette: paletteOf(species, paletteIndex), width: BODY_TEXTURE_PX, height: BODY_TEXTURE_PX, flipY: false };
}

/** Хвост (assets/bodies/tails/<id>.svg): голова в точке (0, 0) — правый край по центру. */
export function tailRequest(species: Species, paletteIndex: number): TextureRequest {
  return { key: tailKey(species.id, paletteIndex), group: 'tails', name: species.id, palette: paletteOf(species, paletteIndex), ...TAIL_TEXTURE_PX, flipY: false };
}

/** У кометы и метеора (голова hx,hy) тело в полёте — два слоя; у остальных одна картинка. */
export const hasSplitTail = (species: Species): boolean => species.hx !== null;

/** Текстуры вида для полёта: «голова» + «хвост» у комет и метеоров, иначе «вид:палитра». */
export function flightRequests(species: Species, paletteIndex: number): TextureRequest[] {
  return hasSplitTail(species) ? [headRequest(species, paletteIndex), tailRequest(species, paletteIndex)] : [bodyRequest(species, paletteIndex)];
}

export function moonRequest(): TextureRequest {
  return { key: TEX.moon, group: 'bodies', name: 'moon', palette: null, width: MOON_TEXTURE_PX, height: MOON_TEXTURE_PX, flipY: false };
}

export function fxRequest(name: string): TextureRequest {
  const [width, height] = FX_PX[name] ?? [64, 64];
  return { key: `fx:${name}`, group: 'fx', name, palette: null, width, height, flipY: name === 'streak' };
}

export function bgRequest(name: string): TextureRequest {
  const [width, height] = BG_PX[name] ?? [64, 64];
  return { key: `bg:${name}`, group: 'bg', name, palette: null, width, height, flipY: false };
}

/** Иконка UI. type-* красятся {base}: растр белый, цвет даёт tint (STYLE). */
export function iconRequest(name: string): TextureRequest {
  const px = name === 'hand' ? HAND_TEXTURE_PX : ICON_TEXTURE_PX;
  return { key: iconKey(name), group: 'icons', name, palette: WHITE_PALETTE, width: px, height: px, flipY: false };
}

export function emblemRequest(name: string): TextureRequest {
  return { key: emblemKey(name), group: 'emblems', name, palette: null, width: EMBLEM_TEXTURE_PX, height: EMBLEM_TEXTURE_PX, flipY: false };
}

/**
 * Карта галактики (STYLE «Карта галактики → Вес и память»): сцены 160 логических px, край тумана 540×160,
 * река 540×748 (viewBox в координатах холста). Растр на DPR 2; река мягкая и может идти с масштабом < 1.
 */
export const MAP_SECTORS = [1, 2, 3, 4, 5] as const;
export const mapKey = (name: string): string => `map:${name}`;
const MAP_DPR = 2;
/** Река мягкая (STYLE «Вес и память»): растр вполовину, ≈ −4,8 МБ; измерено в Ф13 (reports/F13.md). */
export const MAP_RIVER_SCALE = 0.5;
const REGION_PX = 160 * MAP_DPR;
const FOG_EDGE_PX = [540 * MAP_DPR, 160 * MAP_DPR] as const;
const RIVER_PX = [540 * MAP_DPR, 748 * MAP_DPR] as const;

export function mapRequests(riverScale = MAP_RIVER_SCALE): TextureRequest[] {
  const make = (name: string, width: number, height: number): TextureRequest => ({ key: mapKey(name), group: 'map', name, palette: null, width, height, flipY: false });
  return [
    make('river', Math.round(RIVER_PX[0] * riverScale), Math.round(RIVER_PX[1] * riverScale)),
    make('fog-edge', FOG_EDGE_PX[0], FOG_EDGE_PX[1]),
    ...MAP_SECTORS.map((n) => make(`region-${n}`, REGION_PX, REGION_PX)),
  ];
}

/** Имена файлов ассетов по группам (из import.meta.glob). */
export type AssetNames = Readonly<Record<AssetGroup, readonly string[]>>;

/** Общие текстуры: FX, фон, иконки, эмблемы и луна. */
export function commonRequests(names: AssetNames): TextureRequest[] {
  return [
    ...names.fx.map(fxRequest),
    ...names.bg.map(bgRequest),
    ...names.icons.map(iconRequest),
    ...names.emblems.map(emblemRequest),
    moonRequest(),
  ];
}

/**
 * Все пары «вид + палитра» видов сектора для полёта (и ниже — их пул, если upTo). У комет и метеоров — голова и
 * хвост; полный рисунок «вид:палитра» для атласа они собирают лениво при открытии карточки.
 */
export function bodyRequests(species: readonly Species[], match: (s: Species) => boolean): TextureRequest[] {
  return species.filter(match).flatMap((s) => s.palettes.flatMap((_, i) => flightRequests(s, i)));
}

/** Стартовый набор загрузки: сектор 1 (все пары) + общие. Остальные виды — лениво и прогревом. */
export function startRequests(species: readonly Species[], names: AssetNames): TextureRequest[] {
  return [...commonRequests(names), ...bodyRequests(species, (s) => s.sector === 1)];
}

/**
 * Прогрев пула максимального сектора: недостающие пары видов секторов 1..maxSector, новые сектора первыми
 * (их виды встречаются чаще всего новыми). `have` — уже собранные или поставленные в очередь ключи.
 */
export function warmupRequests(species: readonly Species[], maxSector: number, have: (key: string) => boolean): TextureRequest[] {
  return bodyRequests(species, (s) => s.sector <= maxSector)
    .filter((r) => !have(r.key))
    .sort((a, b) => sectorOf(species, b.name) - sectorOf(species, a.name));
}

function sectorOf(species: readonly Species[], id: string): number {
  return species.find((s) => s.id === id)?.sector ?? 0;
}

/** Порции по perFrame штук: кадр i регистрирует i-ю порцию (spec: не больше 4 за кадр). */
export function framesOf<T>(items: readonly T[], perFrame: number): T[][] {
  const size = Math.max(1, Math.floor(perFrame));
  const frames: T[][] = [];
  for (let i = 0; i < items.length; i += size) frames.push(items.slice(i, i + size));
  return frames;
}

/** Оценка памяти текстуры, байт (RGBA). */
export const textureBytes = (width: number, height: number): number => width * height * 4;
