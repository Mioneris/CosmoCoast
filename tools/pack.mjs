#!/usr/bin/env node
// npm run pack: сборка → проверка внешних адресов → проверка dist → zip в out/.
// Имя архива: cosmo-coast-<версия>-<короткий хэш>.zip (docs/playgama.md, §8). Печатает размер в байтах.
// Ф9: playgama-bridge-config.json рядом с index.html (валидный JSON) и playgama-bridge.js без правок
// (побайтное совпадение с node_modules/@playgama/bridge — иначе check-urls считает его адреса нарушением).
// Ф10а: архив больше config.json → release.maxArchiveBytes — ошибка (один архив для всех площадок ≤ 30 МБ).
// Ф23: аудио-лаборатория (src/dev/audio-lab, tools/audio-lab) в сборку не попадает — в dist нет её строк и файлов.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, relative, resolve, sep } from 'node:path';
import { zipSync } from 'fflate';
import { archiveLimitError, readArchiveLimit } from './archive-limit.mjs';
import { BRIDGE_FILE, listFiles, scanUrls } from './check-urls.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = resolve(ROOT, 'dist');
const OUT = resolve(ROOT, 'out');
const MAX_FILES = 8000; // YouTube Playables (Playgama 1.3.2)
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
const BRIDGE_CONFIG = 'playgama-bridge-config.json';
const SYSTEM_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

function fail(message, details = []) {
  console.error(`pack: ${message}`);
  for (const line of details) console.error(`  ✗ ${line}`);
  process.exit(1);
}

function run(command) {
  execSync(command, { cwd: ROOT, stdio: 'inherit' });
}

function shortHash() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return 'nogit';
  }
}

function isDirty() {
  try {
    return execSync('git status --porcelain', { cwd: ROOT, encoding: 'utf8' }).trim() !== '';
  } catch {
    return false;
  }
}

function checkDist(files) {
  const paths = files.map((file) => relative(DIST, file).split(sep).join('/'));
  if (!paths.includes('index.html')) fail('нет index.html в корне dist/');
  if (paths.length > MAX_FILES) fail(`файлов ${paths.length}, больше ${MAX_FILES}`);
  const badNames = paths.filter((p) => p.split('/').some((part) => !SAFE_NAME.test(part)));
  if (badNames.length > 0) fail('имена файлов вне [A-Za-z0-9._-]:', badNames);
  const system = paths.filter((p) => SYSTEM_FILES.has(basename(p)) || p.startsWith('__MACOSX/'));
  if (system.length > 0) fail('системные файлы в сборке:', system);
  checkBridge(paths);
  return paths;
}

/** Bridge в сборке (SDK Required steps 1–2): конфиг рядом с index.html, скрипт первым в <head>, не async. */
function checkBridge(paths) {
  if (!paths.includes(BRIDGE_CONFIG)) fail(`нет ${BRIDGE_CONFIG} рядом с index.html`);
  try {
    JSON.parse(readFileSync(resolve(DIST, BRIDGE_CONFIG), 'utf8'));
  } catch {
    fail(`${BRIDGE_CONFIG} — невалидный JSON`);
  }
  if (!paths.includes(BRIDGE_FILE)) fail(`нет ${BRIDGE_FILE} в корне dist/`);
  const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');
  const firstScript = /<script\b[^>]*>/i.exec(html)?.[0] ?? '';
  if (!firstScript.includes(BRIDGE_FILE)) fail(`первый <script> в index.html — не ${BRIDGE_FILE}`, [firstScript]);
  if (/\b(async|defer)\b|type="module"/i.test(firstScript)) fail(`${BRIDGE_FILE} подключён async/defer/module`, [firstScript]);
}

/** Строки и пути лаборатории Ф23, которых не должно быть в сборке. */
const LAB_MARKERS = ['audio-lab', 'cosmo-lab', 'cosmo-click-detector'];

function checkNoLab(files, paths) {
  const hits = [];
  paths.forEach((p, i) => {
    if (p.includes('audio-lab') || p.startsWith('tools/')) hits.push(`файл ${p}`);
    if (!/\.(js|html|css|json|mjs|txt)$/i.test(p)) return;
    const text = readFileSync(files[i], 'utf8');
    for (const marker of LAB_MARKERS) if (text.includes(marker)) hits.push(`${p}: «${marker}»`);
  });
  if (hits.length > 0) fail('в сборку попала аудио-лаборатория (Ф23):', hits);
  console.log('pack: аудио-лаборатории в сборке нет');
}

function main() {
  run('npm run build');

  const { violations, allowed, bridgeUrls } = scanUrls(DIST);
  if (violations.length > 0) fail('внешние адреса в dist/:', violations.map((v) => `${v.url} (${v.file})`));
  if (!bridgeUrls) fail(`${BRIDGE_FILE} отсутствует или отличается от node_modules/@playgama/bridge`);
  console.log(`pack: внешних адресов нет; разрешены по allowlist: ${[...allowed.keys()].join(', ') || '—'}`);
  console.log(`pack: ${BRIDGE_FILE} совпадает побайтно с node_modules/@playgama/bridge (адресов внутри: ${bridgeUrls.length})`);

  const files = listFiles(DIST);
  const paths = checkDist(files);
  checkNoLab(files, paths);

  const { version } = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  const archiveName = `cosmo-coast-${version}-${shortHash()}.zip`;
  const entries = Object.fromEntries(paths.map((p, i) => [p, readFileSync(files[i])]));
  const zip = zipSync(entries, { level: 9 });

  mkdirSync(OUT, { recursive: true });
  const archivePath = resolve(OUT, archiveName);
  writeFileSync(archivePath, zip);

  if (isDirty()) console.warn('pack: внимание — в рабочей копии есть незакоммиченные изменения, хэш в имени их не отражает');
  const bytes = statSync(archivePath).size;
  const limit = readArchiveLimit(resolve(ROOT, 'config.json'));
  console.log(`pack: ${relative(ROOT, archivePath)} — файлов ${paths.length}, ${bytes} байт (лимит ${limit})`);
  const tooBig = archiveLimitError(bytes, limit);
  if (tooBig) fail(tooBig);
}

main();
