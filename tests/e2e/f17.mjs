// E2E Ф17: неактивная «Реклама ×2» с иконкой пыли (RU и EN, таблетка 208, текст не обрезан, активная той же ширины);
// превью трека видно: «Превью · 15 с» / «Preview · 15s» после старта звука, число убывает, дуга убывает; повторный тап,
// смена вкладки, закрытие атласа и конец превью возвращают метку настроения. Разовая проверка, в npm run check не входит.
// Запуск: node tests/e2e/f17.mjs
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5217;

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

const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);

async function open(query, lang) {
  const logs = [];
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'info') logs.push(m.text());
  });
  await pg.goto(`http://localhost:${PORT}/?lang=${lang}&${query}`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForFunction(() => window.__cosmoWarmup.done, null, { timeout: 60000 });
  await pg.waitForTimeout(400);
  return { pg, logs };
}

const ATLAS_BTN = [HUD_LAYOUT.atlas.cx, HUD_LAYOUT.atlas.cy];
const CLOSE = [SCREEN_LAYOUT.close.cx, SCREEN_LAYOUT.close.cy];
const tabAt = (i) => [SCREEN_LAYOUT.tabs.lefts[i] + SCREEN_LAYOUT.tabs.width / 2, SCREEN_LAYOUT.tabs.y + SCREEN_LAYOUT.tabs.height / 2];
const ROW = 4; // закрытый трек при ?dust=0
const ROW_TAP = [200, 188 + ROW * 132 + 60];

async function openScreen(pg, btn, key) {
  await pg.mouse.click(...btn);
  await pg.waitForFunction((k) => window.__cosmoGame.scene.isActive(k), key, { timeout: 5000 });
  await pg.waitForTimeout(250);
}

// ---------- 1. «Реклама ×2» ----------
async function doubleButton(lang) {
  const { pg } = await open('ads=ok', lang);
  const d = HUD_LAYOUT.double;
  const left = d.cx - d.width / 2;
  const right = d.cx + d.width / 2;
  const hud = () =>
    scene(pg, 'hud', (h) => {
      const box = (o) => ({ l: o.x - o.displayWidth * o.originX, r: o.x + o.displayWidth * (1 - o.originX), vis: o.visible });
      return {
        offer: h.hud.rewarded.doubleOffer,
        zone: h.zones.get('double').input.enabled,
        badge: box(h.doubleBadge),
        gem: box(h.doubleGem),
        head: { text: h.doubleHead.object.text, ...box(h.doubleHead.object) },
        tail: { text: h.doubleText.object.text, ...box(h.doubleText.object) },
        w: h.double.image.displayWidth,
      };
    });
  const a = await hud();
  const items = [a.badge, a.head, a.gem, a.tail];
  check(a.offer && a.zone && items.every((i) => i.vis), `${lang}: неактивная «×2»: значок, «${a.head.text}», иконка пыли, «${a.tail.text}» видны`, JSON.stringify(a));
  check(a.gem.vis && a.gem.l < a.tail.l && a.head.r <= a.gem.l + 1, `${lang}: иконка пыли стоит перед «×2», после «${a.head.text}»`);
  check(items.every((i) => i.l >= left + d.padding - 1 && i.r <= right - d.padding + 1), `${lang}: группа с полями ${d.padding} не обрезана`, `x ${Math.round(Math.min(...items.map((i) => i.l)))}..${Math.round(Math.max(...items.map((i) => i.r)))} в ${left}..${right}`);
  await pg.mouse.click(d.cx, d.cy);
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().doubleDust.active, null, { timeout: 6000 });
  await pg.waitForTimeout(400);
  const b = await scene(pg, 'hud', (h) => ({ offer: h.hud.rewarded.doubleOffer, text: h.doubleText.object.text, w: h.double.image.displayWidth, gem: h.doubleGem.visible, head: h.doubleHead.object.visible }));
  check(!b.offer && /^×2 [23]:\d\d$/.test(b.text) && Math.abs(b.w - a.w) < 0.5 && b.gem && !b.head, `${lang}: активная той же ширины, «${b.text}» с иконкой`, JSON.stringify(b));
  await pg.close();
}

// ---------- 2. Превью трека ----------
async function preview(lang) {
  const word = lang === 'ru' ? /^Превью · (\d+) с$/ : /^Preview · (\d+)s$/;
  const { pg } = await open('dust=0&seed=7', lang);
  await openScreen(pg, ATLAS_BTN, 'atlas');
  await pg.mouse.click(...tabAt(2));
  await pg.waitForTimeout(500);
  const dbg = () => scene(pg, 'atlas', (s) => s.music.previewDebug);
  // текст строки: все Text сцены атласа (слои и контейнеры)
  const texts = () =>
    scene(pg, 'atlas', (s) => {
      const out = [];
      const walk = (list) => list.forEach((o) => (o.list ? walk(o.list) : o.text !== undefined && o.visible && out.push(o.text)));
      walk(s.children.list);
      return out;
    });
  const label = async () => (await texts()).find((x) => /Превью|Preview/.test(x));
  const before = await texts();
  check(!before.some((x) => /Превью ·|Preview ·/.test(x)), `${lang}: до тапа метки «Превью» нет`);
  await pg.mouse.click(...ROW_TAP);
  await pg.waitForFunction(() => window.__cosmoAudio.debug().preview.state === 'playing', null, { timeout: 15000 });
  await pg.waitForTimeout(250);
  const first = await dbg();
  const l1 = await label();
  const n1 = Number(word.exec(l1 ?? '')?.[1]);
  check(first.id !== null && word.test(l1 ?? '') && n1 >= 14, `${lang}: после старта звука метка «${l1}»`, JSON.stringify(first));
  check(first.arc > 0.9, `${lang}: дуга почти полная`, first.arc.toFixed(3));
  await pg.waitForTimeout(3000);
  const second = await dbg();
  const n2 = Number(word.exec((await label()) ?? '')?.[1]);
  check(n2 < n1 && second.arc < first.arc - 0.1, `${lang}: через ≈3 с число меньше (${n1} → ${n2}), дуга убывает`, `${first.arc.toFixed(2)} → ${second.arc.toFixed(2)}`);
  // повторный тап
  await pg.mouse.click(...ROW_TAP);
  await pg.waitForTimeout(400);
  check((await dbg()).id === null && !(await label()) && (await pg.evaluate(() => window.__cosmoAudio.debug().preview.trackId)) === null, `${lang}: повторный тап — метка настроения вернулась, превью остановлено`);
  // смена вкладки
  await pg.mouse.click(...ROW_TAP);
  await pg.waitForFunction(() => window.__cosmoAudio.debug().preview.state === 'playing', null, { timeout: 15000 });
  await pg.mouse.click(...tabAt(0));
  await pg.waitForTimeout(400);
  await pg.mouse.click(...tabAt(2));
  await pg.waitForTimeout(400);
  check((await dbg()).id === null && !(await label()), `${lang}: смена вкладки — превью остановлено, метка настроения`);
  // закрытие атласа
  await pg.mouse.click(...ROW_TAP);
  await pg.waitForFunction(() => window.__cosmoAudio.debug().preview.state === 'playing', null, { timeout: 15000 });
  await pg.mouse.click(...CLOSE);
  await pg.waitForFunction(() => !window.__cosmoGame.scene.isActive('atlas'), null, { timeout: 5000 });
  check((await pg.evaluate(() => window.__cosmoAudio.debug().preview.trackId)) === null, `${lang}: закрытие атласа останавливает превью`);
  await pg.waitForTimeout(600);
  await openScreen(pg, ATLAS_BTN, 'atlas');
  await pg.mouse.click(...tabAt(2));
  await pg.waitForTimeout(400);
  check(!(await label()), `${lang}: при повторном открытии метка настроения`);
  // конец превью: ждём статус опросом
  const bg = await pg.evaluate(() => window.__cosmoAudio.debug().preview.trackId);
  await pg.mouse.click(...ROW_TAP);
  await pg.waitForFunction(() => window.__cosmoAudio.debug().preview.state === 'playing', null, { timeout: 15000 });
  const startedLabel = await label();
  await pg.waitForFunction(() => window.__cosmoAudio.debug().preview.trackId === null, null, { timeout: 25000, polling: 250 });
  await pg.waitForTimeout(300);
  check(word.test(startedLabel ?? '') && !(await label()) && (await dbg()).id === null && bg === null, `${lang}: по истечении превью метка настроения, превью снято`, startedLabel ?? '');
  await pg.close();
}

// ---------- 3. Видимое тело всегда кликабельно ----------
async function clickable() {
  const { pg } = await open('seed=11', 'ru');
  await pg.evaluate(() => {
    const c = window.__cosmoGame.scene.getScene('game').deps.session.core;
    const tap = c.tap.bind(c);
    window.__taps = [];
    c.tap = (x, y) => {
      const ev = tap(x, y);
      window.__taps.push(ev.some((e) => e.type === 'BodyPopped'));
      return ev;
    };
  });
  // первое тело сессии закреплено: лопаем его, дальше идут обычные
  const first = await pg.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.frames()[0]);
  await pg.mouse.click(first.x, first.y);
  // тело «из глубины» в последние 120..280 мс жизни: ждём опросом, возвращаем id и координаты
  const lastWindow = (skip) =>
    pg.waitForFunction(
      (skipIds) => {
        const c = window.__cosmoGame.scene.getScene('game').deps.session.core;
        const specs = new Map(c.bodySpecs().map((b) => [b.id, b]));
        for (const f of c.frames()) {
          const sp = specs.get(f.id);
          if (!sp || sp.pinned || sp.path.pattern !== 'depth' || skipIds.includes(f.id)) continue;
          const left = (1 - f.u) * sp.lifeSec * 1000;
          if (left > 120 && left < 280) return { id: f.id, x: f.x, y: f.y, alpha: f.alpha, left };
        }
        return null;
      },
      skip,
      { timeout: 30000, polling: 'raf' },
    );
  // A: не трогаем — после BodyExpired спрайта нет
  const aHandle = await lastWindow([]);
  const a = await aHandle.jsonValue();
  check(a.alpha > 0 && a.alpha < 0.6, 'тело «из глубины» на последних 300 мс видно и гаснет', `alpha ${a.alpha.toFixed(2)}, осталось ${Math.round(a.left)} мс`);
  await pg.waitForFunction((id) => !window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.id === id), a.id, { timeout: 3000 });
  await pg.waitForTimeout(100);
  const sprite = await pg.evaluate((id) => window.__cosmoGame.scene.getScene('game').bodies.views.has(id), a.id);
  check(!sprite, 'после BodyExpired спрайта нет (нет дотягивания)');
  // B: тап на последних 300 мс — лопается
  const bHandle = await lastWindow([a.id]);
  const b = await bHandle.jsonValue();
  await pg.mouse.click(b.x, b.y);
  await pg.waitForTimeout(80);
  const taps = await pg.evaluate(() => window.__taps);
  check(taps[taps.length - 1] === true && taps.length >= 2, 'тап по телу «из глубины» на последних 300 мс лопает его', `alpha ${b.alpha.toFixed(2)}, осталось ${Math.round(b.left)} мс`);
  await pg.close();
}

try {
  await doubleButton('ru');
  await doubleButton('en');
  await preview('ru');
  await preview('en');
  await clickable();
  check(errors.length === 0, 'итого: ошибок страницы нет', errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await server.close();
}
console.log(failed === 0 ? '\nвсё ✓' : `\nпровалено: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
