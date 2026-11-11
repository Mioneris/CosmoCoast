// E2E Ф16: полоска «до прыжка» на рубеже показывает пыль до следующего сектора (spec «Прыжок», «Какой режим у полоски»).
// 1) ?sector=2&dust=100&bar=60 — режим «пыль», заливка = 100 / цена сектора 3, не полная; тап по полоске оверлея не открывает, прыжка нет.
// 2) ?sector=2&dust=<цена>&bar=0 — полная; тап → «Купить и лететь» → покупка → interstitial jump → прилёт в 3 (ждём опросом статуса).
// 3) пыль растёт от лопаний (звёзды), трата на тему уменьшает заливку (твин вниз), полная гаснет.
// 4) ?sector=3, игрок улетел в сектор 1 — режим «лопания», цель 3 (рубеж), полёт без покупки.
// 5) ?sector=5 — всё куплено: «лопания», круг (цель 1).
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f16.mjs
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5216;
const config = JSON.parse(readFileSync(new URL('../../config.json', import.meta.url), 'utf8'));
const price = (id) => config.sectors.find((s) => s.id === id).price;
const price3 = price(3);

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
const status = (pg) => core(pg, (c) => c.status());
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

/** Ждать условие в странице опросом (не паузой). fn — строка-выражение над core `c`. */
async function until(pg, fn, timeout = 10000) {
  try {
    await pg.waitForFunction(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`, null, { timeout, polling: 100 });
    return true;
  } catch {
    return false;
  }
}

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

const bar = (pg) => scene(pg, 'hud', (h) => ({ ...h.barFx.debug, zone: h.zones.get('jumpBar').input.enabled }));
const jumpActive = (pg) => pg.evaluate(() => window.__cosmoGame.scene.isActive('jump'));
const interstitials = (placement) => logs.filter((l) => l.includes(`ads] interstitial ${placement}`)).length;

// ---------- 1. рубеж, пыли мало, счётчик 60 (старый сейв) ----------
console.log('# Рубеж без пыли: полоска — пыль, не полная');
{
  const pg = await open('sector=2&dust=100&bar=60&ads=ok');
  const st = await status(pg);
  check(st.jumpBarMode === 'dust' && !st.jumpBarFull && st.jumpProgress === 60 && st.jumpTarget === 3, 'режим «пыль», не полная при jumpProgress 60', JSON.stringify({ mode: st.jumpBarMode, full: st.jumpBarFull, target: st.jumpTarget }));
  check(near(st.jumpBarFill, 100 / price3, 1e-6), `заливка = 100 / ${price3}`, String(st.jumpBarFill));
  const b = await bar(pg);
  check(near(b.shown, 100 / price3, 0.005) && !b.full && b.overlayAlpha === 0, 'на экране заливка по пыли, мигания нет', JSON.stringify(b));
  check(!b.zone, 'зона тапа по полоске выключена');
  await pg.mouse.click(270, 124);
  await pg.waitForTimeout(700);
  const after = await status(pg);
  check(!(await jumpActive(pg)) && !after.hyperjumping && after.sector === 2 && !after.jumpOverlayOpen, 'тап по полоске: оверлея нет, прыжка нет, сектор 2');
  check(interstitials('jump') === 0, 'interstitial jump не вызывался');
  const err = await core(pg, (c) => [c.openJumpOverlay(), c.startJump()]);
  check(err.every((r) => r[0]?.type === 'CommandRejected' && r[0].reason === 'barNotFull'), 'ядро: openJumpOverlay и startJump отказывают barNotFull', JSON.stringify(err));
  await pg.close();
}

// ---------- 2. рубеж, пыли хватает: «Купить и лететь» ----------
console.log('# Рубеж, пыли хватает: «Купить и лететь»');
{
  const pg = await open(`sector=2&dust=${price3}&bar=0&ads=ok`);
  const st = await status(pg);
  check(st.jumpBarMode === 'dust' && st.jumpBarFull && st.jumpBarFill === 1 && st.jumpProgress === 0, 'полная при jumpProgress 0: хватает на сектор 3', JSON.stringify({ fill: st.jumpBarFill, full: st.jumpBarFull }));
  await pg.waitForTimeout(700);
  const b = await bar(pg);
  check(b.full && b.shown === 1 && b.zone, 'полоска полная, мигает, зона тапа включена', JSON.stringify(b));
  check(!(await jumpActive(pg)), 'оверлей сам не открылся');
  await pg.mouse.click(270, 124);
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
  await pg.waitForTimeout(500);
  const texts = await scene(pg, 'jump', (s) => s.texts.map((t) => t.object.text));
  check(texts.includes('Прыжок в сектор «Пояс гигантов»') && texts.includes('Купить и лететь') && texts.includes(String(price3)), 'оверлей: «Прыжок в сектор «Пояс гигантов»», «Купить и лететь», цена', texts.join(' | '));
  check(!texts.some((x) => x.includes('Туманность')), 'названия текущего сектора в оверлее нет');
  const before = interstitials('jump');
  await pg.mouse.click(270, 572);
  const landed = await until(pg, '(c) => c.status().sector === 3 && !c.status().hyperjumping');
  const res = await core(pg, (c) => ({ sector: c.status().sector, dust: c.status().dust, bar: c.status().jumpProgress, first: c.status().flags.firstJump, owned: c.snapshot().sectors }));
  check(landed && res.owned.includes(3) && res.dust < 100 && res.bar === 0 && res.first, 'покупка → прилёт в сектор 3, пыль списана, полоска 0, firstJump', JSON.stringify(res));
  check(interstitials('jump') === before + 1, '[ads] interstitial jump вызван один раз');
  await pg.waitForTimeout(500);
  const after = await status(pg);
  check(after.jumpBarMode === 'dust' && !after.jumpBarFull && after.jumpTarget === 4, 'в секторе 3: снова «пыль», цель 4, не полная', JSON.stringify({ mode: after.jumpBarMode, target: after.jumpTarget, fill: after.jumpBarFill }));
  await pg.close();
}

// ---------- 3. рост от лопаний и падение от трат ----------
console.log('# Заливка идёт за пылью в обе стороны');
{
  const pg = await open(`sector=2&dust=${price3 - 40}&bar=0`);
  const s0 = await status(pg);
  check(!s0.jumpBarFull && near(s0.jumpBarFill, (price3 - 40) / price3, 1e-6), 'старт: почти полная, не полная');
  let grew = false;
  let stars = 0;
  for (let i = 0; i < 6 && !grew; i++) {
    const was = (await bar(pg)).shown;
    await popOne(pg);
    await pg.waitForTimeout(260);
    const b = await bar(pg);
    stars = Math.max(stars, b.stars);
    grew = b.shown > was;
  }
  check(grew, 'лопание растит заливку вместе с пылью');
  check(stars >= 3, 'при росте от лопания рождаются звёзды', String(stars));
  await pg.close();
}
{
  const pg = await open('sector=2&dust=700&bar=0');
  await pg.waitForTimeout(500);
  const s0 = await status(pg);
  check(s0.jumpBarFull && (await bar(pg)).full, 'dust 700: полная и мигает');
  await pg.evaluate(() => {
    window.__cosmoGame.scene.getScene('game').deps.session.run((c) => c.buyTheme('aurora'));
  });
  const sampled = [];
  for (let i = 0; i < 6; i++) {
    sampled.push((await bar(pg)).shown);
    await pg.waitForTimeout(40);
  }
  await pg.waitForTimeout(400);
  const s1 = await status(pg);
  const b1 = await bar(pg);
  check(s1.dust === 400 && near(s1.jumpBarFill, 0.8, 1e-6) && !s1.jumpBarFull, 'тема aurora (−300): заливка 400 / 500 = 0,8, не полная', JSON.stringify({ dust: s1.dust, fill: s1.jumpBarFill }));
  check(near(b1.shown, 0.8, 0.005) && !b1.full && b1.stars === 0, 'на экране заливка отъехала назад до 0,8, мигание погасло, звёзд нет', JSON.stringify(b1));
  check(sampled.some((v) => v < 1 && v > 0.8) || sampled[0] <= 0.8, 'спад идёт твином, не рывком', sampled.map((v) => v.toFixed(2)).join(' '));
  check(!b1.zone, 'зона тапа выключена вместе с «полной»');
  await pg.close();
}

// ---------- 4. ниже рубежа: лопания, цель — рубеж ----------
console.log('# Ниже рубежа: режим «лопания», цель — рубеж');
{
  const pg = await open('sector=3&ads=ok');
  await pg.mouse.click(100, 850);
  await pg.waitForTimeout(600);
  await pg.mouse.click(270, 144);
  await pg.waitForTimeout(1200);
  await pg.mouse.click(185, 722);
  await pg.waitForTimeout(500);
  await pg.mouse.click(425, 866);
  check(await until(pg, '(c) => c.status().sector === 1 && !c.status().hyperjumping'), 'перелёт в сектор 1 («Лететь» в атласе)');
  const st = await status(pg);
  check(st.jumpBarMode === 'pops' && st.jumpTarget === 3 && !st.jumpBarFull && st.jumpBarFill === 0, 'в секторе 1 при открытых 1..3: «лопания», цель 3, пустая', JSON.stringify({ mode: st.jumpBarMode, target: st.jumpTarget, fill: st.jumpBarFill }));
  await core(pg, `(c) => { const s = c.snapshot(); c.load(JSON.stringify({ ...s, jumpProgress: 59 })); }`);
  await pg.waitForTimeout(300);
  await popOne(pg);
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
  await pg.waitForTimeout(500);
  const texts = await scene(pg, 'jump', (s) => s.texts.map((t) => t.object.text));
  check(texts.includes('Прыжок в сектор «Пояс гигантов»') && texts.includes('Поехали!'), '60-е лопание: оверлей сам открылся, цель — рубеж, «Поехали!»', texts.join(' | '));
  const dust = (await status(pg)).dust;
  await pg.mouse.click(270, 572);
  check(await until(pg, '(c) => c.status().sector === 3 && !c.status().hyperjumping'), 'прилёт в рубеж, сектор 3');
  const end = await core(pg, (c) => ({ owned: c.snapshot().sectors, dust: c.status().dust, bar: c.status().jumpProgress }));
  check(end.owned.length === 3 && end.dust >= dust && end.bar === 0, 'без покупки: сектора 1..3, пыль не списана, полоска 0', JSON.stringify(end));
  await pg.close();
}

// ---------- 5. всё куплено: круг ----------
console.log('# Все сектора куплены: «лопания» по кругу');
{
  const pg = await open('sector=5&bar=59&ads=ok');
  const st = await status(pg);
  check(st.jumpBarMode === 'pops' && !st.jumpBarFull && near(st.jumpBarFill, 59 / 60, 1e-6) && st.jumpTarget === 1, 'сектор 5: «лопания», 59/60, цель 1 (круг)', JSON.stringify({ mode: st.jumpBarMode, fill: st.jumpBarFill, target: st.jumpTarget }));
  await popOne(pg);
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
  await pg.waitForTimeout(500);
  const texts = await scene(pg, 'jump', (s) => s.texts.map((t) => t.object.text));
  check(texts.includes('Прыжок в сектор «Окраина»') && texts.includes('Поехали!'), 'оверлей: «Прыжок в сектор «Окраина»»', texts.join(' | '));
  const before = interstitials('jump');
  await pg.mouse.click(270, 572);
  check(await until(pg, '(c) => c.status().sector === 1 && !c.status().hyperjumping'), 'прилёт в сектор 1');
  check(interstitials('jump') === before + 1, '[ads] interstitial jump вызван один раз');
  const end = await status(pg);
  check(end.jumpProgress === 0 && end.jumpBarFill === 0, 'полоска пуста после прыжка');
  await pg.close();
}

check(errors.length === 0, 'ни одной ошибки в консоли', errors.join(' | '));
await browser.close();
await server.close();
process.exit(failed > 0 ? 1 : 0);
