// Проверка самих проверок: ESLint обязан поймать намеренные нарушения границ слоёв,
// запрет Web Storage и строки интерфейса мимо t(). Фикстуры лежат в tests/fixtures/layers
// (исключены из `eslint .` и tsc) и линтуются так, будто лежат по указанному пути в src/.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it, vi } from 'vitest';

// Первый прогон ESLint на холодную идёт секунды (2,6 с на машине Ильяса); дефолтные 5 с — впритык.
vi.setConfig({ testTimeout: 30_000 });

const ROOT = resolve(import.meta.dirname, '..');
const eslint = new ESLint({ cwd: ROOT });

interface Finding {
  readonly ruleId: string | null;
  readonly line: number;
}

async function lintAs(fixture: string, virtualPath: string): Promise<Finding[]> {
  const code = readFileSync(resolve(ROOT, 'tests/fixtures/layers', fixture), 'utf8');
  const [result] = await eslint.lintText(code, { filePath: resolve(ROOT, virtualPath) });
  if (!result) throw new Error(`ESLint не вернул результат для ${fixture}`);
  return result.messages.map(({ ruleId, line }) => ({ ruleId, line }));
}

const rules = (findings: Finding[]): (string | null)[] => findings.map((f) => f.ruleId);

describe('границы слоёв (ESLint)', () => {
  it('core не импортирует phaser', async () => {
    expect(rules(await lintAs('core-imports-phaser.ts', 'src/core/leak.ts'))).toContain('no-restricted-imports');
  });

  it('core не импортирует game и services', async () => {
    const findings = await lintAs('core-imports-game.ts', 'src/core/leak.ts');
    expect(findings.filter((f) => f.ruleId === 'no-restricted-imports')).toHaveLength(2);
  });

  it('core не использует Math.random, Date.now и window', async () => {
    const findings = await lintAs('core-impure.ts', 'src/core/leak.ts');
    expect(rules(findings).filter((r) => r === 'no-restricted-properties')).toHaveLength(2);
    expect(rules(findings)).toContain('no-restricted-globals');
  });

  it('services не импортирует game', async () => {
    expect(rules(await lintAs('services-imports-game.ts', 'src/services/platform/leak.ts'))).toContain(
      'no-restricted-imports',
    );
  });

  it('разрешённые зависимости проходят без замечаний', async () => {
    expect(await lintAs('clean.ts', 'src/core/clean.ts')).toEqual([]);
    expect(await lintAs('game-clean.ts', 'src/game/view/clean.ts')).toEqual([]);
  });
});

describe('запреты Playgama и i18n (ESLint)', () => {
  it('localStorage, sessionStorage, indexedDB и document.cookie запрещены везде', async () => {
    for (const path of ['src/game/leak.ts', 'src/services/leak.ts', 'src/core/leak.ts']) {
      const findings = await lintAs('game-uses-storage.ts', path);
      const lines = new Set(
        findings
          .filter((f) => f.ruleId === 'no-restricted-globals' || f.ruleId === 'no-restricted-properties')
          .map((f) => f.line),
      );
      expect([...lines].sort(), path).toEqual([4, 5, 6, 7]);
    }
  });

  it('Playgama Bridge (пакет и глобальный объект) разрешён только в src/services/playgama/', async () => {
    for (const path of ['src/game/leak.ts', 'src/services/ads/leak.ts', 'src/core/leak.ts', 'src/main-leak.ts']) {
      const findings = await lintAs('game-uses-bridge.ts', path);
      const lines = new Set(findings.filter((f) => f.ruleId?.startsWith('no-restricted-')).map((f) => f.line));
      expect([...lines].sort((a, b) => a - b), path).toEqual([2, 7, 8]);
    }
    const inside = await lintAs('game-uses-bridge.ts', 'src/services/playgama/adapter.ts');
    expect(inside.filter((f) => f.ruleId?.startsWith('no-restricted-'))).toEqual([]);
    // запрет Web Storage в адаптерах Bridge остаётся
    const storage = await lintAs('game-uses-storage.ts', 'src/services/playgama/leak.ts');
    expect(new Set(storage.filter((f) => f.ruleId?.startsWith('no-restricted-')).map((f) => f.line)).size).toBe(4);
  });

  it('строковые литералы в add.text и setText запрещены', async () => {
    const findings = await lintAs('game-text-literal.ts', 'src/game/view/leak.ts');
    expect(findings.filter((f) => f.ruleId === 'no-restricted-syntax')).toHaveLength(2);
  });
});
