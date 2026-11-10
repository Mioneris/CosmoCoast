// Картинки для глаз штаба (Ф7), reports/f7/*.png, в сборку не входят:
//   contact-<тема>.png — 50 тел × 2 палитры на фоне каждой из 6 тем (гипотеза 1, контраст);
//   silhouettes.png — силуэты закрытых карточек (#1B2250 по альфе той же текстуры, как setTintFill);
//   boot-progress.png, boot-done.png — загрузочный экран с полосой прогресса (dev-сервер, сборка остановлена на ~40%).
// Запуск: npx tsx tools/f7/contact-sheets.ts [каталог вывода]. Playwright — из окружения (NODE_PATH).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { species, themesFile } from '../../src/data';
import { applyPalette, svgDataUrl } from '../../src/game/model/texture-plan';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = resolve(process.argv[2] ?? join(ROOT, 'reports/f7'));
const CELL = 104;
const COLUMNS = 10;

const bodySvg = (id: string): string => readFileSync(join(ROOT, 'assets/bodies', `${id}.svg`), 'utf8');

function cells(theme: { top: string; bottom: string }): string {
  return species
    .flatMap((s) => [0, 1].map((i) => ({ s, i, palette: s.palettes[i] })))
    .map(({ s, i, palette }) =>
      palette
        ? `<div class="c"><img width="${CELL - 8}" height="${CELL - 8}" src="${svgDataUrl(applyPalette(bodySvg(s.id), palette), 256, 256)}"><span>${s.id}:${i}</span></div>`
        : '<div class="c"></div>',
    )
    .join('');
}

const page = (body: string, bg: string): string => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:${bg};font:9px/1 sans-serif;color:#cfd6ff}
.g{display:grid;grid-template-columns:repeat(${COLUMNS},${CELL}px);width:${COLUMNS * CELL}px}
.c{height:${CELL + 12}px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:4px}
.c span{margin-top:2px;opacity:.7}
.k{width:${CELL - 12}px;height:${CELL - 12}px;background:#1B2250;margin:0}
</style><div class="g">${body}</div>`;

const browser = await chromium.launch();
try {
  const sheet = await browser.newPage({ viewport: { width: COLUMNS * CELL, height: 800 } });
  for (const theme of themesFile.themes) {
    await sheet.setContent(page(cells(theme), `linear-gradient(${theme.top},${theme.bottom})`));
    await sheet.waitForTimeout(500);
    await sheet.screenshot({ path: join(OUT, `contact-${theme.id}.png`), fullPage: true });
  }
  const closed = species
    .map((s) => `<div class="c" style="background:#0E1230;margin:3px;border-radius:12px;height:${CELL + 8}px"><div class="k" style="-webkit-mask:url('${svgDataUrl(bodySvg(s.id), 256, 256)}') center/contain no-repeat;mask:url('${svgDataUrl(bodySvg(s.id), 256, 256)}') center/contain no-repeat"></div><span>${s.id}</span></div>`)
    .join('');
  await sheet.setContent(page(closed, '#05060F'));
  await sheet.waitForTimeout(500);
  await sheet.screenshot({ path: join(OUT, 'silhouettes.png'), fullPage: true });
  await sheet.close();

  const server = await createServer({ root: ROOT, server: { port: 5197, strictPort: true }, logLevel: 'error' });
  await server.listen();
  try {
    const p = await browser.newPage({ viewport: { width: 540, height: 960 } });
    await p.goto('http://localhost:5197/?hold=1&lang=ru');
    // на ~40% останавливаем сборку (бюджет 0), снимаем кадр, потом возвращаем бюджет и ждём конца
    await p.waitForFunction(() => {
      const s = (window as unknown as { __cosmoStore?: { stats(): { count: number }; setBudget(n: number): void } }).__cosmoStore;
      if (s === undefined || s.stats().count < 24) return false;
      s.setBudget(0, 0);
      return true;
    });
    await p.waitForTimeout(300);
    await p.screenshot({ path: join(OUT, 'boot-progress.png') });
    await p.evaluate(() => (window as unknown as { __cosmoStore: { setBudget(n: number): void } }).__cosmoStore.setBudget(8));
    await p.waitForTimeout(2000);
    await p.screenshot({ path: join(OUT, 'boot-done.png') });
    await p.close();
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
console.log(`Картинки: ${OUT}`);
