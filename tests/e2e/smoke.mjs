// E2E-проверка ввода и подсказок Ф4 и экранов Ф5 (атлас, «Темы», музыка) в браузере (dev-сервер Vite + Chromium из Playwright).
// Разовая проверка для отчёта, в npm run check не входит. Запуск: node tests/e2e/smoke.mjs
// Игра доступна как window.__cosmoGame только в dev-сборке. Печатает ✓/✗ по пунктам, код выхода 1 при ✗.
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

// Окно 540×960 при DPR 1: логические px зоны совпадают с CSS px страницы.
const state = () =>
  page.evaluate(() => {
    const g = window.__cosmoGame;
    const c = g.scene.getScene('game').deps.session.core;
    return {
      status: c.status(),
      frames: c.frames(),
      tapCalls: window.__tapCalls ?? 0,
      paused: g.scene.isPaused('game'),
      pauseActive: g.scene.isActive('pause'),
    };
  });

try {
  await page.goto('http://localhost:5198/?lang=ru');
  await page.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await page.waitForTimeout(500);

  // счётчик вызовов core.tap
  await page.evaluate(() => {
    const c = window.__cosmoGame.scene.getScene('game').deps.session.core;
    const tap = c.tap.bind(c);
    window.__tapCalls = 0;
    c.tap = (x, y) => {
      window.__tapCalls += 1;
      return tap(x, y);
    };
  });

  let s = await state();
  const first = s.frames[0];
  check(s.frames.length === 1 && Math.round(first.x) === 270 && Math.round(first.y) === 480, 'первое тело — по центру (onboarding.firstBody)', JSON.stringify(first && { x: first.x, y: first.y }));
  check(s.status.flags.tapHint === false, 'tapHint не поставлен при показе');
  const hint = await page.evaluate(() => window.__cosmoGame.scene.getScene('hud').hint.group.visible);
  check(hint, 'палец и «Тапни» видны');

  // тап по кнопкам HUD (звук, сверхновая) не доходит до core.tap
  for (const [, x, y] of [
    ['звук', 478, 56],
    ['сверхновая', 270, 850],
  ]) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(80);
  }
  s = await state();
  check(s.tapCalls === 0, 'тап по кнопкам HUD (звук, сверхновая) не доходит до core.tap', `вызовов ${s.tapCalls}`);
  check(s.status.sound === false, 'кнопка «Звук» переключила звук');
  await page.mouse.click(478, 56);
  await page.waitForTimeout(80);

  // пауза → «Продолжить» → сразу тап по телу не проходит (InputGuard), через guardMs — проходит
  await page.mouse.click(62, 56);
  await page.waitForTimeout(150);
  s = await state();
  check(s.paused && s.pauseActive, 'пауза: сцена игры стоит, экран паузы открыт');
  const before = await page.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.frames()[0]);
  await page.waitForTimeout(500);
  const during = await page.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.frames()[0]);
  check(JSON.stringify(before) === JSON.stringify(during), 'на паузе ядро не тикает');
  await page.mouse.click(270, 480);
  await page.waitForTimeout(50);
  s = await state();
  check(s.tapCalls === 0, 'тап сквозь паузу не доходит до тела');
  await page.mouse.click(270, 480); // «Продолжить» на y=480
  await page.mouse.click(270, 480); // тот же палец сразу по телу под кнопкой
  await page.waitForTimeout(50);
  s = await state();
  check(!s.paused && !s.pauseActive, '«Продолжить» закрыла паузу');
  check(s.status.cards === 0, 'после «Продолжить» случайный тап в пределах input.guardMs не лопает тело', `карточек ${s.status.cards}`);
  await page.waitForTimeout(400);
  await page.mouse.click(270, 480);
  await page.waitForTimeout(100);
  s = await state();
  check(s.status.cards === 1 && s.status.flags.tapHint === true, 'тап после guardMs лопает тело; tapHint ставится при первом лопании');
  const hud = await page.evaluate(() => {
    const h = window.__cosmoGame.scene.getScene('hud');
    return { atlas: h.atlasGroup.container.visible, atlasText: h.atlasText.object.text, toast: h.toastText.object.visible, toastText: h.toastText.object.text, hint: h.hint.group.visible };
  });
  check(hud.atlas && hud.atlasText === '1/50', 'кнопка «Атлас» появилась с «1/50»', hud.atlasText);
  check(hud.toast && hud.toastText.startsWith('Открытие'), 'тост «Открытие: …»', hud.toastText);
  check(!hud.hint, 'палец погас');

  // тост не мешает тапать: клик в зону тоста (y=258) доходит до core.tap
  const calls = (await state()).tapCalls;
  await page.mouse.click(400, 258);
  await page.waitForTimeout(50);
  check((await state()).tapCalls === calls + 1, 'тост не интерактивен: тап под ним доходит до core.tap');

  // 5 лопаний → jumpHint (пульс полоски и чипа)
  const deadline = Date.now() + 20000;
  while ((await state()).status.jumpProgress < 5 && Date.now() < deadline) {
    const f = (await state()).frames.find((fr) => fr.z > 0.5);
    if (f) await page.mouse.click(f.x, f.y);
    await page.waitForTimeout(120);
  }
  s = await state();
  check(s.status.flags.jumpHint === true, 'после 5 лопаний jumpHint показан', `полоска ${s.status.jumpProgress}`);
  const pulsing = await page.evaluate(() => {
    const h = window.__cosmoGame.scene.getScene('hud');
    return [h.pulses.jumpBar.container.scale, h.pulses.sectorChip.container.scale];
  });
  check(pulsing.some((x) => x > 1.001), 'полоска и чип пульсируют', pulsing.map((x) => x.toFixed(3)).join(', '));

  // скрытие вкладки → авто-пауза
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  s = await state();
  check(s.paused && s.pauseActive, 'скрытие вкладки ставит паузу');


  // ================= Ф5: атлас, «Темы», музыка =================
  await page.close(); // первая страница больше не нужна: фоновая вкладка отнимает CPU у headless-замеров ниже
  const logs = [];
  const open = async (query) => {
    const pg = await browser.newPage({ viewport: { width: W, height: H } });
    pg.on('pageerror', (e) => errors.push(e.message));
    pg.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
      if (m.type() === 'info') logs.push(m.text());
    });
    await pg.goto(`http://localhost:5198/?lang=ru&${query}`);
    await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
    await pg.waitForTimeout(600);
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
  };
  const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
  const scene = (pg, key, fn) => pg.evaluate(`(() => { const s = window.__cosmoGame.scene.getScene('${key}'); return (${fn})(s); })()`);

  // --- первое открытие: строка цели, пульс гаснет, NEW исчезает после просмотра ---
  const a = await open('');
  await a.mouse.click(270, 480); // первое тело (после guard нет: старт без паузы)
  await a.waitForTimeout(300);
  check(await core(a, (c) => c.status().cards === 1), 'Ф5: первая карточка открыта');
  const pulse = await scene(a, 'hud', (h) => h.atlasGroup.container.visible);
  check(pulse, 'Ф5: кнопка «Атлас» видна после первой карточки');
  await a.waitForTimeout(200);
  await a.mouse.click(100, 850);
  await a.waitForTimeout(600);
  const opened = await a.evaluate(() => {
    const g = window.__cosmoGame;
    return { atlas: g.scene.isActive('atlas'), gamePaused: g.scene.isPaused('game'), hudVisible: g.scene.getScene('hud').sys.settings.visible };
  });
  check(opened.atlas && opened.gamePaused && !opened.hudVisible, 'Ф5: атлас открылся поверх, игра на паузе, HUD спрятан', JSON.stringify(opened));
  const goal = await scene(a, 'atlas', (s) => s.chrome.goal.object.text);
  check(goal.startsWith('Цель'), 'Ф5: при первом открытии видна строка цели', goal);
  check((await scene(a, 'hud', (h) => h.pulses.atlas.container.scale)) === 1, 'Ф5: пульс «Атласа» остановлен');
  check(await scene(a, 'atlas', (s) => s.newIds.size === 1), 'Ф5: у новой карточки бейдж NEW');
  await a.waitForTimeout(2800);
  check(await core(a, (c) => c.unseenIds().length === 0), 'Ф5: после просмотра NEW погас, ядро получило markCardSeen');
  const interBefore = logs.filter((l) => l.includes('[ads] interstitial')).length;
  const soundBefore = await core(a, (c) => c.status().sound);
  await a.mouse.click(478, 56); // «×» стоит на месте кнопки звука
  await a.waitForTimeout(700);
  check(!(await a.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), 'Ф5: «×» закрыл атлас');
  check((await core(a, (c) => c.status().sound)) === soundBefore, 'Ф5: «×» атласа не переключил звук');
  check(logs.filter((l) => l.includes('[ads] interstitial')).length === interBefore, 'Ф5: до первого прыжка interstitial при закрытии атласа не зовётся');
  const reopen = await core(a, (c) => c.status().flags.atlasHint);
  check(reopen === true, 'Ф5: atlasHint стоит в сейве');
  await a.waitForTimeout(400);
  await a.mouse.click(100, 850); // открыть снова: строка цели больше не показывается
  await a.waitForTimeout(600);
  await a.mouse.click(478, 56); // «×» и сразу тап по месту кнопки «Атлас»: InputGuard глушит
  await a.mouse.click(100, 850);
  await a.waitForTimeout(150);
  check(!(await a.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), 'Ф5: тап сразу после закрытия глушится InputGuard');
  await a.waitForTimeout(500);
  await a.mouse.click(100, 850);
  await a.waitForTimeout(600);
  check(await scene(a, 'atlas', (s) => s.chrome.goal.object.text === ''), 'Ф5: строка цели показывается один раз');
  await a.close();

  // --- фильтры, скролл, тап против перетаскивания, сектора, тема, трек ---
  const b = await open('sector=3&dust=4000&ads=ok');
  await b.mouse.click(100, 850);
  await b.waitForTimeout(600);
  const cardsN = await scene(b, 'atlas', (s) => s.cards.length);
  check(cardsN === 50, 'Ф5: «Все» — 50 карточек', String(cardsN));
  const rendered = await scene(b, 'atlas', (s) => s.active.size);
  check(rendered <= 15, 'Ф5: рисуются только видимые ряды', `объектов карточек: ${rendered}`);
  await b.mouse.move(270, 600);
  await b.mouse.wheel(0, 700);
  await b.waitForTimeout(300);
  const off = await scene(b, 'atlas', (s) => s.cardsScroll.offset);
  check(off > 0, 'Ф5: колесо мыши прокручивает', String(off));
  await b.mouse.click(470, 214); // чип «планета» (ряд 1, 4-й)
  await b.waitForTimeout(300);
  const filtered = await scene(b, 'atlas', (s) => ({ f: s.filter, n: s.cards.length, off: s.cardsScroll.offset }));
  check(filtered.f === 'planet' && filtered.n === 15 && filtered.off === 0, 'Ф5: чип фильтрует и прокручивает вверх', JSON.stringify(filtered));
  await b.mouse.click(120, 214); // «Все»
  await b.waitForTimeout(200);
  // свайп 100 px: прокручивает; короткое движение — тап, не прокручивает
  await b.mouse.move(270, 700);
  await b.mouse.down();
  await b.mouse.move(270, 650, { steps: 5 });
  await b.mouse.move(270, 600, { steps: 5 });
  await b.waitForTimeout(250);
  await b.mouse.up();
  await b.waitForTimeout(200);
  const swiped = await scene(b, 'atlas', (s) => s.cardsScroll.offset);
  check(swiped >= 60, 'Ф5: свайп прокручивает (после порога 12 px контент идёт за пальцем)', String(swiped));
  const offBefore = await scene(b, 'atlas', (s) => s.cardsScroll.offset);
  await b.mouse.move(270, 700);
  await b.mouse.down();
  await b.mouse.move(270, 695, { steps: 3 });
  await b.mouse.up();
  await b.waitForTimeout(150);
  check((await scene(b, 'atlas', (s) => s.cardsScroll.offset)) === offBefore, 'Ф5: сдвиг меньше 12 px — тап, не перетаскивание');
  check((await b.evaluate(() => window.__tapCalls)) === 0, 'Ф5: свайп и тапы в атласе не доходят до core.tap (тела не лопаются)');

  // сектора: «Купить» у сектора 4 (1500), пыль списана, закрытие без рекламы → прыжок
  await b.mouse.click(396, 144);
  await b.waitForTimeout(400);
  await b.mouse.click(423, 686); // строка 4: y = 188 + 3·144 + 38 .. 94
  await b.waitForTimeout(200);
  const bought = await core(b, (c) => ({ dust: c.status().dust, max: c.status().maxSector }));
  check(bought.dust === 2500 && bought.max === 4, 'Ф5: покупка сектора списала пыль и открыла сектор', JSON.stringify(bought));
  const inter1 = logs.filter((l) => l.includes('[ads] interstitial')).length;
  await b.mouse.click(478, 56);
  await b.waitForTimeout(500);
  check(await core(b, (c) => c.status().hyperjumping), 'Ф5: закрытие атласа после покупки запустило переход (JumpStarted purchase)');
  check(logs.filter((l) => l.includes('[ads] interstitial')).length === inter1, 'Ф5: покупочный прыжок без рекламы');
  await b.waitForTimeout(1800);
  check(await core(b, (c) => c.status().sector === 4), 'Ф5: сектор сменился после перехода');

  // «Темы»: купить тему, применить, без перезапуска сцены
  await b.evaluate(() => { window.__gameSceneRef = window.__cosmoGame.scene.getScene('game'); });
  await b.waitForTimeout(300);
  await b.mouse.click(440, 850);
  await b.waitForTimeout(600);
  check(await b.evaluate(() => window.__cosmoGame.scene.isActive('themes')), 'Ф5: экран «Темы» открылся');
  const hits = await scene(b, 'themes', (s) => s.themeWidgets[2].hits().length);
  check(hits === 2, 'Ф5: с ?ads=ok у закрытой темы есть кнопка rewarded', String(hits));
  await b.mouse.click(144, 760); // «Аврора» (300)
  await b.waitForTimeout(300);
  const th = await core(b, (c) => ({ theme: c.status().theme, dust: c.status().dust }));
  check(th.theme === 'aurora' && th.dust === 2200, 'Ф5: покупка темы списала пыль и применила её', JSON.stringify(th));
  await b.mouse.click(396, 380); // «Закат» (бесплатная, выбрать)
  await b.waitForTimeout(300);
  check((await core(b, (c) => c.status().theme)) === 'sunset', 'Ф5: выбор открытой темы');
  // rewarded: «Лиловый дым» (плитка 4, кнопка «Реклама»)
  await b.mouse.click(396, 652);
  await b.waitForTimeout(900);
  check(await core(b, (c) => c.themeItems().find((i) => i.id === 'lilac-smoke').owned), 'Ф5: rewarded «Открыть» за рекламу (?ads=ok) открыл тему');
  // музыка
  await b.mouse.click(396, 144);
  await b.waitForTimeout(400);
  await b.mouse.click(440, 380); // цена 500 у второго трека
  await b.waitForTimeout(300);
  check((await core(b, (c) => c.status().track)) === 'space-echo', 'Ф5: покупка трека выбрала его');
  const music = await core(b, (c) => c.snapshot().music);
  check(music && music.owned.includes('space-echo') && music.current === 'space-echo', 'Ф5: поле music в сейве');
  await b.mouse.click(200, 240); // тап по строке купленного первого трека
  await b.waitForTimeout(300);
  check((await core(b, (c) => c.status().track)) === 'calm-ambient', 'Ф5: тап по строке купленного трека выбирает его');
  await b.mouse.click(200, 560); // тап по строке закрытого трека (не по кнопке): превью-заглушка
  await b.waitForTimeout(200);
  check(logs.some((l) => l.includes('[audio] preview')), 'Ф5: превью — заглушка пишет в консоль');
  const soundB = await core(b, (c) => c.status().sound);
  await b.mouse.click(478, 56);
  await b.waitForTimeout(600);
  check(!(await b.evaluate(() => window.__cosmoGame.scene.isActive('themes'))), 'Ф5: «×» закрыл «Темы»');
  check((await core(b, (c) => c.status().sound)) === soundB, 'Ф5: «×» «Тем» не переключил звук');
  await b.waitForTimeout(800);
  const bg = await b.evaluate(() => {
    const g = window.__cosmoGame.scene.getScene('game');
    return { same: g === window.__gameSceneRef, id: g.background.currentId, incoming: g.background.incoming.visible };
  });
  check(bg.same && bg.id === 'lilac-smoke' && !bg.incoming, 'Ф5: фон сменён кроссфейдом без перезапуска сцены', JSON.stringify(bg));
  await b.close();

  // --- без ?ads=ok кнопки rewarded скрыты ---
  const c0 = await open('sector=2&dust=100');
  await c0.mouse.click(440, 850);
  await c0.waitForTimeout(600);
  check((await scene(c0, 'themes', (s) => s.themeWidgets[2].hits().length)) === 1, 'Ф5: без ?ads=ok rewarded у тем скрыт');
  await c0.close();

  // --- зона полоски «до прыжка» включается только при полной полоске ---
  const d = await open('sector=2&dust=0');
  const zone = await scene(d, 'hud', (h) => h.zones.get('jumpBar').input.enabled);
  check(zone === false, 'Ф5: зона полоски выключена, пока полоска не полная');
  await d.close();

  check(errors.length === 0, 'ошибок в консоли нет', errors.join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
