// tools/check-urls.mjs ловит внешние адреса и пропускает только allowlist.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { isAllowed, scanUrls } from '../tools/check-urls.mjs';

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
});
