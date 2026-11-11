// SVG ассетов как строки (Vite ?raw, вшиваются в бандл): отдельные файлы в dist не нужны, запросов к сети нет.
// Растеризует их textures/texture-store.ts. Правила сборки и ключи — model/texture-plan.ts.
import type { AssetGroup, AssetNames } from '../model/texture-plan';

type Modules = Readonly<Record<string, string>>;

const bodies: Modules = import.meta.glob('../../../assets/bodies/*.svg', { query: '?raw', import: 'default', eager: true });
const heads: Modules = import.meta.glob('../../../assets/bodies/heads/*.svg', { query: '?raw', import: 'default', eager: true });
const tails: Modules = import.meta.glob('../../../assets/bodies/tails/*.svg', { query: '?raw', import: 'default', eager: true });
const fx: Modules = import.meta.glob('../../../assets/fx/*.svg', { query: '?raw', import: 'default', eager: true });
const bg: Modules = import.meta.glob('../../../assets/bg/*.svg', { query: '?raw', import: 'default', eager: true });
const icons: Modules = import.meta.glob('../../../assets/icons/*.svg', { query: '?raw', import: 'default', eager: true });
const emblems: Modules = import.meta.glob('../../../assets/emblems/*.svg', { query: '?raw', import: 'default', eager: true });

const map: Modules = import.meta.glob('../../../assets/map/*.svg', { query: '?raw', import: 'default', eager: true });

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1, -'.svg'.length);

function byName(modules: Modules): ReadonlyMap<string, string> {
  return new Map(Object.entries(modules).map(([path, svg]) => [nameOf(path), svg]));
}

const GROUPS: Readonly<Record<AssetGroup, ReadonlyMap<string, string>>> = {
  bodies: byName(bodies),
  heads: byName(heads),
  tails: byName(tails),
  fx: byName(fx),
  bg: byName(bg),
  icons: byName(icons),
  emblems: byName(emblems),
  map: byName(map),
};

/** SVG-текст файла assets/<group>/<name>.svg. */
export function svgSource(group: AssetGroup, name: string): string {
  const svg = GROUPS[group].get(name);
  if (svg === undefined) throw new Error(`Нет SVG assets/${group}/${name}.svg`);
  return svg;
}

/** Имена файлов по группам (стартовый набор строится по ним). Тела не включаем: их ведёт species.json. */
export const ASSET_NAMES: AssetNames = {
  bodies: [...GROUPS.bodies.keys()],
  heads: [...GROUPS.heads.keys()],
  tails: [...GROUPS.tails.keys()],
  fx: [...GROUPS.fx.keys()],
  bg: [...GROUPS.bg.keys()],
  icons: [...GROUPS.icons.keys()],
  emblems: [...GROUPS.emblems.keys()],
  map: [...GROUPS.map.keys()],
};
