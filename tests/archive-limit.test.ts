// npm run pack падает, если архив больше config.json → release.maxArchiveBytes (Ф10а).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { config } from '../src/data';
import { archiveLimitError, readArchiveLimit } from '../tools/archive-limit.mjs';

const dir = mkdtempSync(join(tmpdir(), 'cosmo-archive-limit-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('лимит архива', () => {
  it('порог читается из config.json → release.maxArchiveBytes', () => {
    expect(readArchiveLimit(resolve(import.meta.dirname, '../config.json'))).toBe(config.release.maxArchiveBytes);
  });

  it('нет ключа или мусор — ошибка, а не «без лимита»', () => {
    const file = join(dir, 'config.json');
    for (const release of [{}, { maxArchiveBytes: 0 }, { maxArchiveBytes: '30000000' }, { maxArchiveBytes: 1.5 }]) {
      writeFileSync(file, JSON.stringify({ release }));
      expect(() => readArchiveLimit(file)).toThrow(/maxArchiveBytes/);
    }
  });

  it('ровно лимит проходит, на байт больше — сообщение с размером, лимитом и превышением', () => {
    const limit = config.release.maxArchiveBytes;
    expect(archiveLimitError(limit, limit)).toBeNull();
    expect(archiveLimitError(1, limit)).toBeNull();
    const message = archiveLimitError(limit + 1, limit);
    expect(message).toContain(String(limit + 1));
    expect(message).toContain(String(limit));
    expect(message).toContain('release.maxArchiveBytes');
    expect(message).toContain('превышение 1 байт');
  });
});
