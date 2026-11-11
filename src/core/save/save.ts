// Сборка и разбор сейва. Разбор терпит что угодно: неизвестные id отбрасываются,
// отсутствующие поля берут значения по умолчанию, инварианты восстанавливаются
// (сектора 1..max, текущий сектор и тема — из открытых, music — по правилу spec).
// Купленное не теряется: известные виды, сектора и темы сохраняются как есть.
import type { Catalog } from '../catalog/catalog';
import type { GameData } from '../game-data';
import { normalizeMusic } from '../music/music';
import { freeThemeIds } from '../themes/themes';
import { FLAG_KEYS, NO_FLAGS, type Progress, type SaveFlags } from './progress';
import type { SaveV1 } from './schema';

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonNegInt = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

export function newProgress(data: GameData): Progress {
  const theme = data.themes[0]?.id;
  if (theme === undefined) throw new Error('themes.json: список тем пуст');
  return {
    dust: 0,
    charge: 0,
    sound: true,
    species: {},
    sectors: [1],
    sector: 1,
    jumpProgress: 0,
    themes: freeThemeIds(data.themes),
    theme,
    music: normalizeMusic(undefined, data.tracks),
    flags: { ...NO_FLAGS },
    discoveryPending: false,
    rareFind: null,
  };
}

/** Заряд «Редкой находки» может стоять за ещё не купленным сектором (награда на оверлее «Купить и лететь»). */
function parseRareFind(raw: unknown, sectorCount: number): number | null {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 2 && raw <= sectorCount ? raw : null;
}

export function toSave(p: Progress, schemaVersion: number): SaveV1 {
  if (schemaVersion !== 1) throw new Error(`Неизвестная версия схемы сейва: ${schemaVersion}`);
  return {
    v: 1,
    dust: p.dust,
    charge: p.charge,
    sound: p.sound,
    species: { ...p.species },
    sectors: [...p.sectors],
    sector: p.sector,
    jumpProgress: p.jumpProgress,
    themes: [...p.themes],
    theme: p.theme,
    music: { owned: [...p.music.owned], current: p.music.current },
    flags: { ...p.flags },
    ...(p.discoveryPending ? { discoveryPending: true } : {}),
    ...(p.rareFind !== null ? { rareFind: p.rareFind } : {}),
  };
}

export function serializeSave(p: Progress, schemaVersion: number): string {
  return JSON.stringify(toSave(p, schemaVersion));
}

function parseSpecies(raw: unknown, catalog: Catalog): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(raw)) return out;
  for (const s of catalog.all) {
    const count = Object.hasOwn(raw, s.id) ? nonNegInt(raw[s.id], 0) : 0;
    if (count > 0) out[s.id] = count;
  }
  return out;
}

function parseSectors(raw: unknown, data: GameData): number[] {
  const known = new Set(data.config.sectors.map((s) => s.id as number));
  const ids = Array.isArray(raw) ? raw.filter((v): v is number => typeof v === 'number' && known.has(v)) : [];
  const max = ids.reduce((m, s) => Math.max(m, s), 1);
  // Сектора покупаются по порядку: дыр быть не может, при порче заполняем 1..max (ничего не отнимаем).
  return [...known].filter((id) => id <= max).sort((a, b) => a - b);
}

function parseThemes(raw: unknown, data: GameData): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const free = new Set(freeThemeIds(data.themes));
  return data.themes.map((t) => t.id).filter((id) => free.has(id) || list.includes(id));
}

function parseFlags(raw: unknown): SaveFlags {
  const flags: Record<string, boolean> = { ...NO_FLAGS };
  if (isRecord(raw)) for (const key of FLAG_KEYS) if (typeof raw[key] === 'boolean') flags[key] = raw[key];
  return flags as unknown as SaveFlags;
}

export function parseSave(raw: unknown, data: GameData, catalog: Catalog): Progress {
  if (!isRecord(raw)) return newProgress(data);
  const { config } = data;
  const sectors = parseSectors(raw.sectors, data);
  const themes = parseThemes(raw.themes, data);
  const sector = typeof raw.sector === 'number' && sectors.includes(raw.sector) ? raw.sector : (sectors[0] ?? 1);
  const theme = typeof raw.theme === 'string' && themes.includes(raw.theme) ? raw.theme : (themes[0] ?? newProgress(data).theme);
  return {
    dust: nonNegInt(raw.dust, 0),
    charge: Math.min(config.discovery.chargeThreshold, nonNegInt(raw.charge, 0)),
    sound: typeof raw.sound === 'boolean' ? raw.sound : true,
    species: parseSpecies(raw.species, catalog),
    sectors,
    sector,
    jumpProgress: Math.min(config.jump.progressTarget, nonNegInt(raw.jumpProgress, 0)),
    themes,
    theme,
    music: normalizeMusic(isRecord(raw.music) ? raw.music : undefined, data.tracks),
    flags: parseFlags(raw.flags),
    discoveryPending: raw.discoveryPending === true,
    rareFind: parseRareFind(raw.rareFind, config.release.sectors),
  };
}

/** Разбор строки из хранилища: null (новый игрок) и битый JSON дают новый прогресс. */
export function parseSaveJson(json: string | null, data: GameData, catalog: Catalog): Progress {
  if (json === null) return newProgress(data);
  try {
    return parseSave(JSON.parse(json) as unknown, data, catalog);
  } catch {
    return newProgress(data);
  }
}
