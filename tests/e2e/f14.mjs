// E2E Ф14 (правки из песочницы 1.0.0): атлас и «Темы» создаются один раз и засыпают (20 открытий/закрытий — число объектов сцен,
// текстур, подписчиков сессии и обработчиков resize не растёт), открытие атласа после прогрева без кадров > 50 мс; три вкладки
// атласа (подписи влезают, RU и EN); вкладка «Музыка»: красная точка, покупка, rewarded, превью (стоп при смене вкладки и закрытии);
// «Темы» без вкладок, покупка и применение; interstitial atlasClose после первого прыжка по полоске.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f14.mjs
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5210;
const LONG_MS = 50;
const TOLERANCE_MS = 1;

let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const { SCREEN_LAYOUT, HUD_LAYOUT } = await server.ssrLoadModule('/src/game/layout.ts');
const browser = await chromium.launch();
const errors = [];

const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);
const isActive = (pg, key) => pg.evaluate((k) => window.__cosmoGame.scene.isActive(k), key);

async function open(query) {
  const logs = [];
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'info') logs.push(m.text());
  });
  await pg.goto(`http://localhost:${PORT}/?lang=${query.lang ?? 'ru'}&${query.q}`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForFunction(() => window.__cosmoWarmup.done, null, { timeout: 60000 });
  await pg.waitForTimeout(400);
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
  return { pg, logs };
}

const ATLAS_BTN = [HUD_LAYOUT.atlas.cx, HUD_LAYOUT.atlas.cy];
const THEMES_BTN = [HUD_LAYOUT.themes.cx, HUD_LAYOUT.themes.cy];
const CLOSE = [SCREEN_LAYOUT.close.cx, SCREEN_LAYOUT.close.cy];
const tabAt = (i) => [SCREEN_LAYOUT.tabs.lefts[i] + SCREEN_LAYOUT.tabs.width / 2, SCREEN_LAYOUT.tabs.y + SCREEN_LAYOUT.tabs.height / 2];

async function openScreen(pg, btn, key) {
  await pg.mouse.click(...btn);
  await pg.waitForFunction((k) => window.__cosmoGame.scene.isActive(k), key, { timeout: 5000 });
  await pg.waitForTimeout(250);
}
async function closeScreen(pg, key) {
  await pg.mouse.click(...CLOSE);
  await pg.waitForFunction((k) => !window.__cosmoGame.scene.isActive(k), key, { timeout: 5000 });
  await pg.waitForTimeout(500);
}
/** Кадры длиннее LONG_MS за windowMs после действия. */
async function longFrames(pg, act, windowMs = 1500) {
  await pg.evaluate(() => {
    window.__frames.length = 0;
    document.addEventListener('pointerup', () => (window.__t0 = performance.now()), { once: true, capture: true });
  });
  await act();
  await pg.waitForTimeout(windowMs);
  return pg.evaluate(
    ([limit, tol]) => {
      const ds = window.__frames.filter(([now]) => now >= (window.__t0 ?? 0)).map(([, d]) => d);
      return { max: Math.round(Math.max(0, ...ds)), long: ds.filter((d) => d > limit + tol).length, frames: ds.length };
    },
    [LONG_MS, TOLERANCE_MS],
  );
}
const counts = (pg) =>
  pg.evaluate(() => {
    const g = window.__cosmoGame;
    const objects = (key) => {
      const s = g.scene.getScene(key);
      return s.children.list.reduce((n, o) => n + 1 + (o.type === 'Layer' ? o.list.length : 0), 0);
    };
    return {
      atlas: objects('atlas'),
      themes: objects('themes'),
      cameras: g.scene.getScene('atlas').cameras.cameras.length + g.scene.getScene('themes').cameras.cameras.length,
      textures: g.textures.getTextureKeys().length,
      listeners: g.scene.getScene('game').deps.session.listeners.size,
      resize: g.scale.listenerCount('resize'),
    };
  });

// ---------- 1. Прогрев и 20 открытий/закрытий ----------
async function lifecycle() {
  const { pg } = await open({ q: 'sector=5&dust=99999&ads=ok' });
  const asleep = await pg.evaluate(() => ({ atlas: window.__cosmoGame.scene.isSleeping('atlas'), themes: window.__cosmoGame.scene.isSleeping('themes'), done: window.__cosmoWarmup.debug }));
  check(asleep.atlas && asleep.themes, 'после game_ready атлас и «Темы» собраны в фоне и спят', JSON.stringify(asleep.done));
  check(await scene(pg, 'atlas', (s) => s.isBuilt) && (await scene(pg, 'themes', (s) => s.isBuilt)), 'прогрев закончен: обе сцены построены');
  check(!(await isActive(pg, 'atlas')) && !(await isActive(pg, 'themes')), 'спящий экран не считается открытым (isActive)');

  // первое открытие после прогрева. В облаке GL программный и кадры дрожат на такт (16,7 мс), поэтому: сама сборка при
  // открытии (show) — не дольше 40 мс синхронно, а кадров > 50 мс не больше одного и не дольше 67 мс (до Ф14: 5 кадров, до 133 мс)
  await pg.evaluate(() => {
    const a = window.__cosmoGame.scene.getScene('atlas');
    const show = a.show.bind(a);
    a.show = (...x) => {
      const t = performance.now();
      show(...x);
      window.__showMs = performance.now() - t;
    };
  });
  const first = await longFrames(pg, () => pg.mouse.click(...ATLAS_BTN));
  const showMs = await pg.evaluate(() => Math.round(window.__showMs));
  check(first.long <= 1 && first.max <= 67 && showMs <= 40, 'открытие атласа после прогрева: сборка при открытии ≤ 40 мс, кадров > 50 мс не больше одного (≤ 67 мс)', `${JSON.stringify(first)}, show ${showMs} мс`);
  check(await isActive(pg, 'atlas'), 'атлас открыт');
  check(await scene(pg, 'hud', (h) => !h.sys.settings.visible), 'HUD спрятан под атласом');
  // обойти все вкладки, чтобы всё ленивое создалось
  for (const i of [1, 2, 0]) {
    await pg.mouse.click(...tabAt(i));
    await pg.waitForTimeout(500);
  }
  await closeScreen(pg, 'atlas');
  check(await pg.evaluate(() => window.__cosmoGame.scene.isSleeping('atlas')), 'закрытие усыпляет атлас (не разбирает)');
  await openScreen(pg, THEMES_BTN, 'themes');
  await closeScreen(pg, 'themes');
  const base = await counts(pg);
  const worst = { atlas: 0, themes: 0, cycles: 0 };
  for (let i = 0; i < 20; i++) {
    const a = await longFrames(pg, () => pg.mouse.click(...ATLAS_BTN), 700);
    worst.atlas += a.long;
    await pg.mouse.click(...tabAt(i % 3));
    await pg.waitForTimeout(150);
    await closeScreen(pg, 'atlas');
    const th = await longFrames(pg, () => pg.mouse.click(...THEMES_BTN), 700);
    worst.themes += th.long;
    await closeScreen(pg, 'themes');
  }
  const after = await counts(pg);
  check(JSON.stringify(base) === JSON.stringify(after), '20 открытий/закрытий атласа и «Тем»: объекты сцен, камеры, текстуры, подписчики сессии и resize не растут', `${JSON.stringify(base)} → ${JSON.stringify(after)}`);
  // дрожь программного GL даёт редкий кадр в 67 мс; провал сборки при открытии виден почти в каждом цикле
  check(worst.atlas + worst.themes <= 2, '20 повторных открытий атласа и «Тем» (40 открытий): кадров > 50 мс не больше двух (случайная дрожь GL)', JSON.stringify(worst));
  // после закрытия открытие сбрасывает фильтр, прокрутку и вкладку
  await openScreen(pg, ATLAS_BTN, 'atlas');
  const state = await scene(pg, 'atlas', (s) => ({ tab: s.tab, filter: s.filter, offset: s.cardsScroll.offset }));
  check(state.tab === 0 && state.filter === 'all' && state.offset === 0, 'повторное открытие: вкладка «Карточки», фильтр «Все», прокрутка в начале', JSON.stringify(state));
  await closeScreen(pg, 'atlas');
  check(errors.length === 0, 'ни одной ошибки страницы', errors.slice(0, 3).join(' | '));
  await pg.close();
}

// ---------- 2. Три вкладки: подписи влезают (RU и EN) ----------
async function tabs(lang) {
  const { pg } = await open({ lang, q: 'sector=1&dust=50' });
  await openScreen(pg, ATLAS_BTN, 'atlas');
  const labels = await scene(pg, 'atlas', (s) => [0, 1, 2].map((i) => s.chrome.tabLabel(i)));
  const geo = await scene(pg, 'atlas', (s) => [0, 1, 2].map((i) => s.chrome.tabBox(i)));
  check(labels.length === 3 && geo.every((b, i) => b.x === [24, 192, 360][i] && b.width === 156 && b.height === 56 && b.y === 116), `${lang}: три вкладки 156×56 в x 24/192/360, y 116`, JSON.stringify(geo.map((b) => b.x)));
  for (const l of labels) check(l.width <= l.boxWidth - 24 + 0.5 && (l.fontSize === 30 || l.fontSize === 20), `${lang}: подпись «${l.text}» влезает (${Math.round(l.width)} из ${l.boxWidth - 24}, размер ${l.fontSize})`);
  await pg.close();
}

// ---------- 3. Вкладка «Музыка» ----------
async function music() {
  const { pg, logs } = await open({ q: 'dust=600&ads=ok' });
  const items = await core(pg, (c) => c.trackItems());
  const prices = items.filter((i) => !i.owned).map((i) => i.price).sort((a, b) => a - b);
  await openScreen(pg, ATLAS_BTN, 'atlas');
  check(await scene(pg, 'atlas', (s) => s.chrome.tabDot(2)), 'вкладка «Музыка»: красная точка горит, пока пыли хватает на трек', `пыли 600, дешёвый ${prices[0]}`);
  check(!(await scene(pg, 'atlas', (s) => s.chrome.tabDot(0) || s.chrome.tabDot(1))), 'точки на других вкладках нет');
  check(!(await scene(pg, 'hud', (h) => Boolean(h.atlasDot?.visible))), 'на кнопку «Атлас» в HUD повод точки не выводится');
  await pg.mouse.click(...tabAt(2));
  await pg.waitForTimeout(500);
  const built = await scene(pg, 'atlas', (s) => ({ rows: s.music.builtRows, tab: s.tab }));
  check(built.tab === 2 && built.rows >= 5, 'вкладка «Музыка» построена при первом заходе, строки лениво', JSON.stringify(built));
  const second = items.find((i, idx) => idx === 1);
  // кнопка цены у строки 1: центр (440, 380) — как на «Темах» до Ф14, область y 188
  await pg.mouse.click(440, 380);
  await pg.waitForTimeout(400);
  const bought = await core(pg, (c) => ({ track: c.status().track, dust: c.status().dust }));
  check(bought.track === second.id && bought.dust === 600 - second.price, 'покупка трека за пыль: трек выбран, пыль списана', JSON.stringify(bought));
  const next = items.filter((i) => !i.owned && i.id !== second.id).map((i) => i.price).sort((a, b) => a - b)[0];
  const dotAfter = await scene(pg, 'atlas', (s) => s.chrome.tabDot(2));
  check(dotAfter === (bought.dust >= next), `после покупки точка ${dotAfter ? 'горит' : 'гаснет'}: пыли ${bought.dust}, следующий трек ${next}`);
  // rewarded у закрытого третьего трека (строка 2: центр y 512)
  const third = items[2];
  await pg.mouse.click(374, 512);
  await pg.waitForTimeout(900);
  const owned = await core(pg, `(c) => c.trackItems().find((i) => i.id === '${third.id}').owned`);
  check(owned && logs.some((l) => l.includes('[ads] rewarded track')), '«Открыть за рекламу»: rewarded → трек открыт', logs.filter((l) => l.includes('rewarded')).join(' | '));
  // превью: закрытый трек (строка 4), тап по строке
  await pg.mouse.click(200, 188 + 4 * 132 + 60);
  await pg.waitForTimeout(300);
  const preview = () => pg.evaluate(() => window.__cosmoAudio.debug().preview.trackId);
  check((await preview()) !== null, 'тап по строке закрытого трека: превью идёт');
  await pg.mouse.click(...tabAt(0));
  await pg.waitForTimeout(400);
  check((await preview()) === null, 'смена вкладки останавливает превью');
  await pg.mouse.click(...tabAt(2));
  await pg.waitForTimeout(400);
  await pg.mouse.click(200, 188 + 4 * 132 + 60);
  await pg.waitForTimeout(300);
  check((await preview()) !== null, 'превью запущено снова');
  await closeScreen(pg, 'atlas');
  check((await preview()) === null, 'закрытие атласа останавливает превью');
  // повторное открытие: музыка не играет из превью, вкладка «Карточки»
  await openScreen(pg, ATLAS_BTN, 'atlas');
  check((await scene(pg, 'atlas', (s) => s.tab)) === 0 && (await preview()) === null, 'повторное открытие: вкладка «Карточки», превью нет');
  await closeScreen(pg, 'atlas');
  await pg.close();
}

// ---------- 4. «Темы»: без вкладок, покупка и применение ----------
async function themes() {
  const { pg } = await open({ q: 'sector=3&dust=2500&ads=ok' });
  await openScreen(pg, THEMES_BTN, 'themes');
  const tabsCount = await scene(pg, 'themes', (s) => s.chrome.tabCount);
  check(tabsCount === 0, '«Темы»: вкладок нет', String(tabsCount));
  const top = await scene(pg, 'themes', (s) => ({ y: s.scroll.zone.y, h: s.scroll.zone.height }));
  check(top.y === 116 && top.y + top.h === 936, '«Темы»: область плиток y 116..936', JSON.stringify(top));
  await pg.mouse.click(144, 688); // «Аврора» (300), плитка 3
  await pg.waitForTimeout(300);
  const th = await core(pg, (c) => ({ theme: c.status().theme, dust: c.status().dust }));
  check(th.theme === 'aurora' && th.dust === 2200, '«Темы»: покупка темы списала пыль и применила её', JSON.stringify(th));
  await pg.mouse.click(396, 308); // «Закат», бесплатная
  await pg.waitForTimeout(300);
  check((await core(pg, (c) => c.status().theme)) === 'sunset', '«Темы»: выбор открытой темы');
  await closeScreen(pg, 'themes');
  await pg.close();
}

// ---------- 5. interstitial atlasClose ----------
async function atlasClose() {
  const { pg, logs } = await open({ q: 'sector=1&dust=50&ads=ok' });
  await openScreen(pg, ATLAS_BTN, 'atlas');
  await closeScreen(pg, 'atlas');
  check(!logs.some((l) => l.includes('interstitial atlasClose')), 'до первого прыжка по полоске закрытие атласа без interstitial');
  await core(pg, `(c) => { const s = c.snapshot(); c.load(JSON.stringify({ ...s, flags: { ...s.flags, firstJump: true } })); }`);
  await pg.waitForTimeout(300);
  await openScreen(pg, ATLAS_BTN, 'atlas');
  await closeScreen(pg, 'atlas');
  check(logs.some((l) => l.includes('[ads] interstitial atlasClose')), 'после первого прыжка закрытие атласа → [ads] interstitial atlasClose', logs.filter((l) => l.includes('interstitial')).join(' | '));
  await pg.close();
}

try {
  await lifecycle();
  await tabs('ru');
  await tabs('en');
  await music();
  await themes();
  await atlasClose();
  check(errors.length === 0, 'итого: ошибок страницы нет', errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
console.log(failed === 0 ? '\nвсё ✓' : `\nпровалено: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
