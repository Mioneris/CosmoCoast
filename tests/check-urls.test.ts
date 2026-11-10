// tools/check-urls.mjs ловит внешние адреса и пропускает только allowlist.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BRIDGE_FILE, BRIDGE_ORIGINAL, isAllowed, isPristineBridge, scanUrls } from '../tools/check-urls.mjs';

const dir = mkdtempSync(join(tmpdir(), 'cosmo-check-urls-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('check-urls', () => {
  it('allowlist: пространства имён w3.org и строки Phaser, остальное — нет', () => {
    expect(isAllowed('http://www.w3.org/2000/svg')).toBe(true);
    expect(isAllowed('https://phaser.io')).toBe(true);
    expect(isAllowed('https://phaser.io/download')).toBe(false);
    expect(isAllowed('https://fonts.googleapis.com/css2?family=Nunito')).toBe(false);
  });

  it('находит внешний адрес в JS и CSS, пропускает разрешённые и бинарные файлы', () => {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    writeFileSync(join(dir, 'assets', 'a.js'), 'fetch("https://evil.example.com/track?id=1");');
    writeFileSync(join(dir, 'assets', 'b.css'), "@import url('https://fonts.googleapis.com/css2');");
    writeFileSync(join(dir, 'assets', 'f.woff2'), 'https://ignored.example.com');

    const { violations, allowed } = scanUrls(dir);
    expect(violations.map((v) => v.url).sort()).toEqual([
      'https://evil.example.com/track?id=1',
      'https://fonts.googleapis.com/css2',
    ]);
    expect([...allowed.keys()]).toEqual(['http://www.w3.org/2000/svg']);
  });

  it('playgama-bridge.js: исключение только по точному имени в корне и побайтному совпадению с оригиналом', () => {
    const original = readFileSync(BRIDGE_ORIGINAL);
    const build = mkdtempSync(join(tmpdir(), 'cosmo-check-urls-bridge-'));
    try {
      mkdirSync(join(build, 'assets'));
      writeFileSync(join(build, 'index.html'), '<script src="./playgama-bridge.js"></script>');

      // нетронутый файл в корне: его адреса не нарушение и перечислены отдельно
      writeFileSync(join(build, BRIDGE_FILE), original);
      const pristine = scanUrls(build);
      expect(pristine.violations).toEqual([]);
      expect(pristine.bridgeUrls?.length ?? 0).toBeGreaterThan(0);
      expect(isPristineBridge(BRIDGE_FILE, original)).toBe(true);

      // тот же файл под другим именем или в подпапке — обычный файл
      expect(isPristineBridge('assets/playgama-bridge.js', original)).toBe(false);
      expect(isPristineBridge('playgama-bridge.min.js', original)).toBe(false);
      writeFileSync(join(build, 'assets', BRIDGE_FILE), original);
      const copy = scanUrls(build);
      expect(copy.violations.length).toBeGreaterThan(0);
      expect(copy.violations.every((v) => v.file === join('assets', BRIDGE_FILE))).toBe(true);
      rmSync(join(build, 'assets', BRIDGE_FILE));

      // правка в один байт снимает исключение: адреса файла становятся нарушениями
      writeFileSync(join(build, BRIDGE_FILE), Buffer.concat([original, Buffer.from('\n')]));
      const patched = scanUrls(build);
      expect(patched.bridgeUrls).toBeNull();
      expect(patched.violations.length).toBeGreaterThan(0);

      // чужой файл с этим именем тоже не проходит
      writeFileSync(join(build, BRIDGE_FILE), 'fetch("https://evil.example.com/x");');
      expect(scanUrls(build).violations.map((v) => v.url)).toEqual(['https://evil.example.com/x']);
    } finally {
      rmSync(build, { recursive: true, force: true });
    }
  });
});
