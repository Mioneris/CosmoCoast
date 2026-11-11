// Схема сейва v1 (docs/spec.md, «Сохранения»): одна запись `save`, JSON.
import type { SaveFlags } from './progress';

export interface SaveV1 {
  readonly v: 1;
  readonly dust: number;
  readonly charge: number;
  readonly sound: boolean;
  readonly species: Readonly<Record<string, number>>;
  readonly sectors: readonly number[];
  readonly sector: number;
  readonly jumpProgress: number;
  readonly themes: readonly string[];
  readonly theme: string;
  readonly music: { readonly owned: readonly string[]; readonly current: string };
  readonly flags: SaveFlags;
  /** Необязательное (с 10.11): награда «Новый вид» выдана, тело не лопнуто; нет поля — false. */
  readonly discoveryPending?: boolean;
  /** Необязательное (с Ф18): номер сектора с зарядом «Редкой находки»; нет поля — заряда нет. */
  readonly rareFind?: number;
}
