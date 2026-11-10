// E2E Ф10в: перелёт между открытыми секторами — в строке открытого, не текущего сектора кнопка «Лететь»,
// тап → атлас закрыт, interstitial `travel` (после первого прыжка по полоске), гиперпрыжок с надписью прибытия,
// полоска не сбрасывается, firstJump не ставится, у выбранного сектора «Здесь»; до первого прыжка реклама не зовётся.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f10c.mjs
// Игра доступна как window.__cosmoGame только в dev-сборке. Печатает ✓/✗ по пунктам, код выхода 1 при ✗.
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5199;

let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const errors = [];

const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);

/** Игра на ?sector=2 (сектора 1–2 открыты, текущий 2) с флагом firstJump по желанию; журнал [ads]. */
async function start(firstJump) {
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  const logs = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'info') logs.push(m.text());
  });
  await pg.goto(`http://localhost:${PORT}/?lang=ru&ads=ok&sector=2&dust=50`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForTimeout(700);
  await core(pg, `(c) => { const s = c.snapshot(); c.load(JSON.stringify({ ...s, jumpProgress: 30, flags: { ...s.flags, firstJump: ${firstJump} } })); }`);
  await pg.waitForTimeout(300);
  return { pg, logs };
}

const openSectorsTab = async (pg) => {
  await pg.mouse.click(100, 850);
  await pg.waitForTimeout(600);
  await pg.mouse.click(396, 144);
  await pg.waitForTimeout(400);
};
/** Видимость кнопок строки: «Лететь» / «Поехали!» / метка «Здесь» по id сектора. */
const rowView = (pg, id) =>
  core(pg, `(c) => { const r = c.sectorRows().find((row) => row.id === ${id}); return r ? { state: r.state, fresh: r.fresh } : null; }`);

async function travel(firstJump) {
  const { pg, logs } = await start(firstJump);
  await openSectorsTab(pg);
  const before = await core(pg, (c) => ({ sector: c.status().sector, bar: c.status().jumpProgress, first: c.status().flags.firstJump }));
  check(before.sector === 2 && before.bar === 30, 'старт: сектор 2, полоска 30', JSON.stringify(before));
  await pg.mouse.click(185, 722); // область сектора 1 (карта галактики, Ф13)
  await pg.waitForTimeout(500);
  const plate = await scene(pg, 'atlas', (s) => s.galaxy.debug.plate);
  check(plate.visible && plate.sector === 1 && plate.action === 'fly', 'плашка открытого не текущего сектора 1 с кнопкой «Лететь»', JSON.stringify(plate));
  const interBefore = logs.filter((l) => l.includes('ads] interstitial')).length;
  await pg.mouse.click(425, 866); // кнопка плашки
  await pg.waitForTimeout(500);
  const mid = await core(pg, (c) => ({ jump: c.status().hyperjumping, sector: c.status().sector }));
  check(mid.jump, 'тап «Лететь» → гиперпрыжок идёт', JSON.stringify(mid));
  check(!(await pg.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), 'атлас закрыт');
  const interLogs = logs.filter((l) => l.includes('ads] interstitial')).slice(interBefore);
  if (firstJump) check(interLogs.length === 1 && interLogs[0].endsWith('travel'), 'interstitial travel вызван один раз', interLogs.join(' | '));
  else check(interLogs.length === 0, 'до первого прыжка по полоске interstitial не вызывается (requireFirstJump)', interLogs.join(' | '));
  await pg.waitForFunction(() => !window.__cosmoGame.scene.getScene('game').deps.session.core.status().hyperjumping, null, { timeout: 15000 }).catch(() => undefined);
  await pg.waitForTimeout(300);
  const arrived = await core(pg, (c) => ({ sector: c.status().sector, bar: c.status().jumpProgress, first: c.status().flags.firstJump, jump: c.status().hyperjumping, max: c.status().maxSector }));
  check(arrived.sector === 1 && !arrived.jump, 'прилёт в сектор 1', JSON.stringify(arrived));
  check(arrived.bar === 30, 'полоска «до прыжка» не сбросилась', String(arrived.bar));
  check(arrived.first === firstJump, 'флаг firstJump не изменился', String(arrived.first));
  check(arrived.max === 2, 'пул видов не изменился (максимальный открытый сектор)', String(arrived.max));
  const caption = await scene(pg, 'game', (s) => s.hyper === null);
  check(caption === true, 'анимация гиперпрыжка завершена');
  await pg.waitForTimeout(500);
  await openSectorsTab(pg);
  const rows = [await rowView(pg, 1), await rowView(pg, 2)];
  check(rows[0]?.state === 'here' && rows[1]?.state === 'open', 'в атласе «Здесь» у сектора 1, у сектора 2 — «Лететь»', JSON.stringify(rows));
  await pg.close();
}

console.log('# Перелёт после первого прыжка по полоске');
await travel(true);
console.log('# Перелёт до первого прыжка по полоске');
await travel(false);
check(errors.length === 0, 'ни одной ошибки в консоли', errors.join(' | '));

await browser.close();
await server.close();
process.exit(failed > 0 ? 1 : 0);
