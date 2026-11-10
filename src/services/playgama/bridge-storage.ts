// StoragePort на Bridge storage (wiki «Storage», Required step 4; docs/playgama.md, §4): один ключ, чтение на
// старте одним storage.get([...]), запись одним storage.set. Значение — строка JSON сейва (версия v внутри),
// поэтому tryParseJson передаётся явно false: по умолчанию Bridge 2.4.1 разбирает JSON сам.
// Форма ответа get для массива ключей в wiki описана только примером (data[n]): принимаем и массив
// значений, и объект «ключ → значение», и уже разобранный объект. Нет ключа (null), сбой чтения или
// битое значение — новый игрок с записью в консоль. Сбой записи игру не трогает.
import type { StoragePort } from '../ports';
import type { BridgeStorageApi } from './bridge-api';

/** Единственный ключ сейва (spec «Сохранения»: одна запись save). */
export const SAVE_KEY = 'save';

const TRY_PARSE_JSON = false;

type Warn = (message: string, detail?: unknown) => void;
const consoleWarn: Warn = (message, detail) => console.warn(`[storage] ${message}`, detail ?? '');

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Значение ключа из ответа storage.get([key]): массив значений или объект «ключ → значение». */
export function valueFromGet(result: unknown, key: string): unknown {
  if (Array.isArray(result)) return result[0] ?? null;
  if (isRecord(result) && key in result) return result[key] ?? null;
  return result ?? null;
}

/** Строка JSON-объекта или null, если значение не похоже на сейв. */
export function saveJsonFrom(value: unknown): string | null {
  if (isRecord(value)) return JSON.stringify(value);
  if (typeof value !== 'string') return null;
  try {
    return isRecord(JSON.parse(value) as unknown) ? value : null;
  } catch {
    return null;
  }
}

export class BridgeStorage implements StoragePort {
  constructor(
    private readonly storage: BridgeStorageApi,
    private readonly warn: Warn = consoleWarn,
  ) {}

  async load(): Promise<string | null> {
    let value: unknown;
    try {
      value = valueFromGet(await this.storage.get([SAVE_KEY], TRY_PARSE_JSON), SAVE_KEY);
    } catch (error) {
      this.warn('чтение сейва не удалось — новый игрок', error);
      return null;
    }
    if (value === null) return null;
    const json = saveJsonFrom(value);
    if (json === null) this.warn('сейв повреждён — новый игрок');
    return json;
  }

  async save(json: string): Promise<void> {
    try {
      await this.storage.set([SAVE_KEY], [json]);
    } catch (error) {
      this.warn('запись сейва не удалась', error);
      throw error;
    }
  }
}
