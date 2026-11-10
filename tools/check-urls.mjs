#!/usr/bin/env node
// Сканирует сборку и падает на любом внешнем http(s)-адресе вне allowlist (Playgama 1.2.4, 1.2.5:
// внешние ресурсы и аналитика запрещены). Запуск: node tools/check-urls.mjs [папка=dist].
// Единственное исключение по файлу — playgama-bridge.js в корне сборки (Ф9): только с точным именем и только
// при побайтном совпадении с node_modules/@playgama/bridge/dist/playgama-bridge.js (LGPL, файл без правок).
// Его адреса (загрузчики SDK площадок и т. п.) не считаются нарушением и печатаются отдельным списком;
// файл с тем же именем, но другим содержимым — нарушение целиком.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BRIDGE_FILE = 'playgama-bridge.js';
const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
export const BRIDGE_ORIGINAL = resolve(ROOT, 'node_modules', '@playgama', 'bridge', 'dist', BRIDGE_FILE);

/** Разрешённые адреса: не запросы в сеть, а идентификаторы внутри кода. Каждый — с причиной. */
export const URL_ALLOWLIST = [
  { prefix: 'http://www.w3.org/', reason: 'пространства имён XML/SVG/XHTML (Phaser, браузерные API)' },
  { exact: 'https://phaser.io', reason: 'строка консольного баннера Phaser (banner: false, не выполняется)' },
  { exact: 'https://phaser.io/', reason: 'значение по умолчанию game.config.url (метаданные, запросов нет)' },
];

const TEXT_EXTENSIONS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml', '.map']);
const URL_PATTERN = /https?:\/\/[^\s"'`<>()\\{}|^[\]]+/gi;

export function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

function trimUrl(url) {
  // Хвостовая пунктуация из текста или кода не часть адреса.
  return url.replace(/[.,;:!?]+$/, '');
}

export function isAllowed(url) {
  return URL_ALLOWLIST.some((rule) => (rule.exact ? url === rule.exact : url.startsWith(rule.prefix)));
}

/** Уникальные адреса в тексте, по порядку появления. */
export function urlsIn(text) {
  return [...new Set([...text.matchAll(URL_PATTERN)].map((match) => trimUrl(match[0])))];
}

/**
 * Файл where (путь от корня сборки) — нетронутый Bridge: точное имя в корне и те же байты, что в оригинале.
 * original — путь к эталону (по умолчанию из node_modules); нет эталона — исключения нет.
 */
export function isPristineBridge(where, bytes, original = BRIDGE_ORIGINAL) {
  if (where.split(sep).join('/') !== BRIDGE_FILE) return false;
  return existsSync(original) && Buffer.compare(bytes, readFileSync(original)) === 0;
}

/**
 * Возвращает { violations, allowed, bridgeUrls }: найденные адреса с файлами; bridgeUrls — адреса внутри
 * нетронутого playgama-bridge.js (null — такого файла в сборке нет).
 */
export function scanUrls(dir, bridgeOriginal = BRIDGE_ORIGINAL) {
  const violations = [];
  const allowed = new Map();
  let bridgeUrls = null;
  for (const file of listFiles(dir)) {
    if (!TEXT_EXTENSIONS.has(extname(file).toLowerCase())) continue;
    const bytes = readFileSync(file);
    const text = bytes.toString('utf8');
    const where = relative(dir, file);
    if (isPristineBridge(where, bytes, bridgeOriginal)) {
      bridgeUrls = urlsIn(text);
      continue;
    }
    for (const match of text.matchAll(URL_PATTERN)) {
      const url = trimUrl(match[0]);
      if (isAllowed(url)) {
        allowed.set(url, (allowed.get(url) ?? new Set()).add(where));
      } else {
        violations.push({ url, file: where });
      }
    }
  }
  return { violations, allowed, bridgeUrls };
}

function main() {
  const dir = resolve(process.argv[2] ?? 'dist');
  const { violations, allowed, bridgeUrls } = scanUrls(dir);
  for (const [url, files] of allowed) console.log(`  разрешён  ${url}  (${[...files].join(', ')})`);
  if (bridgeUrls) {
    console.log(`  ${BRIDGE_FILE}: совпадает побайтно с node_modules/@playgama/bridge, адресов внутри ${bridgeUrls.length}:`);
    for (const url of bridgeUrls) console.log(`    bridge  ${url}`);
  }
  if (violations.length > 0) {
    console.error(`check-urls: внешние адреса в ${dir}:`);
    for (const v of violations) console.error(`  ✗ ${v.url}  (${v.file})`);
    process.exit(1);
  }
  console.log(`check-urls: внешних адресов нет (${dir})${bridgeUrls ? `, кроме нетронутого ${BRIDGE_FILE}` : ''}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
