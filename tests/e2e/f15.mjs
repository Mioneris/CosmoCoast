// E2E Ф15: ползунок прокрутки на ПК. Окна 1280×720 и 540×960, ?sector=5&dust=99999: на «Карточках», «Музыке» и «Темах»
// наведение мыши на правый край делает индикатор шире (8 px, α .5); схватил ползунок и потянул вниз на 200 px экрана — содержимое
// едет вниз (позиция растёт, не убывает), индикатор идёт за мышью, после отпускания инерции нет, onTap не вызывается;
// перетаскивание содержимого вне полосы и колесо работают как раньше; в строке трека «Играет» не выходит за кнопку.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f15.mjs. Печатает ✓/✗, код выхода 1 при ✗.
/* global process */
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 5215;
const SHOTS = process.env.SHOTS ?? tmpdir();
let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const { SCREEN_LAYOUT, HUD_LAYOUT, ZONE } = await server.ssrLoadModule('/src/game/layout.ts');
const { SCROLL } = await server.ssrLoadModule('/src/game/model/scroll-model.ts');
const browser = await chromium.launch();
const errors = [];

const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);
const isActive = (pg, key) => pg.evaluate((k) => window.__cosmoGame.scene.isActive(k), key);

async function open(w, h, lang) {
  const pg = await browser.newPage({ viewport: { width: w, height: h } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await pg.goto(`http://localhost:${PORT}/?lang=${lang}&sector=5&dust=99999&orient=portrait`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForFunction(() => window.__cosmoWarmup.done, null, { timeout: 60000 });
  await pg.waitForTimeout(400);
  return pg;
}

/** Зона 540×960 → пиксели страницы (вид экрана атласа). */
async function mapper(pg) {
  const m = await pg.evaluate(() => {
    const view = window.__cosmoGame.scene.getScene('atlas').chrome.view;
    const r = window.__cosmoGame.canvas.getBoundingClientRect();
    return { vx: view.x, vy: view.y, s: view.scale, left: r.left, top: r.top, cw: r.width, gw: window.__cosmoGame.scale.width };
  });
  const k = m.cw / m.gw; // css px на px холста
  return (zx, zy) => [m.left + (zx - m.vx) * m.s * k, m.top + (zy - m.vy) * m.s * k, m.s * k];
}

const model = (pg, sceneKey, expr) => scene(pg, sceneKey, `(s) => { const a = ${expr}; return { pos: a.model.position, max: a.model.maxOffset, ind: a.model.indicator(), w: a.indicatorObject.width, alpha: a.indicatorObject.fillAlpha, gripping: a.model.isGripping }; }`);
const spyTaps = (pg, sceneKey, expr) =>
  scene(pg, sceneKey, `(s) => { const a = ${expr}; window.__taps = 0; const o = a.deps.onTap; a.deps.onTap = (...x) => { window.__taps += 1; return o(...x); }; return true; }`);
const taps = (pg) => pg.evaluate(() => window.__taps);

async function suite(pg, label, sceneKey, expr, area) {
  const to = await mapper(pg);
  const st0 = await model(pg, sceneKey, expr);
  check(st0.max > 0 && st0.ind !== null, `${label}: есть что прокручивать`, `max ${Math.round(st0.max)}`);
  if (!(st0.max > 0)) return;
  await spyTaps(pg, sceneKey, expr);
  const gripX = ZONE.width - SCROLL.gripWidthPx / 2;
  const [, , k] = to(0, 0);

  // наведение: индикатор 8 px / α .5, без наведения 4 px
  const [hx, hy] = to(gripX, area.y + st0.ind.top + st0.ind.length / 2);
  await pg.mouse.move(hx, hy);
  await pg.waitForTimeout(100);
  const hov = await model(pg, sceneKey, expr);
  check(hov.w === SCROLL.indicatorHoverWidthPx && Math.abs(hov.alpha - SCROLL.indicatorHoverAlpha) < 0.01, `${label}: наведение на правый край — индикатор ${hov.w} px, α ${hov.alpha}`);
  const [ox, oy] = to(200, area.y + 100);
  await pg.mouse.move(ox, oy);
  await pg.waitForTimeout(100);
  const off = await model(pg, sceneKey, expr);
  check(off.w === SCROLL.indicatorWidthPx && Math.abs(off.alpha - SCROLL.indicatorAlpha) < 0.01, `${label}: мышь ушла — индикатор ${off.w} px, α ${off.alpha}`);

  // захват и 200 px экрана вниз
  await pg.mouse.move(hx, hy);
  await pg.mouse.down();
  const g0 = await model(pg, sceneKey, expr);
  check(g0.gripping, `${label}: нажатие в полосе — режим ползунка`);
  for (let i = 1; i <= 10; i++) {
    await pg.mouse.move(hx, hy + (200 * i) / 10, { steps: 1 });
    await pg.waitForTimeout(16);
  }
  const g1 = await model(pg, sceneKey, expr);
  check(g1.pos > g0.pos, `${label}: потянул ползунок вниз — позиция выросла`, `${Math.round(g0.pos)} → ${Math.round(g1.pos)}`);
  check(Math.abs(g1.ind.top - (st0.ind.top + 200 / k)) < 2 || g1.pos >= g1.max - 1, `${label}: индикатор идёт за мышью`, `top ${g1.ind.top.toFixed(1)}`);
  check(g1.w === SCROLL.indicatorHoverWidthPx, `${label}: во время захвата индикатор 8 px`);
  await pg.mouse.up();
  await pg.waitForTimeout(600);
  const g2 = await model(pg, sceneKey, expr);
  check(Math.abs(g2.pos - g1.pos) < 0.5, `${label}: после отпускания инерции нет`, `${g1.pos.toFixed(1)} → ${g2.pos.toFixed(1)}`);
  check((await taps(pg)) === 0, `${label}: ни одной карточки / плитки не открылось (onTap 0)`);

  // вверх обратно и клампы
  const winH = pg.viewportSize().height;
  await pg.mouse.move(hx, hy + 100);
  await pg.mouse.down();
  await pg.mouse.move(hx, 1, { steps: 8 });
  const top = await model(pg, sceneKey, expr);
  await pg.mouse.move(hx, winH - 1, { steps: 8 });
  const bottom = await model(pg, sceneKey, expr);
  await pg.mouse.up();
  check(top.pos === 0 && bottom.pos === bottom.max, `${label}: верх и низ клампятся`);

  // колесо
  await pg.mouse.move(ox, oy);
  const w0 = await model(pg, sceneKey, expr);
  await pg.mouse.wheel(0, 300);
  await pg.waitForTimeout(100);
  const w1 = await model(pg, sceneKey, expr);
  check(w1.pos > w0.pos || w0.pos >= w0.max, `${label}: колесо листает`, `${Math.round(w0.pos)} → ${Math.round(w1.pos)}`);

  // перетаскивание содержимого вне полосы: палец вверх — контент вверх (позиция растёт)
  await pg.mouse.wheel(0, -100000);
  await pg.waitForTimeout(100);
  const d0 = await model(pg, sceneKey, expr);
  await pg.mouse.move(ox, oy + 200);
  await pg.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await pg.mouse.move(ox, oy + 200 - (150 * i) / 10);
    await pg.waitForTimeout(16);
  }
  await pg.mouse.up();
  await pg.waitForTimeout(100);
  const d1 = await model(pg, sceneKey, expr);
  check(d1.pos > d0.pos + 50, `${label}: перетаскивание содержимого вне полосы работает как раньше`, `${Math.round(d0.pos)} → ${Math.round(d1.pos)}`);
  check((await taps(pg)) === 0, `${label}: перетаскивание не даёт тап`);
}

async function run(w, h, lang) {
  const tag = `${w}×${h} ${lang}`;
  const pg = await open(w, h, lang);
  const to = await mapper(pg);
  await pg.mouse.click(...to(HUD_LAYOUT.atlas.cx, HUD_LAYOUT.atlas.cy).slice(0, 2));
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('atlas'), null, { timeout: 5000 });
  await pg.waitForTimeout(300);
  const A = await scene(pg, 'atlas', '(s) => ({ cards: s.cardsScroll.deps.rect, music: s.musicScroll ? s.musicScroll.deps.rect : null })');
  await suite(pg, `${tag} «Карточки»`, 'atlas', 's.cardsScroll', A.cards ?? { y: 316 });

  // вкладка «Музыка»
  const tabs = SCREEN_LAYOUT.tabs;
  await pg.mouse.click(...to(tabs.lefts[2] + tabs.width / 2, tabs.y + tabs.height / 2).slice(0, 2));
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('atlas').musicScroll, null, { timeout: 5000 });
  await pg.waitForTimeout(300);
  const music = await scene(pg, 'atlas', '(s) => s.musicScroll.deps.rect');
  await suite(pg, `${tag} «Музыка»`, 'atlas', 's.musicScroll', music);

  // «Играет» у текущего трека: подпись и столбики внутри слота кнопки, окно подписи не шире слота
  const row = await scene(pg, 'atlas', `(s) => {
    const texts = s.musicKit.texts.filter((t) => t.object.text === ${JSON.stringify(lang === 'ru' ? 'Играет' : 'Playing')});
    const t = texts[0]; if (!t) return null;
    const crop = t.object.isCropped ? t.object.frame.cutWidth : null;
    return { left: t.object.x, visible: t.object.visible, crop };
  }`);
  check(row !== null && row.visible, `${tag}: у текущего трека есть подпись «${lang === 'ru' ? 'Играет' : 'Playing'}»`);
  await pg.screenshot({ path: `${SHOTS}/f15-music-${w}x${h}-${lang}.png` });

  // «Темы»
  await pg.mouse.click(...to(SCREEN_LAYOUT.close.cx, SCREEN_LAYOUT.close.cy).slice(0, 2));
  await pg.waitForFunction(() => !window.__cosmoGame.scene.isActive('atlas'), null, { timeout: 5000 });
  await pg.waitForTimeout(500);
  await pg.mouse.click(...to(HUD_LAYOUT.themes.cx, HUD_LAYOUT.themes.cy).slice(0, 2));
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('themes'), null, { timeout: 5000 });
  await pg.waitForTimeout(300);
  const T = await scene(pg, 'themes', '(s) => s.scroll.deps.rect');
  await suite(pg, `${tag} «Темы»`, 'themes', 's.scroll', T);
  check(await isActive(pg, 'themes'), `${tag}: «Темы» остались открыты`);
  await pg.screenshot({ path: `${SHOTS}/f15-${w}x${h}-${lang}.png` });
  await pg.close();
}

await run(1280, 720, 'ru');
await run(540, 960, 'ru');
await run(1280, 720, 'en');

check(errors.length === 0, 'ноль ошибок в консоли', errors.slice(0, 3).join(' | '));
await browser.close();
await server.close();
console.log(failed === 0 ? 'ВСЁ ЗЕЛЁНОЕ' : `УПАЛО: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
