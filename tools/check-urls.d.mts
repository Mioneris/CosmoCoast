// Типы для tools/check-urls.mjs (используются в tests/check-urls.test.ts).
export interface UrlRule {
  readonly prefix?: string;
  readonly exact?: string;
  readonly reason: string;
}
export const URL_ALLOWLIST: readonly UrlRule[];
export function listFiles(dir: string): string[];
export function isAllowed(url: string): boolean;
/** Имя файла Bridge в корне сборки и путь к оригиналу в node_modules. */
export const BRIDGE_FILE: string;
export const BRIDGE_ORIGINAL: string;
export function urlsIn(text: string): string[];
export function isPristineBridge(where: string, bytes: Uint8Array, original?: string): boolean;
export function scanUrls(
  dir: string,
  bridgeOriginal?: string,
): {
  violations: { url: string; file: string }[];
  allowed: Map<string, Set<string>>;
  /** Адреса внутри нетронутого playgama-bridge.js; null — такого файла в сборке нет. */
  bridgeUrls: string[] | null;
};
