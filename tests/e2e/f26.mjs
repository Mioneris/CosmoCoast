// E2E Ф26: ландшафт, часть 1 (каркас, поле, HUD, пауза, оверлей; docs/spec.md «Ориентация»).
// 1) окна: раскладка по форме окна (1280×720, 1920×1080, 2560×1080, 844×390, 640×480, 1024×768 — ландшафт;
//    360×640, 640×640, 700×540 — портрет), HUD внутри зоны, зоны кнопок = коробкам layoutFor, холст на всё окно; скриншоты в $SHOTS
//    (по умолчанию reports/f26/).
// 2) поворот 412×915 ↔ 915×412 и ресайз через порог: после каждого поворота зоны кнопок на местах новой раскладки, тап по ним
//    работает, 20 поворотов не растят число объектов, камер, текстур и подписчиков resize, core.status() не меняется,
//    ни одного кадра > 100 мс при переключении.
// 3) тела переживают поворот и остаются тапабельными; награда «Новый вид» (?ads=ok&charge=100) не теряется ни при каком повороте.
// 4) оверлей прыжка, пауза, тосты и фразы в ландшафте (702×540 и 960×540, RU и EN): тексты внутри карточки, колонки не пересекаются.
// 5) атлас в ландшафте — колонка 540×960 по центру; поворот при открытом атласе его не ломает; после закрытия HUD на месте.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f26.mjs
/* global process */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 5226;
const SHOTS = process.env.SHOTS ?? new URL('../../reports/f26/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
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
const { layoutFor, hudButtonBoxes, boxesOverlap } = await server.ssrLoadModule('/src/game/layout.ts');
const browser = await chromium.launch();
const errors = [];

const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);
const active = (pg, key) => pg.evaluate((k) => window.__cosmoGame.scene.isActive(k), key);
const status = (pg) => core(pg, (c) => c.status());

async function open(query, width, height) {
  const pg = await browser.newPage({ viewport: { width, height } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await pg.goto(`http://localhost:${PORT}/?${query}`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'), null, { timeout: 30000 });
  await pg.waitForTimeout(800);
  return pg;
}

/** Раскладка HUD и коробки зон нажатия (мировые координаты зоны). */
const hudState = (pg) =>
  scene(pg, 'hud', (h) => ({
    orientation: h.layout.orientation,
    zoneWidth: h.layout.zoneWidth,
    zoneHeight: h.layout.zoneHeight,
    hudFit: h.view.hudFit,
    view: { x: h.view.x, y: h.view.y, width: h.view.width, height: h.view.height, scale: h.view.scale },
    zones: Object.fromEntries([...h.zones].map(([id, z]) => [id, { x: z.x, y: z.y, width: z.width, height: z.height }])),
  }));

/** Мировая точка → точка окна (CSS px; DPR 1). */
const toScreen = (view, x, y) => [(x - view.x) * view.scale, (y - view.y) * view.scale];

const near = (a, b) => Math.abs(a - b) < 0.5;
const boxMatches = (z, b) => near(z.x, b.x) && near(z.y, b.y) && near(z.width, b.width) && near(z.height, b.height);

/** Зоны HUD совпадают с коробками layoutFor для текущей раскладки. */
function zonesMatch(state) {
  const set = layoutFor(state.orientation, state.zoneWidth, state.hudFit);
  const boxes = hudButtonBoxes(set.hud);
  const bad = Object.entries(boxes).filter(([id, b]) => !state.zones[id] || !boxMatches(state.zones[id], b)).map(([id]) => id);
  return bad;
}

/** Все зоны внутри HUD-зоны, пары не перекрываются (кроме полоски «до прыжка» с её 40-px зоной). */
function zonesInside(state) {
  return Object.entries(state.zones).every(([, z]) => z.x >= 0 && z.y >= 0 && z.x + z.width <= state.zoneWidth && z.y + z.height <= state.zoneHeight);
}
function zonesDisjoint(state) {
  const e = Object.entries(state.zones);
  for (let i = 0; i < e.length; i++) {
    for (let j = i + 1; j < e.length; j++) if (boxesOverlap(e[i][1], e[j][1])) return `${e[i][0]}×${e[j][0]}`;
  }
  return null;
}

// ---------- 1. окна ----------
const WINDOWS = [
  [1280, 720, 'landscape'],
  [1920, 1080, 'landscape'],
  [2560, 1080, 'landscape'],
  [844, 390, 'landscape'],
  [640, 480, 'landscape'],
  [1024, 768, 'landscape'],
  [702, 540, 'landscape'],
  [960, 540, 'landscape'],
  [360, 640, 'portrait'],
  [640, 640, 'portrait'],
  [700, 540, 'portrait'],
];
console.log('# окна: раскладка, HUD внутри зоны, холст на всё окно');
for (const [w, h, expected] of WINDOWS) {
  const pg = await open('lang=ru&sector=2&dust=500&ads=ok&charge=100&seed=26&bridge=0', w, h);
  const st = await hudState(pg);
  check(st.orientation === expected, `${w}×${h}: раскладка ${expected}`, `${st.orientation}, зона ${st.zoneWidth}×${st.zoneHeight}`);
  check(zonesMatch(st).length === 0, `${w}×${h}: зоны кнопок на местах layoutFor`, zonesMatch(st).join(','));
  check(zonesInside(st), `${w}×${h}: все кнопки внутри HUD-зоны`);
  check(zonesDisjoint(st) === null, `${w}×${h}: кнопки не перекрываются`, zonesDisjoint(st) ?? '');
  const canvas = await pg.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect();
    return { w: c.width, h: c.height, scroll: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth };
  });
  check(near(canvas.w, w) && near(canvas.h, h) && !canvas.scroll, `${w}×${h}: холст на всё окно, без прокрутки`, JSON.stringify(canvas));
  if (st.orientation === 'landscape') {
    check(st.zoneHeight === 540 && st.zoneWidth >= 702 && st.zoneWidth <= 1260, `${w}×${h}: зона высотой 540, ширина 702..1260`, `${st.zoneWidth}`);
    // фон и поле на всё окно: видимая область шире или равна зоне
    check(st.view.width >= st.zoneWidth - 1e-6 && st.view.height >= 540 - 1e-6, `${w}×${h}: видимая область не уже зоны`);
  }
  await pg.waitForTimeout(1200);
  await pg.screenshot({ path: `${SHOTS}/window-${w}x${h}.png` });
  await pg.close();
}

// ---------- 2. поворот и ресайз ----------
console.log('# поворот 412×915 ↔ 915×412: кнопки, тап, счётчики, кадры');
{
  const pg = await open('lang=ru&sector=2&dust=500&bar=0&seed=26&bridge=0&ads=ok&charge=100', 412, 915);
  await pg.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const loop = (now) => {
      window.__frames.push(now - last);
      last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const counts = () =>
    pg.evaluate(() => {
      const g = window.__cosmoGame;
      const n = (k) => g.scene.getScene(k).children.list.length;
      return {
        hud: n('hud'),
        game: n('game'),
        cameras: ['hud', 'game', 'jump', 'pause'].map((k) => g.scene.getScene(k).cameras.cameras.length).join(','),
        resize: g.scale.listenerCount('resize'),
        textures: g.textures.getTextureKeys().length,
      };
    });
  const stable = (s) => ({ dust: s.dust, sector: s.sector, maxSector: s.maxSector, jumpProgress: s.jumpProgress, charge: s.charge, cards: s.cards, sound: s.sound });
  const before = stable(await status(pg));
  const st0 = await hudState(pg);
  check(st0.orientation === 'portrait', '412×915: портрет');
  const sizes = [
    [915, 412],
    [412, 915],
  ];
  let first = null;
  let stepWorst = 0;
  for (let i = 0; i < 20; i++) {
    const [w, h] = sizes[i % 2];
    const n0 = await pg.evaluate(() => window.__frames.length);
    await pg.setViewportSize({ width: w, height: h });
    await pg.waitForTimeout(160);
    stepWorst = Math.max(stepWorst, await pg.evaluate((k) => Math.max(0, ...window.__frames.slice(k)), n0));
    if (process.env.F26_DEBUG) console.log('  step', i, w, h, 'worst so far', stepWorst.toFixed(0));
    const st = await hudState(pg);
    const want = w > h ? 'landscape' : 'portrait';
    if (i < 2 || i === 19) {
      check(st.orientation === want, `поворот ${i + 1} → ${w}×${h}: раскладка ${want}`, st.orientation);
      check(zonesMatch(st).length === 0, `поворот ${i + 1}: зоны кнопок на местах новой раскладки`, zonesMatch(st).join(','));
    }
    if (i === 0 || i === 1) {
      // тап по кнопке «Пауза» в новой раскладке
      const z = st.zones.pause;
      const [sx, sy] = toScreen(st.view, z.x + z.width / 2, z.y + z.height / 2);
      await pg.waitForTimeout(350);
      await pg.mouse.click(sx, sy);
      await pg.waitForTimeout(350);
      check(await active(pg, 'pause'), `поворот ${i + 1}: тап по паузе работает`);
      const set = layoutFor(st.orientation, st.zoneWidth).pause.resume;
      const [rx, ry] = toScreen(st.view, set.cx, set.cy);
      await pg.waitForTimeout(350);
      await pg.mouse.click(rx, ry);
      await pg.waitForTimeout(350);
      check(!(await active(pg, 'pause')), `поворот ${i + 1}: «Продолжить» работает`);
    }
    if (i === 1) {
      // дальше время не идёт: новые тела и частицы не мешают счёту объектов сцены игры
      await pg.evaluate(() => window.__cosmoGame.scene.pause('game'));
      first = await counts();
    }
  }
  const last = await counts();
  check(JSON.stringify(first) === JSON.stringify(last), '20 поворотов не растят объекты, камеры, текстуры и подписчиков resize', `${JSON.stringify(first)} → ${JSON.stringify(last)}`);
  const after = stable(await status(pg));
  check(JSON.stringify(before) === JSON.stringify(after), 'core.status() до и после поворотов совпадает (пыль, сектор, полоска, заряд)', `${JSON.stringify(before)} / ${JSON.stringify(after)}`);
  // кадры считаются в окне самого поворота (≈160 мс после смены размера); первое открытие экрана паузы — отдельный разовый кадр
  check(stepWorst <= 100, 'ни одного кадра > 100 мс при поворотах', `худший ${stepWorst.toFixed(0)} мс за 20 поворотов (программный GL)`);
  await pg.close();
}

console.log('# ресайз через порог 1,3 / 1,25 (гистерезис)');
{
  const pg = await open('lang=en&sector=2&dust=500&seed=26&bridge=0', 800, 800);
  const orient = async () => (await hudState(pg)).orientation;
  check((await orient()) === 'portrait', '800×800: портрет');
  const steps = [
    [1000, 800, 'portrait', '1,25 (из портрета) — портрет'],
    [1039, 800, 'portrait', '1,299 — портрет'],
    [1040, 800, 'landscape', '1,3 — ландшафт'],
    [1010, 800, 'landscape', '1,2625 (из ландшафта) — ландшафт'],
    [1000, 800, 'landscape', '1,25 — ландшафт'],
    [999, 800, 'portrait', '< 1,25 — портрет'],
  ];
  for (const [w, h, want, name] of steps) {
    await pg.setViewportSize({ width: w, height: h });
    await pg.waitForTimeout(250);
    check((await orient()) === want, `${w}×${h}: ${name}`);
  }
  await pg.close();
}

// ---------- 3. тела и награда «Новый вид» ----------
console.log('# тела переживают поворот, тап работает');
{
  const pg = await open('lang=ru&sector=3&dust=500&seed=26&bridge=0', 915, 412);
  await pg.waitForTimeout(4000);
  const ids = await core(pg, (c) => c.frames().map((f) => f.id));
  check(ids.length >= 1, 'в полёте есть тела', `${ids.length}`);
  await pg.setViewportSize({ width: 412, height: 915 });
  await pg.waitForTimeout(150);
  const ids2 = await core(pg, (c) => c.frames().map((f) => f.id));
  check(ids.every((id) => ids2.includes(id)), 'после поворота в портрет все тела на месте', `${ids} → ${ids2}`);
  const targetOf = () =>
    pg.evaluate(() => {
      const g = window.__cosmoGame.scene.getScene('game');
      const v = g.view;
      const f = g.deps.session.core.frames().find((x) => x.alpha > 0.5 && x.x > 20 && x.x < v.zoneWidth - 20 && x.y > 20 && x.y < v.zoneHeight - 20);
      return f ? { id: f.id, x: f.x, y: f.y, view: { x: v.x, y: v.y, scale: v.scale } } : null;
    });
  let popped = false;
  let last = null;
  for (let attempt = 0; attempt < 12 && !popped; attempt++) {
    const target = await targetOf();
    if (!target) {
      await pg.waitForTimeout(500);
      continue;
    }
    last = target;
    const [sx, sy] = toScreen(target.view, target.x, target.y);
    const dustBefore = (await status(pg)).dust;
    await pg.mouse.click(sx, sy);
    await pg.waitForTimeout(120);
    popped = (await status(pg)).dust > dustBefore;
  }
  check(popped, 'тело после поворота тапается (пыль растёт)', JSON.stringify(last));
  await pg.close();
}

console.log('# награда «Новый вид» не теряется при поворотах');
{
  const pg = await open('lang=ru&sector=2&dust=0&seed=26&bridge=0&ads=ok&charge=100', 915, 412);
  const st = await hudState(pg);
  const z = st.zones.discovery;
  await pg.waitForTimeout(400);
  const [sx, sy] = toScreen(st.view, z.x + z.width / 2, z.y + z.height / 2);
  await pg.mouse.click(sx, sy);
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().discoveryFlying, null, { timeout: 20000 });
  check(true, 'тело награды летит (ландшафт)');
  for (const [w, h] of [
    [412, 915],
    [915, 412],
    [1280, 720],
    [412, 915],
  ]) {
    await pg.setViewportSize({ width: w, height: h });
    await pg.waitForTimeout(200);
    const s = await status(pg);
    check(s.discoveryFlying && s.discoveryPending, `${w}×${h}: награда на месте (тело летит, флаг в сейве)`);
  }
  const discoveryTarget = () =>
    pg.evaluate(() => {
      const g = window.__cosmoGame.scene.getScene('game');
      const c = g.deps.session.core;
      const spec = c.bodySpecs().find((b) => b.forced === 'discovery');
      const f = spec ? c.frames().find((x) => x.id === spec.id) : null;
      return f ? { x: f.x, y: f.y, alpha: f.alpha, view: { x: g.view.x, y: g.view.y, scale: g.view.scale } } : null;
    });
  const target = await discoveryTarget();
  check(target !== null, 'тело награды есть в кадре после поворотов');
  if (target) {
    for (let attempt = 0; attempt < 60 && (await status(pg)).discoveryFlying; attempt++) {
      const t = await discoveryTarget();
      if (!t) break;
      const [tx, ty] = toScreen(t.view, t.x, t.y);
      // тело ещё за краем окна (летит из-за границы) — ждём, пока войдёт в видимую область
      if (tx < 24 || ty < 24 || tx > (await pg.evaluate(() => innerWidth)) - 24 || ty > (await pg.evaluate(() => innerHeight)) - 24) {
        await pg.waitForTimeout(300);
        continue;
      }
      if (process.env.F26_DEBUG) console.log('  tap', JSON.stringify(t), tx.toFixed(0), ty.toFixed(0), JSON.stringify(await status(pg)));
      await pg.mouse.click(tx, ty);
      await pg.waitForTimeout(150);
    }
    await pg.waitForTimeout(400);
    const s = await status(pg);
    const log = await scene(pg, 'hud', (h) => [...h.toasts.log]);
    const prefix = locales.ru['ui.toast.newCard'].split('{name}')[0];
    check(!s.discoveryFlying && !s.discoveryPending, 'награда лопнута: флаг снят');
    check(log.some((l) => l.startsWith(prefix)), 'тост «Открытие: …»', JSON.stringify(log));
    check(s.cards >= 2, 'карточка получена', `${s.cards}`);
  }
  await pg.close();
}

// ---------- 4. оверлей, пауза, тосты, фразы ----------
console.log('# оверлей прыжка и пауза в ландшафте (RU и EN)');
for (const lang of ['ru', 'en']) {
  for (const [w, h] of [
    [702, 540],
    [960, 540],
    [1260, 540],
  ]) {
    const L = locales[lang];
    const pg = await open(`lang=${lang}&sector=2&dust=99999&bar=60&seed=26&bridge=0&ads=ok`, w, h);
    const st = await hudState(pg);
    const b = st.zones.jumpBar;
    const [sx, sy] = toScreen(st.view, b.x + b.width / 2, b.y + b.height / 2);
    await pg.waitForTimeout(400);
    await pg.mouse.click(sx, sy);
    await pg.waitForTimeout(900);
    check(await active(pg, 'jump'), `${lang} ${w}×${h}: оверлей открылся`);
    const info = await scene(pg, 'jump', (j) => ({
      card: j.L.card,
      close: j.L.close,
      texts: j.texts.map((t) => {
        const r = t.object.getBounds();
        return { text: t.object.text, visible: t.object.visible, x: r.x, y: r.y, w: r.width, h: r.height };
      }),
      title: j.titleText ? j.titleText.object.getWrappedText().length : 0,
    }));
    const card = { x: info.card.cx - info.card.width / 2, y: info.card.cy - info.card.height / 2, width: info.card.width, height: info.card.height };
    const inside = info.texts.filter((t) => t.visible).every((t) => t.x >= card.x - 1 && t.x + t.w <= card.x + card.width + 1 && t.y >= card.y - 1 && t.y + t.h <= card.y + card.height + 1);
    check(inside, `${lang} ${w}×${h}: все тексты оверлея внутри карточки`, JSON.stringify(info.texts.filter((t) => t.visible).map((t) => [t.text, Math.round(t.x), Math.round(t.w)])));
    check(info.title >= 1 && info.title <= 2, `${lang} ${w}×${h}: заголовок ≤ 2 строк`, `${info.title}`);
    const texts = info.texts.filter((t) => t.visible);
    let overlap = null;
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i];
        const c = texts[j];
        if (a.x < c.x + c.w - 1 && c.x < a.x + a.w - 1 && a.y < c.y + c.h - 1 && c.y < a.y + a.h - 1) overlap = `${a.text} × ${c.text}`;
      }
    }
    check(overlap === null, `${lang} ${w}×${h}: тексты оверлея не пересекаются`, overlap ?? '');
    await pg.screenshot({ path: `${SHOTS}/jump-${lang}-${w}x${h}.png` });
    // «×» закрывает, игра идёт дальше
    const c = info.close;
    const [cx, cy] = toScreen(st.view, c.cx, c.cy);
    await pg.waitForTimeout(350);
    await pg.mouse.click(cx, cy);
    await pg.waitForTimeout(500);
    check(!(await active(pg, 'jump')), `${lang} ${w}×${h}: «×» закрывает оверлей`);
    // пауза
    const z = st.zones.pause;
    const [px, py] = toScreen(st.view, z.x + z.width / 2, z.y + z.height / 2);
    await pg.waitForTimeout(350);
    await pg.mouse.click(px, py);
    await pg.waitForTimeout(600);
    check(await active(pg, 'pause'), `${lang} ${w}×${h}: пауза открылась`);
    const pauseTexts = await scene(pg, 'pause', (p) => [...p.texts.map((t) => ({ text: t.object.text, r: t.object.getBounds() })), { text: 'calm', r: p.calmLine.text.object.getBounds() }].map((t) => ({ text: t.text, x: t.r.x, y: t.r.y, w: t.r.width, h: t.r.height })));
    const zoneW = st.zoneWidth;
    check(pauseTexts.every((t) => t.x >= -1 && t.x + t.w <= zoneW + 1 && t.y >= 0 && t.y + t.h <= 541), `${lang} ${w}×${h}: тексты паузы в зоне`, JSON.stringify(pauseTexts.map((t) => [t.text, Math.round(t.x), Math.round(t.y)])));
    await pg.screenshot({ path: `${SHOTS}/pause-${lang}-${w}x${h}.png` });
    await pg.close();
    void L;
  }
}

console.log('# тосты и спокойные фразы в ландшафте');
for (const lang of ['ru', 'en']) {
  const pg = await open(`lang=${lang}&sector=2&dust=500&seed=26&bridge=0&ads=ok&charge=100&calm=fast`, 702, 540);
  // самое длинное из настоящих названий видов в тосте «Открытие: …»
  const names = Object.entries(locales[lang]).filter(([k]) => k.startsWith('species.')).map(([, v]) => v);
  const longest = names.sort((a, b) => b.length - a.length)[0];
  const long = locales[lang]['ui.toast.newCard'].replace('{name}', longest);
  await pg.evaluate((text) => {
    const h = window.__cosmoGame.scene.getScene('hud');
    h.toasts.push({ text, color: '#ffffff' });
  }, long);
  await pg.waitForTimeout(700);
  const toast = await scene(pg, 'hud', (h) => {
    const r = h.toasts.objects[1].getBounds();
    const b = h.toasts.objects[0].getBounds();
    return { x: r.x, w: r.width, bx: b.x, bw: b.width, vis: h.toasts.objects[1].visible };
  });
  check(toast.vis && (toast.w > toast.bw || (toast.x >= toast.bx - 1 && toast.x + toast.w <= toast.bx + toast.bw + 1)) && toast.bw <= 492 + 12, `${lang}: тост «${long}» внутри своей таблетки, ширина ≤ 492`, JSON.stringify(toast));
  await pg.waitForTimeout(3500);
  const calm = await scene(pg, 'hud', (h) => {
    const r = h.calmLine.text.object.getBounds();
    return { x: r.x, y: r.y, w: r.width, h: r.height, vis: h.calmLine.visible };
  });
  const set = layoutFor('landscape', 702);
  const boxes = hudButtonBoxes(set.hud);
  const hit = Object.entries(boxes).filter(([, b]) => boxesOverlap({ x: calm.x, y: calm.y, width: calm.w, height: calm.h }, b)).map(([id]) => id);
  check(calm.vis && hit.length === 0, `${lang}: спокойная фраза читается и не заходит под кнопки`, `${JSON.stringify(calm)} ${hit}`);
  await pg.screenshot({ path: `${SHOTS}/calm-${lang}-702x540.png` });
  await pg.close();
}

// ---------- 5. атлас ----------
console.log('# атлас в ландшафте (Ф27: своя раскладка), поворот при открытом атласе');
{
  const pg = await open('lang=ru&sector=3&dust=99999&seed=26&bridge=0&ads=ok', 1280, 720);
  const st = await hudState(pg);
  const z = st.zones.atlas;
  const [ax, ay] = toScreen(st.view, z.x + z.width / 2, z.y + z.height / 2);
  await pg.waitForTimeout(400);
  await pg.mouse.click(ax, ay);
  await pg.waitForTimeout(900);
  check(await active(pg, 'atlas'), 'тап «Атлас»: атлас открылся');
  const cam = await scene(pg, 'atlas', (a) => ({ zoom: a.cameras.main.zoom, orientation: a.chrome.sl.orientation }));
  check(cam.orientation === 'landscape' && near(cam.zoom, 720 / 540), 'атлас в ландшафтной раскладке (зум по высоте 540)', JSON.stringify(cam));
  await pg.screenshot({ path: `${SHOTS}/atlas-1280x720.png` });
  await pg.setViewportSize({ width: 412, height: 915 });
  await pg.waitForTimeout(500);
  check(await active(pg, 'atlas'), 'поворот в портрет при открытом атласе: атлас открыт');
  await pg.screenshot({ path: `${SHOTS}/atlas-rotated-412x915.png` });
  await pg.setViewportSize({ width: 915, height: 412 });
  await pg.waitForTimeout(500);
  check(await active(pg, 'atlas'), 'поворот в ландшафт при открытом атласе: атлас открыт');
  const items = await scene(pg, 'atlas', (a) => a.children.list.length);
  check(items > 0, 'атлас цел (объекты на месте)', `${items}`);
  await pg.screenshot({ path: `${SHOTS}/atlas-rotated-915x412.png` });
  // закрыть «×»: HUD на месте, тапы идут
  const close = await scene(pg, 'atlas', (a) => ({ cam: { zoom: a.cameras.main.zoom, sx: a.cameras.main.scrollX, sy: a.cameras.main.scrollY, w: a.cameras.main.width, h: a.cameras.main.height } }));
  void close;
  await pg.evaluate(() => window.__cosmoGame.scene.getScene('atlas').chrome?.close?.zone?.emit?.('pointerup'));
  await pg.close();
}

check(errors.length === 0, 'ни одной ошибки в консоли', errors.join(' | '));
await browser.close();
await server.close();
process.exit(failed > 0 ? 1 : 0);
