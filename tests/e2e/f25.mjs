// E2E Ф25: плашка «Новые галактики скоро» вместо полоски, когда куплены все сектора релиза (spec «Прыжок», режим soon).
// 1) ?sector=5 (RU и ?lang=en): плашка на месте полоски, текст верный и влезает в 340, заливки и мигания нет, зона тапа включена;
//    тап → тост ui.toast.soon (scene('hud').toasts.log), оверлей не открылся; на 60-м лопании оверлея нет, firstJump не выдан;
//    атлас → «Сектора»: подпись под заголовком, на «Карточках» её нет.
// 2) ?sector=4&dust=99999: обычная полоска «пыль»; покупка пятого сектора → плашка без перезагрузки, твины и звёзды полоски погашены.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f25.mjs
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5225;
const locales = {
  ru: JSON.parse(readFileSync(new URL('../../locales/ru.json', import.meta.url), 'utf8')),
  en: JSON.parse(readFileSync(new URL('../../locales/en.json', import.meta.url), 'utf8')),
};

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
const status = (pg) => core(pg, (c) => c.status());

async function open(query) {
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await pg.goto(`http://localhost:${PORT}/?${query}`);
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

const plate = (pg) =>
  scene(pg, 'hud', (h) => ({
    soon: h.soon.image.visible,
    text: h.soonText.object.text,
    textVisible: h.soonText.object.visible,
    width: h.soonText.object.displayWidth,
    barVisible: h.barGroup.container.visible,
    zone: h.zones.get('jumpBar').input.enabled,
    fx: h.barFx.debug,
    toasts: [...h.toasts.log],
  }));

for (const lang of ['ru', 'en']) {
  console.log(`# ?sector=5, ${lang}: плашка вместо полоски`);
  const L = locales[lang];
  const pg = await open(`lang=${lang}&sector=5&dust=200&bar=59&seed=25`);
  const st = await status(pg);
  check(st.jumpBarMode === 'soon' && !st.jumpBarFull && st.jumpBarFill === 0, 'режим soon, не полная, заливки нет', JSON.stringify({ m: st.jumpBarMode, f: st.jumpBarFill }));
  const p = await plate(pg);
  check(p.soon && p.textVisible && !p.barVisible, 'плашка видна, полоска скрыта', JSON.stringify(p));
  check(p.text === L['ui.jump.soon'] && p.width <= 340, `текст «${L['ui.jump.soon']}» и влезает в 340`, `${p.text} / ${p.width}`);
  check(p.fx.shown === 0 && p.fx.overlayAlpha === 0 && !p.fx.full && p.fx.stars === 0, 'заливки, мигания и звёзд нет', JSON.stringify(p.fx));
  check(p.zone === true, 'зона тапа включена');

  await popOne(pg); // 60-е лопание: оверлея нет
  await pg.waitForTimeout(500);
  const afterPop = await status(pg);
  check(!(await pg.evaluate(() => window.__cosmoGame.scene.isActive('jump'))) && !afterPop.flags.firstJump, 'на 60-м лопании оверлея нет, firstJump не выдан');
  const p2 = await plate(pg);
  check(p2.fx.stars === 0 && p2.fx.shown === 0, 'от лопания звёзды и заливка не рождаются', JSON.stringify(p2.fx));

  await pg.mouse.click(270, 124);
  await pg.waitForTimeout(400);
  const p3 = await plate(pg);
  check(p3.toasts.includes(L['ui.toast.soon']), 'тап по плашке → тост ui.toast.soon', JSON.stringify(p3.toasts));
  check(!(await pg.evaluate(() => window.__cosmoGame.scene.isActive('jump'))), 'оверлей прыжка не открылся');

  await pg.mouse.click(100, 850); // «Атлас»
  await pg.waitForTimeout(700);
  const goalCards = await scene(pg, 'atlas', (a) => a.chrome.goal.object.text);
  await pg.mouse.click(270, 144); // «Сектора»
  await pg.waitForTimeout(500);
  const goalSectors = await scene(pg, 'atlas', (a) => a.chrome.goal.object.text);
  await pg.mouse.click(102, 144); // «Карточки»
  await pg.waitForTimeout(400);
  const goalBack = await scene(pg, 'atlas', (a) => a.chrome.goal.object.text);
  check(goalSectors === L['ui.jump.soon'], 'вкладка «Сектора»: подпись под заголовком', goalSectors);
  check(goalCards !== L['ui.jump.soon'] && goalBack !== L['ui.jump.soon'], 'на «Карточках» подписи «скоро» нет', `${goalCards} | ${goalBack}`);
  await pg.close();
}

console.log('# ?sector=4: полоска «пыль» → покупка пятого сектора → плашка без перезагрузки');
{
  const pg = await open('lang=ru&sector=4&dust=99999&seed=25');
  const st = await status(pg);
  check(st.jumpBarMode === 'dust' && st.jumpBarFull, 'сектор 4: полоска «пыль», полная', JSON.stringify({ m: st.jumpBarMode, full: st.jumpBarFull }));
  const before = await plate(pg);
  check(!before.soon && before.barVisible, 'плашки нет, полоска на месте');
  await pg.evaluate(() => {
    const s = window.__cosmoGame.scene.getScene('game').deps.session;
    s.run((c) => c.buySector(5));
  });
  await pg.waitForTimeout(500);
  const after = await plate(pg);
  const st2 = await status(pg);
  check(st2.jumpBarMode === 'soon', 'после покупки пятого сектора режим soon', st2.jumpBarMode);
  check(after.soon && !after.barVisible && after.zone, 'плашка появилась без перезагрузки, полоска скрыта', JSON.stringify(after));
  check(after.fx.shown === 0 && after.fx.overlayAlpha === 0 && !after.fx.full && after.fx.stars === 0, 'твины, мигание и звёзды полоски погашены', JSON.stringify(after.fx));
  await pg.close();
}

check(errors.length === 0, 'ни одной ошибки в консоли', errors.join(' | '));
await browser.close();
await server.close();
process.exit(failed > 0 ? 1 : 0);
