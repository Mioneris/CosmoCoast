// Ядро чистое (docs/architecture.md): ни DOM, ни времени, ни случайности мимо портов.
// ESLint ловит это правилами; здесь — прямой поиск по исходникам как вторая страховка.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const CORE = resolve(import.meta.dirname, '../../src/core');
const FORBIDDEN = [/Math\.random/, /Date\.now/, /\bperformance\b/, /\bwindow\b/, /\bdocument\b/, /from 'phaser'/, /localStorage/];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
}

describe('core чистый', () => {
  it.each(files(CORE).map((f) => [f.slice(CORE.length + 1), f]))('%s', (_name, path) => {
    const code = readFileSync(path, 'utf8')
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    for (const re of FORBIDDEN) expect(code).not.toMatch(re);
  });
});
