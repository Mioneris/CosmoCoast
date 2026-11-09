#!/usr/bin/env node
// Сканирует сборку и падает на любом внешнем http(s)-адресе вне allowlist (Playgama 1.2.4, 1.2.5:
// внешние ресурсы и аналитика запрещены). Запуск: node tools/check-urls.mjs [папка=dist].
// Ф9 добавит исключение для playgama-bridge.js: точное имя + побайтное совпадение с node_modules/@playgama/bridge.
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

/** Возвращает { violations, allowed }: найденные адреса с файлами. */
export function scanUrls(dir) {
  const violations = [];
  const allowed = new Map();
  for (const file of listFiles(dir)) {
    if (!TEXT_EXTENSIONS.has(extname(file).toLowerCase())) continue;
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(URL_PATTERN)) {
      const url = trimUrl(match[0]);
      const where = relative(dir, file);
      if (isAllowed(url)) {
        allowed.set(url, (allowed.get(url) ?? new Set()).add(where));
      } else {
        violations.push({ url, file: where });
      }
    }
  }
  return { violations, allowed };
}

function main() {
  const dir = resolve(process.argv[2] ?? 'dist');
  const { violations, allowed } = scanUrls(dir);
  for (const [url, files] of allowed) console.log(`  разрешён  ${url}  (${[...files].join(', ')})`);
  if (violations.length > 0) {
    console.error(`check-urls: внешние адреса в ${dir}:`);
    for (const v of violations) console.error(`  ✗ ${v.url}  (${v.file})`);
    process.exit(1);
  }
  console.log(`check-urls: внешних адресов нет (${dir})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
