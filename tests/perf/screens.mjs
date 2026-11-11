// Замер открытия экранов (Ф14): атлас и «Темы» — задержка от тапа до первого кадра экрана, максимальный кадр и число кадров
// длиннее 50 мс за 1,5 с после тапа; холодное и повторное открытие, смена вкладки атласа. Базовая линия — те же 1,5 с без открытия.
// Профили: ?sector=1&dust=50 и ?sector=5&dust=99999. Разовый замер для отчёта, в npm run check не входит.
// Запуск: node tests/perf/screens.mjs [профиль: s1|s5]. Playwright — из окружения (NODE_PATH). В облаке GL программный:
// абсолютные числа выше, чем на ПК, важно сравнение «до / после».
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 5201;
const WINDOW_MS = 1500;
const LONG_MS = 50;
/** rAF-метки дрожат на доли мс: кадр ровно в 3 такта (50,0 мс) не считаем долгим. */
const TOLERANCE_MS = 1;
const only = process.argv[2] ?? null;
const PROFILES = [
  { id: 's1', query: 'sector=1&dust=50' },
  { id: 's5', query: 'sector=5&dust=99999' },
];

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const { SCREEN_LAYOUT, HUD_LAYOUT } = await server.ssrLoadModule('/src/game/layout.ts');
const browser = await chromium.launch();
const errors = [];

const sceneEval = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);

async function open(query) {
  const pg = await browser.newPage({ viewport: { width: 540, height: 960 } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await pg.goto(`http://localhost:${PORT}/?lang=ru&ads=ok&${query}`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  // дать догрузиться пулу тел и (после Ф14) прогреву экранов
  await pg.waitForFunction(() => window.__cosmoStore.pending === 0, null, { timeout: 60000 }).catch(() => undefined);
  await pg.waitForTimeout(2500);
  await pg.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const loop = (now) => {
      window.__frames.push([now, now - last]);
      last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  return pg;
}

/** Действие `act` (клики мышью) и кадры за WINDOW_MS после него. activeKey — сцена, чей первый активный кадр считаем. */
async function measure(pg, act, activeKey) {
  await pg.evaluate((key) => {
    window.__frames.length = 0;
    window.__t0 = null;
    window.__ready = null;
    document.addEventListener('pointerup', () => (window.__t0 = performance.now()), { once: true, capture: true });
    if (key) {
      const watch = () => {
        if (window.__ready === null && window.__t0 !== null && window.__cosmoGame.scene.isActive(key)) window.__ready = performance.now() - window.__t0;
        if (window.__ready === null) requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    }
  }, activeKey);
  await act();
  await pg.waitForTimeout(WINDOW_MS);
  return pg.evaluate(([limit, TOL]) => {
    const t0 = window.__t0 ?? 0;
    const ds = window.__frames.filter(([now]) => now >= t0).map(([, d]) => d);
    return { ready: window.__ready, max: Math.max(0, ...ds), long: ds.filter((d) => d > limit + TOL).length, frames: ds.length };
  }, [LONG_MS, TOLERANCE_MS]);
}

const fmt = (m) => `${m.ready === null ? '—' : Math.round(m.ready)} мс | ${Math.round(m.max)} мс | ${m.long} | ${m.frames}`;
const rows = [];
const row = (profile, name, m) => {
  rows.push(`| ${profile} | ${name} | ${fmt(m)} |`);
  console.log(`${profile} ${name}: открытие ${m.ready === null ? '—' : Math.round(m.ready)} мс, макс. кадр ${Math.round(m.max)} мс, кадров >${LONG_MS} мс: ${m.long}, кадров ${m.frames}`);
};

try {
  for (const p of PROFILES) {
    if (only && only !== p.id) continue;
    const pg = await open(p.query);
    const c = SCREEN_LAYOUT.close;
    const click = (x, y) => pg.mouse.click(x, y);
    const tabCenter = async (key, i) => {
      const b = await sceneEval(pg, key, `(s) => s.chrome.tabBox(${i})`);
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const closeAtlas = async () => {
      await click(c.cx, c.cy);
      await pg.waitForFunction(() => !window.__cosmoGame.scene.isActive('atlas'));
      await pg.waitForTimeout(600);
    };
    row(p.id, 'без открытия (база)', await measure(pg, async () => undefined, null));
    const atlasBtn = [HUD_LAYOUT.atlas.cx, HUD_LAYOUT.atlas.cy];
    row(p.id, 'атлас, холодное открытие', await measure(pg, () => click(...atlasBtn), 'atlas'));
    await pg.waitForTimeout(300);
    const [t1x, t1y] = await tabCenter('atlas', 1);
    row(p.id, 'атлас, вкладка «Сектора» (первая)', await measure(pg, () => click(t1x, t1y), null));
    const [t0x, t0y] = await tabCenter('atlas', 0);
    row(p.id, 'атлас, назад на «Карточки»', await measure(pg, () => click(t0x, t0y), null));
    row(p.id, 'атлас, «Сектора» повторно', await measure(pg, () => click(t1x, t1y), null));
    // третья вкладка (Ф14); до Ф14 её в атласе нет — тогда пропускаем
    const hasMusic = await sceneEval(pg, 'atlas', '(s) => s.chrome.tabCount >= 3');
    if (hasMusic) {
      const [t2x, t2y] = await tabCenter('atlas', 2);
      row(p.id, 'атлас, вкладка «Музыка» (первая)', await measure(pg, () => click(t2x, t2y), null));
      row(p.id, 'атлас, «Музыка» повторно', await measure(pg, async () => {
        await click(t0x, t0y);
        await pg.waitForTimeout(300);
        await click(t2x, t2y);
      }, null));
    }
    await closeAtlas();
    row(p.id, 'атлас, повторное открытие', await measure(pg, () => click(...atlasBtn), 'atlas'));
    await closeAtlas();
    const themesBtn = [HUD_LAYOUT.themes.cx, HUD_LAYOUT.themes.cy];
    row(p.id, '«Темы», холодное открытие', await measure(pg, () => click(...themesBtn), 'themes'));
    await click(c.cx, c.cy);
    await pg.waitForFunction(() => !window.__cosmoGame.scene.isActive('themes'));
    await pg.waitForTimeout(600);
    row(p.id, '«Темы», повторное открытие', await measure(pg, () => click(...themesBtn), 'themes'));
    await pg.close();
  }
  console.log('\n| профиль | сценарий | открытие | макс. кадр | кадров >50 мс | кадров |\n|---|---|---|---|---|---|');
  for (const r of rows) console.log(r);
  if (errors.length) console.log(`\nОшибки страницы: ${errors.length}\n${errors.slice(0, 5).join('\n')}`);
} finally {
  await browser.close();
  await server.close();
}
