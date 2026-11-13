// E2E Ф10а (правки по QA Tool): атлас — 20 переключений фильтров без артефактов и роста числа объектов;
// «Новый вид» — полный заряд → rewarded → подсвеченное тело неоткрытого вида → карточка «Открытие: …»,
// награда переживает промах и перезагрузку; спокойная фраза — через calm.idleSec после последнего тапа.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f10a.mjs [atlas|discovery|calm]
// Игра доступна как window.__cosmoGame только в dev-сборке. Печатает ✓/✗ по пунктам, код выхода 1 при ✗.
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5197;
const only = process.argv[2] ?? null;
const config = JSON.parse(readFileSync(new URL('../../config.json', import.meta.url), 'utf8'));
const ru = JSON.parse(readFileSync(new URL('../../locales/ru.json', import.meta.url), 'utf8'));
const species = JSON.parse(readFileSync(new URL('../../assets/species.json', import.meta.url), 'utf8'));

const cfgPattern = (kind) => config.flight.patternByKind[kind];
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

const watch = (pg) => {
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'info') logs.push(m.text());
  });
};
const ready = async (pg) => {
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForTimeout(600);
};
const open = async (query, context = null) => {
  const pg = context ? await context.newPage() : await browser.newPage({ viewport: { width: W, height: H } });
  watch(pg);
  await pg.goto(`http://localhost:${PORT}/?lang=ru&${query}`);
  await ready(pg);
  return pg;
};
const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);

/** Лопнуть тело по id (тап в его центр); true — лопнуто. */
const popBody = async (pg, id, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const f = await core(pg, `(c) => c.frames().find((fr) => fr.id === ${id}) ?? null`);
    if (!f) return false;
    if (f.alpha > 0.5 && f.x > 40 && f.x < W - 40 && f.y > 150 && f.y < 760) {
      await pg.mouse.click(f.x, f.y);
      await pg.waitForTimeout(60);
      if (!(await core(pg, `(c) => c.frames().some((fr) => fr.id === ${id})`))) return true;
    }
    await pg.waitForTimeout(50);
  }
  return false;
};

// ---------- 1. Атлас: 20 переключений фильтров ----------
async function atlas() {
  const pg = await open('sector=5&dust=99999');
  await pg.mouse.click(100, 850);
  await pg.waitForTimeout(700);
  check(await pg.evaluate(() => window.__cosmoGame.scene.isActive('atlas')), 'атлас открыт (?sector=5&dust=99999)');

  const chips = await scene(pg, 'atlas', (s) => s.chips.map((c) => ({ id: c.id, x: c.box.x + c.box.width / 2, y: c.box.y + c.box.height / 2 })));

  // Ф22б: каталог целиком (73 вида) — число карточек «Все», счётчик «N/73» в заголовке и на чипе, фильтр «Планеты»
  const totalSpecies = species.length;
  const planets = species.filter((s) => s.kind === 'planet').length;
  const head = await scene(pg, 'atlas', (s) => ({
    filter: s.filter,
    cards: s.cards.length,
    released: s.deps.session.core.catalog.released.length,
    counter: s.chrome.counter.object.text,
    allChip: s.chips.find((c) => c.id === 'all')?.text.object.text ?? '',
  }));
  check(totalSpecies === 73 && head.released === totalSpecies, `атлас: каталог ${totalSpecies} видов (ожидается 73)`, `в ядре ${head.released}`);
  check(head.filter === 'all' && head.cards === totalSpecies, `атлас: «Все» — ${totalSpecies} карточек`, String(head.cards));
  check(new RegExp(`^\\d+/${totalSpecies}$`).test(head.counter), `атлас: счётчик в заголовке «N/${totalSpecies}»`, head.counter);
  check(head.allChip.endsWith(`/${totalSpecies}`), `атлас: чип «Все» кончается на «/${totalSpecies}»`, head.allChip);
  const planetChip = chips.find((c) => c.id === 'planet');
  await pg.mouse.click(planetChip.x, planetChip.y);
  await pg.waitForTimeout(300);
  const planetView = await scene(pg, 'atlas', (s) => ({ filter: s.filter, cards: s.cards.length, chip: s.chips.find((c) => c.id === 'planet')?.text.object.text ?? '' }));
  check(planetView.filter === 'planet' && planetView.cards === planets && planets === 20, `атлас: фильтр «Планеты» — ${planets} карточек (ожидается 20)`, `${planetView.cards}, чип «${planetView.chip}»`);
  const allChip = chips.find((c) => c.id === 'all');
  await pg.mouse.click(allChip.x, allChip.y);
  await pg.waitForTimeout(300);
  /** Все изображения слоя карточек с текстурой тела («вид:палитра») и рамки активных карточек. */
  const measure = () =>
    scene(pg, 'atlas', (s) => {
      const arts = s.cardsKit.layer.list.filter((o) => o.visible && o.texture && /^[a-z0-9-]+:\d+$/.test(o.texture.key));
      const cards = [...s.active.values()];
      const inFrame = cards.every((c) => {
        const a = c.art;
        if (!a.visible) return true;
        const b = c.bg.getBounds();
        const r = a.getBounds();
        return r.left >= b.left - 0.5 && r.right <= b.right + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5;
      });
      return {
        filter: s.filter,
        cards: cards.length,
        waiting: cards.filter((c) => c.isWaiting).length,
        arts: arts.length,
        maxW: Math.max(0, ...arts.map((o) => o.displayWidth)),
        maxH: Math.max(0, ...arts.map((o) => o.displayHeight)),
        inFrame,
        objects: s.children.list.length + s.cardsKit.layer.list.length,
      };
    });

  const artSize = 100; // ATLAS_LAYOUT.card.art.size
  const cell = { w: 156, h: 168 };
  const first = await measure();
  const order = chips.map((c) => c.id).filter((id) => id !== 'all');
  let worst = { maxW: 0, maxH: 0 };
  let allInFrame = true;
  let switched = 0;
  let objectsAfterFirstRound = null;
  let last = first;
  for (let i = 0; i < 20; i++) {
    const id = i % 3 === 2 ? 'all' : order[i % order.length];
    const chip = chips.find((c) => c.id === id);
    await pg.mouse.click(chip.x, chip.y);
    // кадр сразу после переключения и кадр после догрузки ленивых текстур
    for (const wait of [40, 260]) {
      await pg.waitForTimeout(wait);
      last = await measure();
      worst = { maxW: Math.max(worst.maxW, last.maxW), maxH: Math.max(worst.maxH, last.maxH) };
      allInFrame = allInFrame && last.inFrame;
    }
    if (last.filter === id) switched += 1;
    if (i === 9) objectsAfterFirstRound = last.objects;
  }
  check(switched === 20, 'атлас: 20 переключений фильтров прошли', `${switched}/20`);
  check(worst.maxW <= artSize + 0.5 && worst.maxH <= artSize + 0.5, `атлас: арт карточек не больше ${artSize}×${artSize} (рамка ${cell.w}×${cell.h})`, `макс. ${worst.maxW.toFixed(1)}×${worst.maxH.toFixed(1)}`);
  check(allInFrame, 'атлас: арт каждой карточки внутри её рамки');
  check(last.waiting === 0 && last.arts === last.cards, 'атлас: у всех видимых карточек арт на месте', JSON.stringify(last));
  check(objectsAfterFirstRound !== null && last.objects <= objectsAfterFirstRound, 'атлас: число объектов сцены не растёт (10-е против 20-го переключения)', `${objectsAfterFirstRound} → ${last.objects}; на входе ${first.objects}`);
  await pg.close();
}

// ---------- 2. «Новый вид» ----------
async function discovery() {
  const threshold = config.discovery.chargeThreshold;
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  const pg = await open(`ads=ok&charge=${threshold}&seed=7`, context);
  const hud = () =>
    scene(pg, 'hud', (h) => ({
      visible: h.discoveryGroup.container.visible,
      zone: h.zones.get('discovery').input.enabled,
      ready: h.hud.rewarded.discoveryReady,
      icon: h.discoveryIcon.texture.key,
      label: h.discoveryLabel.object.visible ? h.discoveryLabel.object.text : '',
    }));
  let h = await hud();
  check(h.visible && h.zone && h.ready, '«Новый вид»: с ?ads=ok и полным зарядом кнопка видна и готова', JSON.stringify(h));
  check(h.icon === 'icon:question', '«Новый вид»: на кнопке иконка question', h.icon);
  check(h.label === ru['ui.rewarded.discovery'], '«Новый вид»: подпись ui.rewarded.discovery под кругом', h.label);

  const before = await core(pg, (c) => ({ cards: c.status().cards, species: Object.keys(c.snapshot().species) }));
  const rewardedBefore = logs.filter((l) => l.includes('[ads] rewarded')).length;
  await pg.mouse.click(270, 850);
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.forced === 'discovery'), null, { timeout: 5000 }).catch(() => undefined);
  const granted = await core(pg, (c) => ({ charge: c.status().charge, pending: c.snapshot().discoveryPending === true, body: c.bodySpecs().find((b) => b.forced === 'discovery') ?? null }));
  check(logs.filter((l) => l.includes('[ads] rewarded discovery')).length === 1 && logs.filter((l) => l.includes('[ads] rewarded')).length === rewardedBefore + 1, '«Новый вид»: тап → rewarded с местом discovery');
  check(granted.charge === 0 && granted.pending, '«Новый вид»: заряд обнулён, discoveryPending в сейве', JSON.stringify({ charge: granted.charge, pending: granted.pending }));
  check(granted.body !== null && !before.species.includes(granted.body.speciesId) && granted.body.path.pattern === cfgPattern(granted.body.kind), '«Новый вид»: тело — неоткрытый вид на траектории своего типа', JSON.stringify(granted.body && { id: granted.body.speciesId, pattern: granted.body.path.pattern, life: granted.body.lifeSec }));
  const ring = await scene(pg, 'game', (g) => g.bodies.highlighted());
  check(granted.body !== null && ring.includes(granted.body.id), '«Новый вид»: тело подсвечено кольцом', JSON.stringify(ring));
  h = await hud();
  check(h.visible && !h.ready && !h.zone && h.label === '', '«Новый вид»: после награды кнопка не готова, подписи нет', JSON.stringify(h));

  // пропустить тело: следующее тоже «новый вид»
  const firstId = granted.body?.id ?? -1;
  await pg.waitForFunction((id) => !window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.id === id), firstId, { timeout: 15000 }).catch(() => undefined);
  await pg.waitForFunction((id) => window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.forced === 'discovery' && b.id !== id), firstId, { timeout: 5000 }).catch(() => undefined);
  const again = await core(pg, `(c) => ({ cards: c.status().cards, pending: c.snapshot().discoveryPending === true, body: c.bodySpecs().find((b) => b.forced === 'discovery' && b.id !== ${firstId}) ?? null })`);
  check(again.body !== null && again.pending && again.cards === before.cards, '«Новый вид»: тело улетело — следующий спавн снова «новый вид»', JSON.stringify(again.body && { id: again.body.speciesId }));

  await pg.close();
  await context.close();

  // лопнуть тело награды: карточка и тост «Открытие: …»
  const pg2 = await open(`ads=ok&charge=${threshold}&seed=11`);
  const cards0 = await core(pg2, (c) => c.status().cards);
  await pg2.mouse.click(270, 850);
  await pg2.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.forced === 'discovery'), null, { timeout: 5000 }).catch(() => undefined);
  const body = await core(pg2, (c) => c.bodySpecs().find((b) => b.forced === 'discovery') ?? null);
  await pg2.waitForTimeout(400); // InputGuard после рекламы
  const popped = body ? await popBody(pg2, body.id) : false;
  await pg2.waitForTimeout(150);
  const after = await core(pg2, (c) => ({ cards: c.status().cards, pending: c.snapshot().discoveryPending === true, species: c.snapshot().species }));
  const toast = await scene(pg2, 'hud', (hh) => ({ visible: hh.toasts.text.object.visible, text: hh.toasts.text.object.text }));
  check(popped && after.cards === cards0 + 1 && body !== null && after.species[body.speciesId] === 1, '«Новый вид»: лопнул → новая карточка', JSON.stringify({ popped, cards0, cards: after.cards, id: body?.speciesId }));
  check(!after.pending, '«Новый вид»: после лопания discoveryPending снят');
  check(toast.visible && body !== null && toast.text === ru['ui.toast.newCard'].replace('{name}', ru[`species.${body.speciesId}`]), '«Новый вид»: тост «Открытие: …» с названием вида', toast.text);
  await pg2.waitForTimeout(1500);
  const next = await core(pg2, (c) => c.bodySpecs().filter((b) => b.forced === 'discovery').length);
  check(next === 0, '«Новый вид»: после лопания следующие тела обычные');
  await pg2.close();

  // настоящий сейв через Bridge: награда выдана → перезагрузка → тело «новый вид» приходит снова
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const pg3 = await ctx.newPage();
  watch(pg3);
  await pg3.goto(`http://localhost:${PORT}/?lang=ru&ads=ok`);
  await ready(pg3);
  // свой сейв: 1 карточка, полный заряд — пишется в хранилище Bridge и переживает перезагрузку
  await pg3.evaluate((charge) => {
    const s = window.__cosmoGame.scene.getScene('game').deps.session;
    s.run((c) => c.load(JSON.stringify({ v: 1, charge, species: { 'planet-rock': 1 }, flags: { tapHint: true, atlasHint: true, jumpHint: true } })));
  }, threshold);
  await pg3.waitForTimeout(300);
  await pg3.mouse.click(270, 850);
  await pg3.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.forced === 'discovery'), null, { timeout: 5000 }).catch(() => undefined);
  const pendingBefore = await core(pg3, (c) => c.snapshot().discoveryPending === true);
  await pg3.waitForTimeout(500);
  await pg3.reload();
  await ready(pg3);
  await pg3.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.forced === 'discovery'), null, { timeout: 6000 }).catch(() => undefined);
  const reloaded = await core(pg3, (c) => ({ pending: c.snapshot().discoveryPending === true, charge: c.status().charge, body: c.bodySpecs().some((b) => b.forced === 'discovery') }));
  check(pendingBefore && reloaded.pending && reloaded.body && reloaded.charge === 0, '«Новый вид»: после перезагрузки награда не пропала (discoveryPending в сейве, тело приходит снова)', JSON.stringify({ pendingBefore, ...reloaded }));
  await ctx.close();

  // неоткрытых в пуле нет: кнопка скрыта, заряд остаётся полным
  const pg4 = await open(`ads=ok&charge=${threshold}`);
  await pg4.evaluate((charge) => {
    const s = window.__cosmoGame.scene.getScene('game').deps.session;
    const all = Object.fromEntries(s.core.catalog.pool(1).map((sp) => [sp.id, 1]));
    s.run((c) => c.load(JSON.stringify({ v: 1, charge, species: all, flags: { tapHint: true, atlasHint: true, jumpHint: true } })));
  }, threshold);
  await pg4.waitForTimeout(200);
  const hidden = await scene(pg4, 'hud', (hh) => ({ visible: hh.discoveryGroup.container.visible, zone: hh.zones.get('discovery').input.enabled, label: hh.discoveryLabel.object.visible }));
  const full = await core(pg4, (c) => c.status().chargeFull);
  check(!hidden.visible && !hidden.zone && !hidden.label && full, '«Новый вид»: в пуле нет неоткрытых — кнопка скрыта, заряд полный', JSON.stringify({ ...hidden, full }));
  await pg4.close();

  // без рекламы: кнопка скрыта
  const pg5 = await open(`charge=${threshold}`);
  const noAds = await scene(pg5, 'hud', (hh) => ({ visible: hh.discoveryGroup.container.visible, zone: hh.zones.get('discovery').input.enabled }));
  check(!noAds.visible && !noAds.zone, '«Новый вид»: без доступной рекламы кнопка скрыта', JSON.stringify(noAds));
  await pg5.close();
}

// ---------- 3. Спокойная фраза ----------
async function calm() {
  const idleMs = config.calm.idleSec * 1000;
  const calmRu = Object.entries(ru).filter(([k]) => k.startsWith('calm.')).map(([, v]) => v);
  const calmOf = (pg) => scene(pg, 'hud', (h) => ({ visible: h.calmLine.visible, text: h.calmLine.text.object.text }));
  /** Мс от момента t0 (performance.now страницы) до появления фразы; null — не появилась. */
  const waitCalm = async (pg, t0, timeoutMs) => {
    const at = await pg
      .waitForFunction(() => (window.__cosmoGame.scene.getScene('hud').calmLine.visible ? performance.now() : false), null, { timeout: timeoutMs, polling: 'raf' })
      .then((hnd) => hnd.jsonValue())
      .catch(() => null);
    return at === null ? null : at - t0;
  };
  const tapAt = async (pg, x, y) => {
    const t0 = await pg.evaluate(() => performance.now());
    await pg.mouse.click(x, y);
    return t0;
  };

  // свободный экран: одна карточка, тостов и подсказок нет; тап мимо тел
  const pg = await open('dust=1&seed=3');
  await pg.waitForTimeout(300);
  const t0 = await tapAt(pg, 20, 500);
  await pg.waitForTimeout(Math.max(0, idleMs - 700));
  check(!(await calmOf(pg)).visible, `фраза: за ${(idleMs - 700) / 1000} с после тапа её ещё нет`);
  const delay = await waitCalm(pg, t0, idleMs + 6000);
  const shown = await calmOf(pg);
  check(delay !== null && delay >= idleMs - 100 && delay <= idleMs + 1000, `фраза: задержка от последнего тапа ≤ calm.idleSec + 1 с (idleSec ${config.calm.idleSec})`, delay === null ? 'не появилась' : `${Math.round(delay)} мс`);
  check(calmRu.includes(shown.text), 'фраза: текст из calm.*', shown.text);
  await pg.close();

  // очередь тостов «Открытие»: несколько новых карточек подряд, фразу задерживает только текущий тост
  const pq = await open('dust=1&seed=3');
  await pq.evaluate(() => {
    const hud = window.__cosmoGame.scene.getScene('hud');
    for (let i = 0; i < 6; i++) hud.toasts.push({ text: `Открытие: тест ${i}`, color: '#ffffff' });
  });
  const tq = await tapAt(pq, 20, 500);
  const delayQ = await waitCalm(pq, tq, idleMs + 16000);
  const toastsLeft = await scene(pq, 'hud', (h) => h.toasts.active);
  check(delayQ !== null && delayQ <= idleMs + 2000 + 600, 'фраза: очередь из 6 тостов задерживает её не дольше одного тоста (2 с)', delayQ === null ? 'не появилась' : `${Math.round(delayQ)} мс, тосты ещё идут: ${toastsLeft}`);
  await pq.close();

  // новый игрок: первое лопание → тост «Открытие» → фраза после тоста, не через 10–12 с
  const pn = await open('seed=5');
  const t1 = await tapAt(pn, 270, 480);
  await pn.waitForTimeout(100);
  check((await core(pn, (c) => c.status().cards)) === 1, 'фраза: новый игрок лопнул первое тело');
  const delayN = await waitCalm(pn, t1, idleMs + 12000);
  check(delayN !== null && delayN <= idleMs + 1000, 'фраза: после первой карточки (тост 2 с) приходит через idleSec', delayN === null ? 'не появилась' : `${Math.round(delayN)} мс`);
  await pn.close();
}

try {
  if (!only || only === 'atlas') await atlas();
  if (!only || only === 'discovery') await discovery();
  if (!only || only === 'calm') await calm();
  check(errors.length === 0, 'ошибок в консоли нет', errors.join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
