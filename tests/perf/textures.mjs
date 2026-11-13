// Замер текстур из SVG (Ф7): память после загрузки, на ?sector=5 через N минут игры и после прохода по атласу,
// CPU кадра на гиперпрыжке с прогревом. Разовый замер для отчёта, в npm run check не входит.
// Запуск: node tests/perf/textures.mjs [минут=5]. Playwright — из окружения (NODE_PATH), как в fps.mjs.
// Оценка МБ — RGBA без сжатия (ширина × высота × 4), то есть то, что текстуры занимают в видеопамяти.
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const minutes = Number(process.argv[2] ?? 5);
const SPECIES_COUNT = JSON.parse(readFileSync(new URL('../../assets/species.json', import.meta.url), 'utf8')).length;
const VIEWPORT = { width: 540, height: 960 };
const PORT = 5196;
const mb = (bytes) => (bytes / 1048576).toFixed(1);
const quantile = (xs, q) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const errors = [];
const open = async (query) => {
  const page = await browser.newPage({ viewport: VIEWPORT });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const t0 = Date.now();
  await page.goto(`http://localhost:${PORT}/${query}`);
  await page.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  return { page, loadMs: Date.now() - t0 };
};
const tex = (page) =>
  page.evaluate(() => {
    const s = window.__cosmoStore.stats();
    const heap = performance.memory ? performance.memory.usedJSHeapSize : 0;
    // все текстуры Phaser (SVG + запечённые UI + фон/виньетка), RGBA
    let allBytes = 0;
    for (const t of Object.values(window.__cosmoGame.textures.list)) for (const src of t.source ?? []) allBytes += src.width * src.height * 4;
    return { count: s.count, bytes: s.bytes, allBytes, pending: window.__cosmoStore.pending, phaserKeys: window.__cosmoGame.textures.getTextureKeys().length, heap };
  });
const line = (name, t) => console.log(`${name}: текстур из SVG ${t.count} (в менеджере Phaser ${t.phaserKeys}), ${mb(t.bytes)} МБ из SVG, ${mb(t.allBytes)} МБ все текстуры, очередь ${t.pending}, JS-куча ${mb(t.heap)} МБ`);

try {
  // 1. после загрузки (сектор 1)
  {
    const { page, loadMs } = await open('?fps=1');
    await page.waitForTimeout(1500);
    const phases = await page.evaluate(() => performance.getEntriesByType('navigation')[0]?.duration ?? 0);
    line('после загрузки, сектор 1', await tex(page));
    console.log(`  до играбельного кадра (HUD активен): ${loadMs} мс (навигация ${Math.round(phases)} мс), локально, без сети`);
    // 3. проход по атласу: листаем «Карточки» до конца и обратно
    await page.evaluate(() => {
      const g = window.__cosmoGame;
      g.scene.getScene('hud').scene.get('hud');
    });
    await page.mouse.click(270, 480);
    await page.waitForTimeout(500);
    await page.mouse.click(100, 850);
    await page.waitForTimeout(800);
    for (let i = 0; i < 30; i++) {
      await page.mouse.move(270, 600);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(800);
    line(`после прохода по атласу (сектор 1 → арт всех ${SPECIES_COUNT} карточек)`, await tex(page));
    await page.close();
  }
  // 2. ?sector=5: сразу и через N минут игры с тапами
  {
    const { page, loadMs } = await open('?sector=5&fps=1');
    await page.waitForTimeout(1500);
    line('?sector=5 после загрузки', await tex(page));
    console.log(`  до играбельного кадра: ${loadMs} мс; фоновый прогрев пула сектора 5 идёт после него`);
    const end = Date.now() + minutes * 60_000;
    let popped = 0;
    while (Date.now() < end) {
      const f = await page.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.frames().filter((x) => x.alpha > 0.6).map((x) => ({ x: x.x, y: x.y }))[0] ?? null);
      if (f && f.x > 40 && f.x < 500 && f.y > 300 && f.y < 700) {
        await page.mouse.click(f.x, f.y);
        popped += 1;
      }
      await page.waitForTimeout(400);
    }
    line(`?sector=5 через ${minutes} мин (тапов ${popped})`, await tex(page));
    await page.close();
  }
  // 4. CPU кадра на гиперпрыжке с прогревом
  for (const sc of [
    { name: 'прыжок 1→2 сразу после старта (прогрев сектора 2)', query: '?fps=1&dust=500', buy: 2 },
    { name: 'прыжок 4→5 (прогрев сектора 5; сектора 1–4 догружены фоном)', query: '?fps=1&sector=4&dust=3500', buy: 5, settleMs: 8000 },
  ]) {
    const { page } = await open(sc.query);
    await page.waitForTimeout(sc.settleMs ?? 1500);
    const before = await tex(page);
    const result = await page.evaluate(
      (buy) =>
        new Promise((resolve) => {
          const session = window.__cosmoGame.scene.getScene('game').deps.session;
          const frames = window.__cosmoFrames;
          const from = frames.samples.length;
          const startedAt = frames.samples.length;
          session.run((c) => c.buySector(buy));
          session.run((c) => c.flyToBoughtSector());
          setTimeout(() => resolve({ samples: frames.samples.slice(Math.max(0, startedAt - 0)), from }), 2200);
        }),
      sc.buy,
    );
    const after = await tex(page);
    const s = result.samples;
    console.log(`${sc.name}: CPU шага, мс: p50 ${quantile(s, 0.5).toFixed(2)}, p95 ${quantile(s, 0.95).toFixed(2)}, max ${Math.max(...s).toFixed(2)} (кадров ${s.length}); текстур ${before.count} → ${after.count}`);
    await page.close();
  }
  console.log(errors.length ? `ОШИБКИ: ${errors.join('; ')}` : 'ошибок страницы нет');
} finally {
  await browser.close();
  await server.close();
}
