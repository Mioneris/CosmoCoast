// E2E Ф13: полоска «до прыжка» (вариант F) и карта галактики на вкладке «Сектора».
// Полоска (с Ф25 — в режиме «лопания»: сектор 1 при открытых 1..2; на ?sector=5 вместо неё плашка «скоро», см. f25.mjs): ?bar=50 — звёзды у переднего края
// заливки при росте; ?bar=59 — после лопания полоска мигает, на паузе стоит, после прыжка гаснет; scale не меняется. Карта: тап по области (в том числе под туманом) → плашка; покупка → туман
// отступает → «Поехали!» → гиперпрыжок без interstitial; «Лететь» → interstitial travel; тап по пустому закрывает плашку;
// свайп по карте не лопает тела и не открывает плашку; текстуры карты освобождаются при закрытии атласа.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f13.mjs
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

// число карточек — из каталога (с Ф22 — 73), а не зашитое
const SPECIES_COUNT = JSON.parse(readFileSync(new URL('../../assets/species.json', import.meta.url), 'utf8')).length;

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5200;

let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const errors = [];
const logs = [];

const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);

async function open(query) {
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'info') logs.push(m.text());
  });
  await pg.goto(`http://localhost:${PORT}/?lang=ru&${query}`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForTimeout(700);
  await pg.evaluate(() => {
    const c = window.__cosmoGame.scene.getScene('game').deps.session.core;
    const tap = c.tap.bind(c);
    window.__tapCalls = 0;
    c.tap = (x, y) => {
      window.__tapCalls += 1;
      return tap(x, y);
    };
  });
  return pg;
}

// Ф25: на ?sector=5 вместо полоски плашка «скоро». Полоска «лопания» — в секторе 1 при открытых 1..2 (рубеж выше текущего).
async function openBelow(query) {
  const pg = await open(query);
  await pg.evaluate(() => {
    window.__cosmoGame.scene.getScene('game').deps.session.run((c) => c.load(JSON.stringify({ ...c.snapshot(), sector: 1 })));
  });
  await pg.waitForTimeout(200);
  return pg;
}

async function popOne(pg) {
  for (let i = 0; i < 80; i++) {
    const ok = await pg.evaluate(() => {
      const s = window.__cosmoGame.scene.getScene('game').deps.session;
      const f = s.core.frames()[0];
      if (!f) return false;
      s.run((c) => c.tap(f.x, f.y));
      return true;
    });
    if (ok) return;
    await pg.waitForTimeout(100);
  }
  throw new Error('нет тел для лопания');
}

const bar = (pg) => scene(pg, 'hud', (h) => ({ ...h.barFx.debug, scale: h.pulses.jumpBar.container.scale }));

// ---------- полоска ----------
console.log('# Полоска «до прыжка», вариант F');
{
  const pg = await openBelow('sector=2&bar=50&fps=1');
  const before = await bar(pg);
  check(before.stars === 0 && !before.full && before.overlayAlpha === 0, 'старт: звёзд нет, накладки нет', JSON.stringify(before));
  const seen = [];
  for (let i = 0; i < 3; i++) {
    await popOne(pg);
    await pg.waitForTimeout(260); // 180 мс заливка + задержки звёзд 0/60/120
    const info = await scene(pg, 'hud', (h) => {
      const b = h.barFx.bar;
      const front = b.cx - b.width / 2 + Math.max(b.width * h.barFx.debug.shown, b.height);
      return { stars: h.barFx.debug.stars, shown: h.barFx.debug.shown, front, xs: h.barFx.stars.map((s) => s.x), ys: h.barFx.stars.map((s) => s.y), inUse: h.gamePool()?.inUse ?? -1 };
    });
    seen.push(info);
  }
  check(seen.every((s) => s.stars >= 3), 'каждое лопание, пока полоска растёт, рождает звёзды (3 на лопание)', seen.map((s) => s.stars).join(', '));
  const last = seen[seen.length - 1];
  check(last.ys.every((y) => Math.abs(y - 117) < 0.5) && last.xs.every((x) => Math.abs(x - last.front) < 24), 'звёзды рождаются у переднего края заливки (y 117)', JSON.stringify({ front: last.front, xs: last.xs, ys: last.ys }));
  check(last.inUse >= 3, 'звёзды заняли места в общем пуле частиц', String(last.inUse));
  await pg.waitForTimeout(1300);
  const gone = await bar(pg);
  check(gone.stars === 0, 'звёзды живут ≈0,9 с и освобождают места пула', JSON.stringify(gone));
  check((await scene(pg, 'hud', (h) => h.gamePool()?.inUse ?? -1)) <= 1, 'после жизни звёзд пул частиц вернулся');
  const grown = await bar(pg);
  check(grown.scale === 1 && !grown.full, 'при росте полоска не утолщается (scale 1)', String(grown.scale));
  const fps = await pg.evaluate(() => document.body.innerText.length >= 0);
  check(fps, 'страница с ?fps=1 жива');
  await pg.close();
}

{
  const pg = await openBelow('sector=2&bar=59');
  await popOne(pg);
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
  await pg.waitForTimeout(400);
  const full = await scene(pg, 'hud', (h) => h.barFx.debug.full);
  check(full, 'после 60-го лопания полоска полная');
  // оверлей прыжка открыт — мигание стоит; «×» → мигает дальше
  const during = [];
  for (let i = 0; i < 4; i++) {
    during.push(await scene(pg, 'hud', (h) => h.barFx.debug.overlayAlpha));
    await pg.waitForTimeout(150);
  }
  check(Math.max(...during) - Math.min(...during) < 1e-6, 'под оверлеем прыжка мигание стоит', during.map((x) => x.toFixed(3)).join(' '));
  await pg.mouse.click(446, 254); // «×»
  await pg.waitForTimeout(500);
  const blink = [];
  for (let i = 0; i < 22; i++) {
    blink.push(await scene(pg, 'hud', (h) => h.barFx.debug.overlayAlpha));
    await pg.waitForTimeout(60);
  }
  check(Math.min(...blink) < 0.15 && Math.max(...blink) > 0.85, 'после «×» полоска мигает циан ↔ фиолетовый (α накладки 0↔1 за период ≈1 с)', `${Math.min(...blink).toFixed(2)}…${Math.max(...blink).toFixed(2)}`);
  const sc = await bar(pg);
  check(sc.scale === 1, 'у полной полоски scale не меняется', String(sc.scale));
  // пауза платформы игры: экран паузы
  await scene(pg, 'hud', (h) => h.openPause());
  await pg.waitForTimeout(300);
  const paused = [];
  for (let i = 0; i < 4; i++) {
    paused.push(await scene(pg, 'hud', (h) => h.barFx.debug.overlayAlpha));
    await pg.waitForTimeout(150);
  }
  check(Math.max(...paused) - Math.min(...paused) < 1e-6, 'на паузе мигание стоит', paused.map((x) => x.toFixed(3)).join(' '));
  await pg.evaluate(() => {
    const g = window.__cosmoGame;
    g.scene.stop('pause');
    g.scene.resume('game');
  });
  await pg.waitForTimeout(700);
  const resumed = [];
  for (let i = 0; i < 10; i++) {
    resumed.push(await scene(pg, 'hud', (h) => h.barFx.debug.overlayAlpha));
    await pg.waitForTimeout(80);
  }
  check(Math.max(...resumed) - Math.min(...resumed) > 0.2, 'после паузы мигание идёт дальше', resumed.map((x) => x.toFixed(2)).join(' '));
  // тап по полной полоске открывает оверлей; «Поехали!» → прыжок, накладка гаснет
  await pg.mouse.click(270, 124);
  await pg.waitForTimeout(500);
  check(await pg.evaluate(() => window.__cosmoGame.scene.isActive('jump')), 'тап по полной полоске после «×» открывает оверлей');
  await pg.mouse.click(270, 574);
  await pg.waitForFunction(() => { const st = window.__cosmoGame.scene.getScene('game').deps.session.core.status(); return st.sector === 2 && !st.hyperjumping; }, null, { timeout: 8000 }).catch(() => undefined);
  await pg.waitForTimeout(400);
  const after = await bar(pg);
  // прилёт на рубеж 2: полоска в режиме «пыль», заливка = пыль / цена (не 0), счётчик лопаний обнулён
  const st = await core(pg, (c) => c.status());
  check(!after.full && after.overlayAlpha === 0 && st.jumpProgress === 0 && Math.abs(after.shown - st.jumpBarFill) < 1e-3, 'после прыжка счётчик обнулён, не полная, накладка и ореол погасли, заливка = пыль / цена', JSON.stringify(after));
  await pg.close();
}

// ---------- карта ----------
console.log('# Карта галактики');
{
  const pg = await open('sector=2&dust=600&ads=ok');
  await pg.mouse.click(100, 850);
  await pg.waitForTimeout(600);
  const t0 = await scene(pg, 'atlas', (s) => s.deps.store.stats());
  await pg.mouse.click(270, 144);
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('atlas').galaxy.debug.texturesReady, null, { timeout: 8000 }).catch(() => undefined);
  await pg.waitForTimeout(300);
  const t1 = await scene(pg, 'atlas', (s) => ({ stats: s.deps.store.stats(), ready: s.galaxy.debug.texturesReady, has: s.deps.store.has('map:river') }));
  check(t1.ready && t1.has, 'текстуры карты созданы при первом открытии вкладки «Сектора»', JSON.stringify(t1));
  console.log(`  память текстур карты: +${((t1.stats.bytes - t0.bytes) / 1048576).toFixed(2)} МБ, +${t1.stats.count - t0.count} текстур`);
  check(t1.stats.count - t0.count === 7, 'карта — 7 текстур (река, край тумана, 5 сцен)', String(t1.stats.count - t0.count));
  const none = await scene(pg, 'atlas', (s) => ({ sel: s.galaxy.debug.selected, edge: s.galaxy.debug.edge }));
  check(none.sel === null && none.edge === 534, 'при открытии вкладки плашки нет; край тумана 534 (открыты 1–2)', JSON.stringify(none));

  await pg.mouse.click(200, 486); // область 3 — под туманом
  await pg.waitForTimeout(500);
  const plate = await scene(pg, 'atlas', (s) => s.galaxy.debug);
  check(plate.selected === 3 && plate.plate.visible && plate.plate.action === 'buy', 'тап по области 3 под туманом → кольцо и плашка с «Купить»', JSON.stringify(plate.plate));

  await pg.mouse.click(480, 300); // пустое место
  await pg.waitForTimeout(400);
  check((await scene(pg, 'atlas', (s) => s.galaxy.debug.selected)) === null, 'тап по пустому месту закрывает плашку');
  await pg.mouse.click(200, 486);
  await pg.waitForTimeout(400);
  await pg.mouse.click(200, 486);
  await pg.waitForTimeout(400);
  check((await scene(pg, 'atlas', (s) => s.galaxy.debug.selected)) === null, 'повторный тап по той же области закрывает плашку');
  await pg.mouse.click(200, 486);
  await pg.waitForTimeout(400);
  await pg.mouse.click(185, 722); // другая область
  await pg.waitForTimeout(400);
  const sw = await scene(pg, 'atlas', (s) => s.galaxy.debug);
  check(sw.selected === 1 && sw.plate.sector === 1, 'тап по другой области переключает плашку', JSON.stringify(sw.plate));
  await pg.mouse.click(270, 144);
  await pg.waitForTimeout(100);
  // смена вкладки закрывает плашку
  await pg.mouse.click(102, 144); // «Карточки»
  await pg.waitForTimeout(300);
  check((await scene(pg, 'atlas', (s) => s.galaxy.debug.selected)) === null, 'смена вкладки закрывает плашку');
  const cardsLen = await scene(pg, 'atlas', (s) => s.cards.length);
  check(cardsLen === SPECIES_COUNT, `${SPECIES_COUNT} карточек на вкладке «Карточки» не задеты`, String(cardsLen));
  await pg.mouse.click(270, 144);
  await pg.waitForTimeout(400);

  // свайп по карте
  const tapsBefore = await pg.evaluate(() => window.__tapCalls);
  await pg.mouse.move(270, 420);
  await pg.mouse.down();
  await pg.mouse.move(270, 380, { steps: 5 });
  await pg.mouse.move(270, 340, { steps: 5 });
  await pg.mouse.up();
  await pg.waitForTimeout(300);
  const swiped = await scene(pg, 'atlas', (s) => s.galaxy.debug.selected);
  check(swiped === null && (await pg.evaluate(() => window.__tapCalls)) === tapsBefore, 'свайп по карте не открывает плашку и не лопает тела');
  // свайп, начатый на области, тоже не открывает плашку
  await pg.mouse.move(200, 486);
  await pg.mouse.down();
  await pg.mouse.move(200, 440, { steps: 6 });
  await pg.mouse.up();
  await pg.waitForTimeout(300);
  check((await scene(pg, 'atlas', (s) => s.galaxy.debug.selected)) === null, 'свайп с области не открывает плашку (порог 12 px)');

  // покупка из плашки
  await pg.mouse.click(200, 486);
  await pg.waitForTimeout(500);
  const dustBefore = await core(pg, (c) => c.status().dust);
  await pg.mouse.click(425, 866);
  await pg.waitForTimeout(550);
  const mid = await scene(pg, 'atlas', (s) => s.galaxy.debug);
  check(mid.purchasing && mid.edge < 534 && mid.edge > 416, 'после покупки туман отступает плавно (край между 534 и 416)', String(mid.edge));
  await pg.waitForTimeout(1000);
  const done = await scene(pg, 'atlas', (s) => s.galaxy.debug);
  const dustAfter = await core(pg, (c) => c.status().dust);
  check(!done.purchasing && done.edge === 416 && done.plate.action === 'go' && done.plate.visible, 'туман отступил до 416, плашка осталась и показывает «Поехали!»', JSON.stringify(done));
  check(dustBefore - dustAfter === 500, 'пыль списана (−500)', `${dustBefore} → ${dustAfter}`);
  const interBefore = logs.filter((l) => l.includes('ads] interstitial')).length;
  await pg.mouse.click(425, 866);
  await pg.waitForTimeout(500);
  check(!(await pg.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), '«Поехали!» из плашки закрыла атлас');
  check(await core(pg, (c) => c.status().hyperjumping), 'гиперпрыжок идёт');
  check(logs.filter((l) => l.includes('ads] interstitial')).length === interBefore, 'покупочный прыжок без interstitial');
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().sector === 3, null, { timeout: 8000 }).catch(() => undefined);
  check((await core(pg, (c) => c.status().sector)) === 3, 'прилёт в сектор 3');
  const released = await pg.evaluate(() => {
    const g = window.__cosmoGame;
    return { exists: g.textures.exists('map:river') || g.textures.exists('map:fog-edge') || g.textures.exists('map:region-3') };
  });
  check(!released.exists, 'текстуры карты освобождены при закрытии атласа', JSON.stringify(released));
  await pg.close();
}

{
  const pg = await open('sector=3&ads=ok');
  await core(pg, `(c) => { const s = c.snapshot(); c.load(JSON.stringify({ ...s, jumpProgress: 30, flags: { ...s.flags, firstJump: true } })); }`);
  await pg.waitForTimeout(300);
  await pg.mouse.click(100, 850);
  await pg.waitForTimeout(600);
  await pg.mouse.click(270, 144);
  await pg.waitForTimeout(1200);
  const edge = await scene(pg, 'atlas', (s) => s.galaxy.debug.edge);
  check(edge === 416, 'при 1–3 открытых край тумана 416 (486 − 70)', String(edge));
  await pg.mouse.click(185, 722);
  await pg.waitForTimeout(500);
  const pl = await scene(pg, 'atlas', (s) => s.galaxy.debug.plate);
  check(pl.visible && pl.action === 'fly' && pl.sector === 1, 'плашка открытого не текущего сектора: «Лететь»', JSON.stringify(pl));
  const interBefore = logs.filter((l) => l.includes('ads] interstitial')).length;
  await pg.mouse.click(425, 866);
  await pg.waitForTimeout(500);
  const lines = logs.filter((l) => l.includes('ads] interstitial')).slice(interBefore);
  check(lines.length === 1 && lines[0].endsWith('travel'), '«Лететь» вызвала [ads] interstitial travel', lines.join(' | '));
  check(await core(pg, (c) => c.status().hyperjumping), 'гиперпрыжок в выбранный сектор идёт');
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().sector === 1, null, { timeout: 8000 }).catch(() => undefined);
  check((await core(pg, (c) => c.status().sector)) === 1, 'прилёт в сектор 1');
  await pg.close();
}

{
  const pg = await open('sector=5&dust=1&fps=1');
  await pg.mouse.click(100, 850);
  await pg.waitForTimeout(600);
  await pg.mouse.click(270, 144);
  await pg.waitForTimeout(1200);
  const all = await scene(pg, 'atlas', (s) => ({ edge: s.galaxy.debug.edge, ready: s.galaxy.debug.texturesReady }));
  check(all.edge === null && all.ready, 'при всех пяти секторах тумана нет, все сцены видны', JSON.stringify(all));
  await pg.mouse.click(245, 250);
  await pg.waitForTimeout(500);
  const pl5 = await scene(pg, 'atlas', (s) => s.galaxy.debug.plate);
  check(pl5.visible && pl5.sector === 5 && pl5.action === 'here', 'плашка текущего сектора: метка «Здесь»', JSON.stringify(pl5));
  await pg.close();
}

check(errors.length === 0, 'ни одной ошибки в консоли', errors.join(' | '));
await browser.close();
await server.close();
process.exit(failed > 0 ? 1 : 0);
