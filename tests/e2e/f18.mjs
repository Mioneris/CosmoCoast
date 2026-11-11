// E2E Ф18: «Редкая находка» с гарантией и граф обработки звука.
// 1) ?ads=ok, сейв «сектор 2, пыль на сектор 3, полоска 0»: оверлей → «Редкая находка» → тост «ждёт в «Пояс гигантов»».
// 2) «×» и перезагрузка страницы: заряд в сейве на месте, оверлей для того же сектора без кнопки.
// 3) «Купить и лететь» → тост «Рядом редкая находка!», ★ награды в пределах окна; не тапать — улетает, приходит снова.
// 4) тап по ★ → карточка, заряд снят; при следующем прилёте в сектор 3 тоста нет.
// 5) звук: в графе high-pass, low-shelf и лимитер с числами из config; mute и тишина работают как раньше.
// Все ожидания — опросом состояния. Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f18.mjs
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5218;
const config = JSON.parse(readFileSync(new URL('../../config.json', import.meta.url), 'utf8'));
const price3 = config.sectors.find((s) => s.id === 3).price;
const windowMs = config.spawn.rareFindWindowSec * 1000;

let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const errors = [];

const session = (fn) => `(() => { const s = window.__cosmoGame.scene.getScene('game').deps.session; return (${fn})(s); })()`;
const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);
async function until(pg, fn, timeout = 15000) {
  try {
    await pg.waitForFunction(session(fn), null, { timeout, polling: 100 });
    return true;
  } catch {
    return false;
  }
}

const save = JSON.stringify({
  v: 1,
  dust: price3,
  sectors: [1, 2],
  sector: 2,
  jumpProgress: 0,
  species: { 'planet-rock': 1, 'comet-ice': 1 },
  flags: { tapHint: true, atlasHint: true, jumpHint: true },
});

const pg = await browser.newPage({ viewport: { width: W, height: H } });
pg.on('pageerror', (e) => errors.push(e.message));
pg.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
const installSpy = () =>
  pg.evaluate(() => {
    const s = window.__cosmoGame.scene.getScene('game').deps.session;
    window.__spy = { near: [], forced: [], completedAt: 0 };
    s.subscribe((events) => {
      for (const e of events) {
        if (e.type === 'JumpCompleted') window.__spy.completedAt = performance.now();
        if (e.type === 'BodySpawned' && e.body.forced === 'rareFind') window.__spy.forced.push({ id: e.body.id, speciesId: e.body.speciesId, at: performance.now() });
        if (e.type === 'RareFindNear') window.__spy.near.push(performance.now());
      }
    });
  });
const hudLog = () => scene(pg, 'hud', (h) => [...h.toasts.log]);
const jumpLog = () => scene(pg, 'jump', (j) => [...j.toasts.log]);
const rareVisible = () => scene(pg, 'jump', (j) => j.rareVisible);
const snapshotRare = () => pg.evaluate(session((s) => s.core.snapshot().rareFind ?? null));

async function openOverlay() {
  await pg.mouse.click(270, 124); // полоска «до прыжка»
  await pg.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 8000, polling: 100 });
  await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('jump').texts?.length > 0, null, { timeout: 8000, polling: 100 });
}

await pg.goto(`http://localhost:${PORT}/?lang=ru&ads=ok&seed=11`);
await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
await pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('game').deps.session; s.run((c) => c.load(${JSON.stringify(save)})); })()`);
await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().jumpBarFull, null, { timeout: 8000, polling: 100 });

console.log('# Награда: тост и заряд');
await openOverlay();
await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('jump').rareVisible, null, { timeout: 8000, polling: 100 }).catch(() => undefined);
check(await rareVisible(), 'на оверлее есть «Реклама: Редкая находка»');
await pg.mouse.click(270, 670);
const armedOk = await pg
  .waitForFunction(() => window.__cosmoGame.scene.getScene('jump').toasts.log.length > 0, null, { timeout: 8000, polling: 100 })
  .then(() => true, () => false);
const armedLog = await jumpLog();
check(armedOk && armedLog.some((x) => x === 'Редкая находка ждёт в «Пояс гигантов»'), 'тост «Редкая находка ждёт в «Пояс гигантов»»', armedLog.join(' | '));
check((await snapshotRare()) === 3 && !(await rareVisible()), 'заряд на сектор 3 в сейве, кнопка погашена');

console.log('# «×» и перезагрузка');
// InputGuard может заглушить первый тап после показа: кликаем, пока оверлей не закроется
for (let i = 0; i < 20 && (await pg.evaluate(() => window.__cosmoGame.scene.isActive('jump'))); i++) {
  await pg.mouse.click(446, 254);
  await pg.waitForFunction(() => !window.__cosmoGame.scene.isActive('jump'), null, { timeout: 500, polling: 50 }).catch(() => undefined);
}
check(!(await pg.evaluate(() => window.__cosmoGame.scene.isActive('jump'))), '«×» закрыл оверлей');
check((await snapshotRare()) === 3, '«×»: заряд остался');
const saved = await until(pg, '(s) => !s.core.hasUnsavedChanges()');
check(saved, 'сейв записан (нет несохранённых изменений)');
await pg.reload();
await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
await pg.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().jumpBarFull, null, { timeout: 8000, polling: 100 });
check((await snapshotRare()) === 3, 'после перезагрузки заряд на сектор 3 на месте');
await openOverlay();
await pg.waitForTimeout(300); // кнопка появляется синхронно с оверлеем; пауза только для кадра отрисовки
check(!(await rareVisible()), 'оверлей для того же сектора — без кнопки «Редкая находка»');

console.log('# Прилёт: тост и ★');
await installSpy();
await pg.mouse.click(270, 572); // «Купить и лететь»
check(await until(pg, '(s) => s.core.status().sector === 3 && !s.core.status().hyperjumping', 30000), 'прилёт в сектор 3');
const nearOk = await pg.waitForFunction(() => window.__spy.near.length >= 1, null, { timeout: windowMs + 5000, polling: 100 }).then(() => true, () => false);
const spy1 = await pg.evaluate(() => window.__spy);
check(nearOk && spy1.near[0] - spy1.completedAt <= windowMs + 1500, `★ награды появилась в пределах окна ${windowMs / 1000} с`, `${Math.round((spy1.near[0] ?? 0) - spy1.completedAt)} мс`);
check((await hudLog()).includes('Рядом редкая находка!'), 'тост «Рядом редкая находка!»', (await hudLog()).join(' | '));
const kind = await pg.evaluate(session((s) => s.core.catalog.byId(window.__spy.forced[0]?.speciesId)), null);
check(kind?.tier === 'rare' && kind?.sector === 3, '★ из собственного списка сектора 3', JSON.stringify(kind && { id: kind.id, tier: kind.tier, sector: kind.sector }));

console.log('# Упустил — прилетает снова');
const again = await pg.waitForFunction(() => window.__spy.near.length >= 2, null, { timeout: 90000, polling: 200 }).then(() => true, () => false);
check(again, 'не тапали: улетела, следующий спавн снова ★ награды (второй тост)');
const spy2 = await pg.evaluate(() => window.__spy);
check(spy2.forced.length === spy2.near.length && (await hudLog()).filter((x) => x === 'Рядом редкая находка!').length === spy2.near.length, 'один тост на каждый спавн');
check((await snapshotRare()) === 3, 'заряд всё ещё на месте');

console.log('# Поймал — карточка');
// на месте ★ может лежать другое тело (ближайшее берёт тап): тапаем, пока не лопнет именно ★ награды
let popped = null;
let target = null;
for (let i = 0; i < 60 && popped === null; i++) {
  const res = await pg.evaluate(
    session((s) => {
      const spy = window.__spy.forced.at(-1);
      const f = s.core.frames().find((fr) => fr.id === spy.id);
      if (!f) return { target: spy, popped: null };
      const ev = s.run((c) => c.tap(f.x, f.y));
      const hit = ev.filter((e) => e.type === 'BodyPopped').map((e) => ({ id: e.speciesId, isNewCard: e.isNewCard }));
      return { target: spy, popped: hit.find((h) => h.id === spy.speciesId) ? hit : null };
    }),
  );
  target = res.target;
  popped = res.popped;
  if (popped === null) await pg.waitForTimeout(100);
}
check(popped?.[0]?.id === target.speciesId && popped[0].isNewCard, 'тап по ★ → новая карточка', JSON.stringify(popped));
check((await snapshotRare()) === null, 'заряд снят');
const nearBefore = await pg.evaluate(() => window.__spy.near.length);
await pg.evaluate(session((s) => s.run((c) => c.travelToSector(2))));
check(await until(pg, '(s) => s.core.status().sector === 2 && !s.core.status().hyperjumping', 30000), 'перелёт в сектор 2');
await pg.evaluate(session((s) => s.run((c) => c.travelToSector(3))));
check(await until(pg, '(s) => s.core.status().sector === 3 && !s.core.status().hyperjumping', 30000), 'возврат в сектор 3');
const late = await pg.waitForFunction((n) => window.__spy.near.length > n, nearBefore, { timeout: windowMs + 2000, polling: 200 }).then(() => true, () => false);
check(!late, 'при следующем прилёте тоста «Рядом редкая находка!» нет');

console.log('# Звук: граф обработки');
const au = await pg.evaluate(() => window.__cosmoAudio.debug());
const f = config.audio.musicFilter;
const l = config.audio.limiter;
const near6 = (a, b) => Math.abs(a - b) < 1e-4;
check(au.graph !== null, 'граф обработки создан');
check(au.graph?.highpass.type === 'highpass' && near6(au.graph.highpass.frequency, f.highpassHz) && near6(au.graph.highpass.q, Math.SQRT1_2), `high-pass ${f.highpassHz} Гц, Q 0,707`, JSON.stringify(au.graph?.highpass));
check(au.graph?.lowShelf.type === 'lowshelf' && near6(au.graph.lowShelf.frequency, f.lowShelfHz) && near6(au.graph.lowShelf.gainDb, f.lowShelfGainDb), `low-shelf ${f.lowShelfHz} Гц, ${f.lowShelfGainDb} дБ`, JSON.stringify(au.graph?.lowShelf));
check(au.graph && near6(au.graph.limiter.thresholdDb, l.thresholdDb) && near6(au.graph.limiter.kneeDb, l.kneeDb) && near6(au.graph.limiter.ratio, l.ratio) && near6(au.graph.limiter.attackSec, l.attackMs / 1000) && near6(au.graph.limiter.releaseSec, l.releaseMs / 1000), 'лимитер с числами из config', JSON.stringify(au.graph?.limiter));
await pg.evaluate(session((s) => s.run((c) => c.toggleSound())));
const muted = await pg.waitForFunction(() => window.__cosmoAudio.debug().silent, null, { timeout: 5000, polling: 100 }).then(() => true, () => false);
await pg.evaluate(session((s) => s.run((c) => c.toggleSound())));
const unmuted = await pg.waitForFunction(() => !window.__cosmoAudio.debug().silent, null, { timeout: 5000, polling: 100 }).then(() => true, () => false);
check(muted && unmuted, 'кнопка звука глушит и возвращает звук как раньше');

check(errors.length === 0, 'ни одной ошибки в консоли', errors.join(' | '));
await browser.close();
await server.close();
process.exit(failed > 0 ? 1 : 0);
