// Чистые модели игрового слоя тестируются в Node: ни Phaser, ни DOM, ни Web Storage.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../src/game');
const PURE = [join(ROOT, 'model'), join(ROOT, 'layout.ts'), join(ROOT, 'style.ts')];
const FORBIDDEN = [/from 'phaser'/, /\bwindow\b/, /\bdocument\b/, /localStorage/, /Math\.random/];

function files(path: string): string[] {
  if (path.endsWith('.ts')) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((e) => files(join(path, e.name)));
}

describe('src/game/model, layout.ts и style.ts без Phaser', () => {
  it.each(PURE.flatMap(files).map((f) => [f.slice(ROOT.length + 1), f]))('%s', (_name, path) => {
    const code = readFileSync(path, 'utf8')
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    for (const re of FORBIDDEN) expect(code).not.toMatch(re);
  });
});
