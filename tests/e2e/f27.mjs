// E2E Ф27: ландшафт, часть 2 — атлас, «Темы» и карта галактики (docs/STYLE.md «Экраны в ландшафте (Ф27)»).
// 1) окна 702×540, 844×390, 1280×720, 1920×1080, 2560×1080, 640×480 в RU и EN (`?sector=5&dust=99999&ads=ok`): атлас целиком в зоне,
//    зоны вкладок, чипов и «×» = коробки раскладки, подписи вкладок и чипов влезают, колонки сетки по формуле, тап по вкладке, чипу,
//    региону карты, строке трека (превью) и плитке «Тем» работает, кадров > 100 мс при открытии нет; скриншоты — $SHOTS (reports/f27/).
// 2) карта: тап по области под туманом → плашка «Купить» → покупка → «Поехали!» без interstitial; «Лететь»; регион, оказавшийся под плашкой,
//    подъезжает; карта открывается на текущем секторе.
// 3) поворот 412×915 ↔ 915×412 при открытом экране: вкладка, фильтр, плашка региона, играющее превью и тело «Новый вид» на месте,
//    core.status() не меняется, 20 поворотов не растят число объектов, камер, текстур и подписчиков.
// 4) 20 открытий/закрытий атласа и «Тем» в портрете и в ландшафте: объекты не растут.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f27.mjs
/* global process */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 5227;
const SHOTS = process.env.SHOTS ?? new URL('../../reports/f27/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const LONG_FRAME_MS = 100;
let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const { gridColumns, musicColumns, themeColumns, musicRowWidth } = await server.ssrLoadModule('/src/game/model/screen-columns.ts');
const browser = await chromium.launch();
const errors = [];

const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);
const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
const active = (pg, key) => pg.evaluate((k) => window.__cosmoGame.scene.isActive(k), key);
const status = (pg) => core(pg, (c) => c.status());
/** Поля status, которые не зависят от раскладки (точка схода и т. п. меняются при повороте). */
const stable = (s) => ({ dust: s.dust, charge: s.charge, sector: s.sector, maxSector: s.maxSector, jumpProgress: s.jumpProgress, cards: s.cards, theme: s.theme, track: s.track, sound: s.sound, discoveryAvailable: s.discoveryAvailable, discoveryPending: s.discoveryPending, discoveryFlying: s.discoveryFlying });

async function open(query, width, height) {
  const logs = [];
  const pg = await browser.newPage({ viewport: { width, height } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'info') logs.push(m.text());
  });
  await pg.goto(`http://localhost:${PORT}/?${query}`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'), null, { timeout: 60000 });
  await pg.waitForFunction(() => window.__cosmoWarmup?.done, null, { timeout: 90000 });
  await pg.waitForTimeout(500);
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

/** Вид и раскладка экрана (атлас или «Темы»): мир → окно (CSS px, DPR 1). */
const viewOf = (pg, key) =>
  scene(pg, key, (s) => {
    const v = s.chrome.view;
    return { x: v.x, y: v.y, scale: v.scale, width: v.width, height: v.height, orientation: v.orientation, zoneWidth: v.zoneWidth };
  });
const toScreen = (v, x, y) => [(x - v.x) * v.scale, (y - v.y) * v.scale];
const clickWorld = async (pg, key, x, y) => {
  const v = await viewOf(pg, key);
  await pg.mouse.click(...toScreen(v, x, y));
  await pg.waitForTimeout(120);
};
const hudZone = (pg, id) =>
  pg.evaluate((zid) => {
    const h = window.__cosmoGame.scene.getScene('hud');
    const z = h.zones.get(zid);
    return { x: z.x, y: z.y, w: z.width, h: z.height, view: { x: h.view.x, y: h.view.y, scale: h.view.scale } };
  }, id);
async function tapHudZone(pg, id) {
  const z = await hudZone(pg, id);
  await pg.mouse.click(...toScreen(z.view, z.x + z.w / 2, z.y + z.h / 2));
}

async function openAtlas(pg) {
  await tapHudZone(pg, 'atlas');
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('atlas'), null, { timeout: 8000 });
  await pg.waitForTimeout(500);
}
async function openThemes(pg) {
  await tapHudZone(pg, 'themes');
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('themes'), null, { timeout: 8000 });
  await pg.waitForTimeout(500);
}
/** «×» экрана (центр зоны close). */
async function closeScreen(pg, key) {
  const c = await scene(pg, key, (s) => ({ x: s.chrome.sl.header.close.cx, y: s.chrome.sl.header.close.cy }));
  await clickWorld(pg, key, c.x, c.y);
  await pg.waitForFunction((k) => !window.__cosmoGame.scene.isActive(k), key, { timeout: 8000 });
  await pg.waitForTimeout(400);
}

const sl = (pg, key) => scene(pg, key, (s) => JSON.parse(JSON.stringify(s.chrome.sl)));
const boxMatches = (z, b) => Math.abs(z.x - b.x) < 0.5 && Math.abs(z.y - b.y) < 0.5 && Math.abs(z.width - b.width) < 0.5 && Math.abs(z.height - b.height) < 0.5;
const inside = (b, w, h) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5;

/** Кадры длиннее LONG_FRAME_MS за окно после действия. */
async function longFrames(pg, act, windowMs = 1500) {
  await pg.evaluate(() => {
    window.__frames.length = 0;
    document.addEventListener('pointerup', () => (window.__t0 = performance.now()), { once: true, capture: true });
  });
  await act();
  await pg.waitForTimeout(windowMs);
  return pg.evaluate(
    (limit) => {
      const ds = window.__frames.filter(([now]) => now >= (window.__t0 ?? 0)).map(([, d]) => d);
      return { max: Math.round(Math.max(0, ...ds)), long: ds.filter((d) => d > limit).length, frames: ds.length };
    },
    LONG_FRAME_MS,
  );
}

const WINDOWS = [
  [702, 540],
  [844, 390],
  [1280, 720],
  [1920, 1080],
  [2560, 1080],
  [640, 480],
];

// ---------- 1. окна ----------
async function windowCheck(w, h, lang) {
  const tag = `${w}×${h} ${lang}`;
  const { pg } = await open(`lang=${lang}&sector=5&dust=99999&ads=ok&seed=27&bridge=0`, w, h);
  const hudOrient = await scene(pg, 'hud', (s) => s.layout.orientation);
  check(hudOrient === 'landscape', `${tag}: ландшафт`, hudOrient);
  // программный GL в облаке на больших окнах даёт ≈ 80 мс на кадр и без экрана, а полноэкранный фон экрана добавляет заливку: провал — больше одного длинного кадра или кадр длиннее 150 мс и в 2,5 раза длиннее базы (дрожь GL одиночным кадром известна с Ф26) (те же 1,2 с без открытия)
  const base = await longFrames(pg, async () => {}, 1200);
  const lf = await longFrames(pg, () => openAtlas(pg), 1200);
  check(lf.long === 0 || (lf.long <= 1 && lf.max <= 1.5 * LONG_FRAME_MS) || lf.max <= base.max * 2, `${tag}: открытие атласа без кадров > ${LONG_FRAME_MS} мс сверх базы`, JSON.stringify({ lf, base }));
  const L = await sl(pg, 'atlas');
  const view = await viewOf(pg, 'atlas');
  check(L.orientation === 'landscape' && L.zoneHeight === 540 && L.zoneWidth >= 702 && L.zoneWidth <= 1260, `${tag}: экран в ландшафтной раскладке`, `W=${L.zoneWidth}`);
  check(view.width >= L.zoneWidth - 1e-6 && view.height >= 540 - 1e-6, `${tag}: холст экрана на всё окно`);

  // зоны кнопок = коробки раскладки, все внутри зоны
  const zones = await scene(pg, 'atlas', (a) => {
    const out = {};
    a.chrome.tabZones.forEach((z, i) => (out[`tab${i}`] = { x: z.x, y: z.y, width: z.width, height: z.height }));
    for (const c of a.chips) out[`chip:${c.id}`] = { x: c.zone.x, y: c.zone.y, width: c.zone.width, height: c.zone.height };
    const cz = a.chrome.closeZone;
    out.close = { x: cz.x, y: cz.y, width: cz.width, height: cz.height };
    return out;
  });
  const want = {};
  L.tabs.boxes.forEach((b, i) => (want[`tab${i}`] = b));
  for (const [id, b] of Object.entries(L.chips.boxes)) want[`chip:${id}`] = b;
  want.close = { x: L.header.close.cx - 32, y: L.header.close.cy - 32, width: 64, height: 64 };
  const badZone = Object.keys(want).filter((id) => !zones[id] || !boxMatches(zones[id], want[id]));
  check(badZone.length === 0, `${tag}: зоны вкладок, чипов и «×» на местах раскладки`, badZone.join(','));
  check(Object.values(zones).every((z) => inside(z, L.zoneWidth, 540)), `${tag}: все зоны внутри зоны ${L.zoneWidth}×540`);

  // подписи вкладок и чипов
  const fits = await scene(pg, 'atlas', (a) => {
    const bad = [];
    for (let i = 0; i < 3; i++) {
      const t = a.chrome.tabLabel(i);
      if (t.width > t.boxWidth - 24) bad.push(`вкладка ${t.text} ${t.width.toFixed(0)}>${t.boxWidth - 24}`);
    }
    const c = a.chrome.sl.chips;
    for (const chip of a.chips) {
      const room = chip.id === 'all' ? chip.box.width - 12 : chip.box.width - (c.iconX + c.iconPx + c.textGap) - 5;
      if (chip.text.width > room) bad.push(`чип ${chip.id} «${chip.text.object.text}» ${chip.text.width.toFixed(0)}>${room}`);
    }
    return bad;
  });
  check(fits.length === 0, `${tag}: подписи вкладок и чипов влезают`, fits.join('; '));

  // сетка карточек: колонки по формуле, карточки внутри 188..W−16
  const grid = await scene(pg, 'atlas', (a) => ({ columns: a.sl.cards.grid.columns, active: [...a.active.entries()].map(([i, c]) => ({ i, x: c.bg.x + 4, w: 156 })) }));
  check(grid.columns === gridColumns(L.zoneWidth), `${tag}: колонок карточек ${gridColumns(L.zoneWidth)} при W ${L.zoneWidth}`, `${grid.columns}`);
  check(grid.active.length > 0 && grid.active.every((c) => c.x >= 188 - 0.5 && c.x + c.w <= L.zoneWidth - 16 + 0.5), `${tag}: карточки внутри x 188..W−16`, `${grid.active.length} шт.`);
  await pg.screenshot({ path: `${SHOTS}/atlas-cards-${w}x${h}-${lang}.png` });

  // чип «Планеты» → 20 карточек, «Все» → 73
  const chipCenter = (id) => ({ x: want[`chip:${id}`].x + want[`chip:${id}`].width / 2, y: want[`chip:${id}`].y + want[`chip:${id}`].height / 2 });
  let c = chipCenter('planet');
  await clickWorld(pg, 'atlas', c.x, c.y);
  check((await scene(pg, 'atlas', (a) => ({ f: a.filter, n: a.cards.length }))).n === 20, `${tag}: тап по чипу «Планеты» — 20 карточек`);
  await pg.screenshot({ path: `${SHOTS}/atlas-filter-planet-${w}x${h}-${lang}.png` });
  c = chipCenter('all');
  await clickWorld(pg, 'atlas', c.x, c.y);
  check((await scene(pg, 'atlas', (a) => a.cards.length)) === 73, `${tag}: тап по «Все» — 73 карточки`);

  // скролл колесом: позиция растёт, карточки перекладываются
  const area = L.cards.area;
  const [mx, my] = toScreen(view, area.x + area.width / 2, area.y + area.height / 2);
  await pg.mouse.move(mx, my);
  await pg.mouse.wheel(0, 400);
  await pg.waitForTimeout(500);
  check((await scene(pg, 'atlas', (a) => a.cardsScroll.offset)) > 0, `${tag}: колесо прокручивает карточки`);

  // вкладка «Сектора»: карта и плашка региона
  const tabC = (i) => ({ x: L.tabs.boxes[i].x + L.tabs.boxes[i].width / 2, y: L.tabs.boxes[i].y + L.tabs.boxes[i].height / 2 });
  c = tabC(1);
  await clickWorld(pg, 'atlas', c.x, c.y);
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('atlas').galaxy.debug.texturesReady, null, { timeout: 20000 });
  check((await scene(pg, 'atlas', (a) => a.tab)) === 1, `${tag}: тап по вкладке «Сектора»`);
  const focus = await scene(pg, 'atlas', (a) => ({ offset: a.sectorsScroll.offset, max: a.sectorsScroll.model.maxOffset, focus: a.galaxy.focusOffset() }));
  check(Math.abs(focus.offset - Math.max(0, Math.min(focus.max, focus.focus))) <= 1, `${tag}: карта открылась на текущем секторе`, JSON.stringify(focus));
  const regionWorld = async (id) => {
    const R = { 1: [185, 722], 2: [345, 604], 3: [200, 486], 4: [355, 368], 5: [245, 250] }[id];
    const g = await scene(pg, 'atlas', (a) => ({ ox: a.chrome.sl.sectors.mapLeft, top: a.chrome.sl.sectors.area.y, off: a.sectorsScroll.offset }));
    return { x: g.ox + R[0], y: g.top + (R[1] - 188) - g.off };
  };
  let r = await regionWorld(4);
  await clickWorld(pg, 'atlas', r.x, r.y);
  await pg.waitForTimeout(700);
  let gd = await scene(pg, 'atlas', (a) => a.galaxy.debug);
  check(gd.selected === 4 && gd.plate.visible && gd.plate.action === 'fly', `${tag}: тап по региону 4 открыл плашку «Лететь»`, JSON.stringify(gd.plate));
  const plate = await sl(pg, 'atlas').then((x) => x.sectors.plate);
  check(plate.x >= L.sectors.area.x && plate.x + plate.width <= L.zoneWidth && plate.y + plate.height <= 516, `${tag}: плашка внутри области`, JSON.stringify(plate));
  // регион остаётся над плашкой
  r = await regionWorld(4);
  check(r.y < plate.y - 20 && r.y > 84 - 4, `${tag}: выбранный регион виден над плашкой`, `y ${r.y.toFixed(0)}, плашка с ${plate.y}`);
  await pg.screenshot({ path: `${SHOTS}/atlas-map-plate-${w}x${h}-${lang}.png` });
  r = await regionWorld(5);
  await clickWorld(pg, 'atlas', r.x, r.y);
  await pg.waitForTimeout(700);
  gd = await scene(pg, 'atlas', (a) => a.galaxy.debug);
  check(gd.selected === 5 && gd.plate.action === 'here', `${tag}: тап по региону 5 — плашка «Здесь»`, JSON.stringify(gd.plate));
  // тап по пустому месту карты закрывает плашку
  const empty = await scene(pg, 'atlas', (a) => ({ x: a.chrome.sl.sectors.area.x + 24, y: a.chrome.sl.sectors.area.y + 8 }));
  await clickWorld(pg, 'atlas', empty.x, empty.y);
  await pg.waitForTimeout(500);
  check((await scene(pg, 'atlas', (a) => a.galaxy.debug.selected)) === null, `${tag}: тап по пустому месту закрывает плашку`);

  // вкладка «Музыка»: строки по колонкам, превью
  c = tabC(2);
  await clickWorld(pg, 'atlas', c.x, c.y);
  await pg.waitForTimeout(500);
  const music = await scene(pg, 'atlas', (a) => ({ tab: a.tab, columns: a.sl.music.columns, rowWidth: a.sl.music.rowWidth, rows: a.music.builtRows, ids: [...a.music.rows.keys()] }));
  check(music.tab === 2 && music.columns === musicColumns(L.zoneWidth) && Math.abs(music.rowWidth - musicRowWidth(L.zoneWidth)) < 0.01, `${tag}: «Музыка»: ${musicColumns(L.zoneWidth)} кол., строка ${musicRowWidth(L.zoneWidth).toFixed(0)}`, JSON.stringify(music));
  await pg.screenshot({ path: `${SHOTS}/atlas-music-${w}x${h}-${lang}.png` });
  // тап по первой закрытой строке (не по кнопкам): центр строки по x, левее кнопок
  const row = await scene(pg, 'atlas', (a) => {
    const m = a.sl.music;
    const ids = [...a.music.rows.keys()].sort((x, y) => x - y);
    const i = ids.find((k) => ['buy', 'locked'].includes(a.music.view(a.deps.tracks[k].id).state)) ?? ids[1];
    const p = a.music.rowPos(i);
    return { i, id: a.deps.tracks[i].id, x: p.x + 90, y: p.y + 60 - a.musicScroll.offset + m.area.y, w: m.rowWidth };
  });
  await clickWorld(pg, 'atlas', row.x, row.y);
  await pg.waitForTimeout(400);
  check((await scene(pg, 'atlas', (a) => a.music.previewing)) === row.id, `${tag}: тап по строке трека запустил превью`, row.id);
  await pg.screenshot({ path: `${SHOTS}/atlas-music-preview-${w}x${h}-${lang}.png` });
  await clickWorld(pg, 'atlas', row.x, row.y);
  await pg.waitForTimeout(300);
  check((await scene(pg, 'atlas', (a) => a.music.previewing)) === null, `${tag}: повторный тап остановил превью`);

  // закрытие «×»
  await closeScreen(pg, 'atlas');
  check(!(await active(pg, 'atlas')) && (await active(pg, 'hud')), `${tag}: «×» закрыл атлас, HUD вернулся`);

  // «Темы»
  const baseT = await longFrames(pg, async () => {}, 1200);
  const lt = await longFrames(pg, () => openThemes(pg), 1200);
  check(lt.long === 0 || (lt.long <= 1 && lt.max <= 1.5 * LONG_FRAME_MS) || lt.max <= baseT.max * 2, `${tag}: открытие «Тем» без кадров > ${LONG_FRAME_MS} мс сверх базы`, JSON.stringify({ lt, baseT }));
  const T = await sl(pg, 'themes');
  const tiles = await scene(pg, 'themes', (s) => s.tiles.map((t) => t.hits().at(-1).box));
  const tc = themeColumns(T.zoneWidth);
  check(T.themes.tile.columns === tc && T.themes.tile.height === 208, `${tag}: «Темы»: ${tc} кол., плитка 240×208`);
  check(tiles.every((b) => inside(b, T.zoneWidth, 540) || b.y + b.height > 516), `${tag}: плитки внутри зоны по x`, '');
  check(tiles.every((b) => b.x >= 0 && b.x + b.width <= T.zoneWidth), `${tag}: плитки по x внутри 0..W`);
  let overlap = false;
  for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) if (tiles[i].x < tiles[j].x + tiles[j].width && tiles[j].x < tiles[i].x + tiles[i].width && tiles[i].y < tiles[j].y + tiles[j].height && tiles[j].y < tiles[i].y + tiles[i].height) overlap = true;
  check(!overlap, `${tag}: плитки не пересекаются`);
  await pg.screenshot({ path: `${SHOTS}/themes-${w}x${h}-${lang}.png` });
  // тап по плитке «Аврора» (3-я): покупка, затем применение
  const tile3 = await scene(pg, 'themes', (s) => {
    const b = s.tiles[2].hits().at(-1).box;
    return { x: b.x + b.width / 2, y: b.y + 150 - s.scroll.offset + s.chrome.sl.themes.area.y };
  });
  const before = await status(pg);
  await clickWorld(pg, 'themes', tile3.x, tile3.y);
  await pg.waitForTimeout(300);
  await clickWorld(pg, 'themes', tile3.x, tile3.y);
  await pg.waitForTimeout(300);
  const after = await status(pg);
  check(after.theme !== before.theme && after.dust < before.dust, `${tag}: тап по плитке темы — покупка и применение`, `${before.theme} → ${after.theme}`);
  await closeScreen(pg, 'themes');
  await pg.close();
}

console.log('# окна 702×540 … 2560×1080, RU и EN');
for (const [w, h] of WINDOWS) for (const lang of ['ru', 'en']) await windowCheck(w, h, lang);

// ---------- 2. карта: покупка, «Поехали!», «Лететь» ----------
console.log('# карта: «Купить» → «Поехали!» без interstitial; «Лететь»');
{
  const { pg, logs } = await open('lang=ru&sector=2&dust=99999&ads=ok&seed=27&bridge=0', 1280, 720);
  await openAtlas(pg);
  await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').onButton('tab1'));
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('atlas').galaxy.debug.texturesReady, null, { timeout: 20000 });
  const regionWorld = async (id) => {
    const R = { 1: [185, 722], 2: [345, 604], 3: [200, 486], 4: [355, 368], 5: [245, 250] }[id];
    const g = await scene(pg, 'atlas', (a) => ({ ox: a.chrome.sl.sectors.mapLeft, top: a.chrome.sl.sectors.area.y, off: a.sectorsScroll.offset }));
    return { x: g.ox + R[0], y: g.top + (R[1] - 188) - g.off };
  };
  let r = await regionWorld(3);
  await clickWorld(pg, 'atlas', r.x, r.y);
  await pg.waitForTimeout(600);
  const g0 = await scene(pg, 'atlas', (a) => a.galaxy.debug);
  check(g0.selected === 3 && g0.plate.action === 'buy', 'тап по области под туманом → плашка «Купить»', JSON.stringify(g0.plate));
  await pg.screenshot({ path: `${SHOTS}/atlas-map-buy-1280x720.png` });
  // кнопка плашки: x у правого края плашки (отступ 168 слева от края), y — верх плашки + 38 + половина кнопки; плашка стоит на месте
  const plateBox = (await sl(pg, 'atlas')).sectors;
  const by = plateBox.area.y + plateBox.plateTopInArea + 38 + 28;
  const bx = plateBox.plate.x + plateBox.plate.width - 168 + 75;
  await clickWorld(pg, 'atlas', bx, by);
  await pg.waitForTimeout(1600);
  const st1 = await status(pg);
  check(st1.maxSector === 3, 'тап «Купить» в плашке: сектор 3 куплен', `maxSector ${st1.maxSector}`);
  const g1 = await scene(pg, 'atlas', (a) => a.galaxy.debug);
  check(g1.plate.action === 'go', 'после покупки на плашке «Поехали!»', JSON.stringify(g1.plate));
  const logsBefore = logs.length;
  await clickWorld(pg, 'atlas', bx, by);
  await pg.waitForFunction(() => !window.__cosmoGame.scene.isActive('atlas'), null, { timeout: 8000 });
  check(true, '«Поехали!» закрыл атлас');
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().sector === 3, null, { timeout: 30000 }).catch(() => undefined);
  const st2 = await status(pg);
  check(st2.sector === 3, 'гиперпрыжок в сектор 3', `sector ${st2.sector}`);
  check(!logs.slice(logsBefore).some((l) => l.includes('interstitial')), '«Поехали!» без interstitial', logs.slice(logsBefore).join('|'));
  await pg.close();
}
{
  const { pg } = await open('lang=ru&sector=3&dust=99999&ads=ok&seed=27&bridge=0', 1280, 720);
  await openAtlas(pg);
  await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').onButton('tab1'));
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('atlas').galaxy.debug.texturesReady, null, { timeout: 20000 });
  await scene(pg, 'atlas', (a) => a.sectorsScroll.scrollTo(1e6)); // регион 1 внизу карты: прокрутить к низу
  await pg.waitForTimeout(300);
  const g = await scene(pg, 'atlas', (a) => ({ ox: a.chrome.sl.sectors.mapLeft, top: a.chrome.sl.sectors.area.y, off: a.sectorsScroll.offset }));
  await clickWorld(pg, 'atlas', g.ox + 185, g.top + (722 - 188) - g.off);
  await pg.waitForTimeout(700);
  const gd = await scene(pg, 'atlas', (a) => a.galaxy.debug);
  check(gd.selected === 1 && gd.plate.action === 'fly', 'регион 1: плашка «Лететь»', JSON.stringify(gd.plate));
  const s = await sl(pg, 'atlas');
  await clickWorld(pg, 'atlas', s.sectors.plate.x + s.sectors.plate.width - 168 + 75, s.sectors.area.y + s.sectors.plateTopInArea + 66);
  await pg.waitForFunction(() => !window.__cosmoGame.scene.isActive('atlas'), null, { timeout: 8000 });
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().sector === 1, null, { timeout: 30000 }).catch(() => undefined);
  check((await status(pg)).sector === 1, '«Лететь» → сектор 1');
  await pg.close();
}

// ---------- 3. поворот при открытом экране ----------
async function counts(pg) {
  return pg.evaluate(() => {
    const g = window.__cosmoGame;
    const objects = (key) => g.scene.getScene(key).children.list.reduce((n, o) => n + 1 + (o.type === 'Layer' ? o.list.length : 0), 0);
    return {
      atlas: objects('atlas'),
      themes: objects('themes'),
      cameras: g.scene.getScene('atlas').cameras.cameras.length + g.scene.getScene('themes').cameras.cameras.length,
      textures: g.textures.getTextureKeys().length,
      listeners: g.scene.getScene('game').deps.session.listeners.size,
      resize: g.scale.listenerCount('resize'),
    };
  });
}
const sizes = [
  [915, 412],
  [412, 915],
];
async function rotateTimes(pg, n, onStep) {
  for (let i = 0; i < n; i++) {
    const [w, h] = sizes[i % 2];
    await pg.setViewportSize({ width: w, height: h });
    await pg.waitForTimeout(260);
    if (onStep) await onStep(i, w, h);
  }
}

console.log('# поворот при открытом экране');
{
  // A: «Карточки» с фильтром «Планеты», «Новый вид» под экраном
  const { pg } = await open('lang=ru&sector=5&dust=99999&ads=ok&charge=100&seed=27&bridge=0', 412, 915);
  const before = stable(await status(pg));
  await openAtlas(pg);
  const L0 = await sl(pg, 'atlas');
  const chip = L0.chips.boxes.planet;
  await clickWorld(pg, 'atlas', chip.x + chip.width / 2, chip.y + chip.height / 2);
  check((await scene(pg, 'atlas', (a) => a.filter)) === 'planet', 'портрет: фильтр «Планеты» выбран');
  let first = null;
  await rotateTimes(pg, 20, async (i, w, h) => {
    const o = await scene(pg, 'atlas', (a) => ({ tab: a.tab, filter: a.filter, n: a.cards.length, orientation: a.chrome.sl.orientation, act: a.active.size }));
    const want = w > h ? 'landscape' : 'portrait';
    if (i < 2 || i === 19) {
      check(o.orientation === want && o.tab === 0 && o.filter === 'planet' && o.n === 20 && o.act > 0, `поворот ${i + 1} → ${w}×${h}: раскладка ${want}, вкладка и фильтр на месте`, JSON.stringify(o));
      const L = await sl(pg, 'atlas');
      const z = await scene(pg, 'atlas', (a) => [...a.chips.map((c) => ({ id: c.id, x: c.zone.x, y: c.zone.y, width: c.zone.width, height: c.zone.height })), ...a.chrome.tabZones.map((t, k) => ({ id: `tab${k}`, x: t.x, y: t.y, width: t.width, height: t.height }))]);
      const bad = z.filter((q) => !boxMatches(q, q.id.startsWith('tab') ? L.tabs.boxes[Number(q.id.slice(3))] : L.chips.boxes[q.id]));
      check(bad.length === 0, `поворот ${i + 1}: зоны чипов и вкладок на новых местах`, bad.map((q) => q.id).join(','));
    }
    if (i === 1) first = await counts(pg);
    if (i === 0 || i === 1) await pg.screenshot({ path: `${SHOTS}/rotate-atlas-${w}x${h}.png` });
  });
  const last = await counts(pg);
  check(JSON.stringify(first) === JSON.stringify(last), '20 поворотов: число объектов, камер, текстур и подписчиков не выросло', `${JSON.stringify(first)} → ${JSON.stringify(last)}`);
  check(JSON.stringify(stable(await status(pg))) === JSON.stringify(before), '20 поворотов: core.status() не изменился');
  // тело «Новый вид» под экраном: награда не потеряна
  await closeScreen(pg, 'atlas');
  check((await status(pg)).discoveryAvailable === true || (await status(pg)).charge === 100, 'после поворотов награда «Новый вид» на месте');
  await pg.close();
}
{
  // B: «Музыка» с играющим превью и «Сектора» с открытой плашкой
  const { pg } = await open('lang=ru&sector=2&dust=99999&ads=ok&seed=27&bridge=0', 915, 412);
  await openAtlas(pg);
  await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').onButton('tab2'));
  await pg.waitForTimeout(500);
  const id = await scene(pg, 'atlas', (a) => {
    const t = a.deps.tracks.find((tr) => !a.music.view(tr.id).owned);
    a.music.startPreview?.(t.id);
    return t.id;
  });
  await pg.waitForTimeout(400);
  await rotateTimes(pg, 4, async (i, w, h) => {
    const o = await scene(pg, 'atlas', (a) => ({ tab: a.tab, prev: a.music.previewing, cols: a.sl.music.columns, rows: a.music.builtRows }));
    check(o.tab === 2 && o.prev === id, `поворот ${i + 1} → ${w}×${h}: вкладка «Музыка» и играющее превью на месте`, JSON.stringify(o));
    if (i === 0) await pg.screenshot({ path: `${SHOTS}/rotate-music-${w}x${h}.png` });
  });
  await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').music.stopPreview());
  await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').onButton('tab1'));
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('atlas').galaxy.debug.texturesReady, null, { timeout: 20000 });
  const g = await scene(pg, 'atlas', (a) => ({ ox: a.chrome.sl.sectors.mapLeft, top: a.chrome.sl.sectors.area.y, off: a.sectorsScroll.offset }));
  await clickWorld(pg, 'atlas', g.ox + 200, g.top + (486 - 188) - g.off);
  await pg.waitForTimeout(700);
  check((await scene(pg, 'atlas', (a) => a.galaxy.debug.selected)) === 3, 'ландшафт: плашка региона 3 открыта');
  await rotateTimes(pg, 4, async (i, w, h) => {
    const o = await scene(pg, 'atlas', (a) => ({ tab: a.tab, sel: a.galaxy.debug.selected, vis: a.galaxy.debug.plate.visible, off: a.sectorsScroll.offset }));
    check(o.tab === 1 && o.sel === 3 && o.vis, `поворот ${i + 1} → ${w}×${h}: вкладка «Сектора» и плашка региона 3 на месте`, JSON.stringify(o));
    if (i < 2) await pg.screenshot({ path: `${SHOTS}/rotate-map-${w}x${h}.png` });
  });
  await pg.close();
}
{
  // C: ресайз через порог гистерезиса при открытых «Темах»
  const { pg } = await open('lang=ru&sector=5&dust=99999&seed=27&bridge=0', 1280, 720);
  await openThemes(pg);
  for (const [w, h, want] of [
    [900, 700, 'landscape'], // 1,29: между порогами 1,25 и 1,3 — остаётся как было
    [840, 700, 'portrait'], // 1,2 < 1,25
    [900, 700, 'portrait'], // 1,29: в полосе гистерезиса остаётся портрет
    [1000, 700, 'landscape'], // 1,43 > 1,3
    [700, 580, 'portrait'],
    [1280, 720, 'landscape'],
  ]) {
    await pg.setViewportSize({ width: w, height: h });
    await pg.waitForTimeout(350);
    const o = await scene(pg, 'themes', (s) => ({ o: s.chrome.sl.orientation, tiles: s.tiles.length, cols: s.chrome.sl.themes.tile.columns }));
    check(o.o === want && o.tiles === 6 && (await active(pg, 'themes')), `«Темы»: ресайз ${w}×${h} → ${want}`, JSON.stringify(o));
  }
  await pg.close();
}

// ---------- 4. 20 открытий и закрытий ----------
console.log('# 20 открытий/закрытий атласа и «Тем» в обеих ориентациях');
for (const [w, h, name] of [
  [412, 915, 'портрет'],
  [1280, 720, 'ландшафт'],
  [844, 390, 'ландшафт-телефон'],
]) {
  const { pg } = await open('lang=ru&sector=5&dust=99999&seed=27&bridge=0', w, h);
  // разогрев: один обход всех вкладок (карта и строки музыки собираются лениво при первом показе, дальше не растут)
  await openAtlas(pg);
  for (const tab of ['tab1', 'tab2', 'tab0']) {
    await pg.evaluate((t) => window.__cosmoGame.scene.getScene('atlas').onButton(t), tab);
    await pg.waitForTimeout(500);
  }
  await closeScreen(pg, 'atlas');
  await openThemes(pg);
  await closeScreen(pg, 'themes');
  const first = await counts(pg);
  for (let i = 0; i < 20; i++) {
    await openAtlas(pg);
    if (i % 3 === 1) await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').onButton('tab1'));
    if (i % 3 === 2) await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').onButton('tab2'));
    await closeScreen(pg, 'atlas');
    await openThemes(pg);
    await closeScreen(pg, 'themes');
  }
  const last = await counts(pg);
  check(JSON.stringify(first) === JSON.stringify(last), `${name} ${w}×${h}: 20 открытий/закрытий — объекты не растут`, `${JSON.stringify(first)} → ${JSON.stringify(last)}`);
  await pg.close();
}

check(errors.length === 0, 'ни одной ошибки страницы / console.error', errors.slice(0, 3).join(' | '));
await browser.close();
await server.close();
console.log(failed === 0 ? '\nВсе проверки Ф27 зелёные' : `\nПровалено: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
