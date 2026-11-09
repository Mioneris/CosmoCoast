// Типы для tools/check-urls.mjs (используются в tests/check-urls.test.ts).
export interface UrlRule {
  readonly prefix?: string;
  readonly exact?: string;
  readonly reason: string;
}
export const URL_ALLOWLIST: readonly UrlRule[];
export function listFiles(dir: string): string[];
export function isAllowed(url: string): boolean;
export function scanUrls(dir: string): {
  violations: { url: string; file: string }[];
  allowed: Map<string, Set<string>>;
};
