// E2E-проверка ввода и подсказок Ф4, экранов Ф5 (атлас, «Темы», музыка) и Ф6 (оверлей прыжка, гиперпрыжок,
// покупка сектора по варианту B, сверхновая, ×2, «Редкая находка», перчатка-подсказка) и Ф6б (траектории по типам, блуждающая V) в браузере (dev-сервер Vite + Chromium из Playwright).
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

  // тап по кнопке HUD (звук) не доходит до core.tap (сверхновая без ?ads=ok скрыта: тап там — обычный тап по игре, Ф6)
  for (const [, x, y] of [['звук', 478, 56]]) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(80);
  }
  s = await state();
  check(s.tapCalls === 0, 'тап по кнопке HUD (звук) не доходит до core.tap', `вызовов ${s.tapCalls}`);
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
  await a.waitForTimeout(4500);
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
  const b = await open('sector=3&dust=4000&ads=ok&bar=30');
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

  // сектора (вариант B): «Купить» у сектора 4 (1500); закрытие «×» не прыгает и рекламы нет; «Поехали!» в строке → гиперпрыжок
  await b.mouse.click(396, 144);
  await b.waitForTimeout(400);
  await b.mouse.click(423, 686); // строка 4: y = 188 + 3·144 + 38 .. 94
  await b.waitForTimeout(200);
  const bought = await core(b, (c) => ({ dust: c.status().dust, max: c.status().maxSector }));
  check(bought.dust === 2500 && bought.max === 4, 'Ф5: покупка сектора списала пыль и открыла сектор', JSON.stringify(bought));
  check(await scene(b, 'atlas', (s) => s.sectorItems[3].goVisible()), 'Ф6: в строке купленного сектора кнопка «Поехали!»');
  const inter1 = logs.filter((l) => l.includes('[ads] interstitial')).length;
  await b.mouse.click(478, 56);
  await b.waitForTimeout(600);
  const afterClose = await core(b, (c) => ({ jump: c.status().hyperjumping, sector: c.status().sector }));
  check(!afterClose.jump && afterClose.sector === 3, 'Ф6: закрытие атласа после покупки не прыгает', JSON.stringify(afterClose));
  check(logs.filter((l) => l.includes('[ads] interstitial')).length === inter1, 'Ф6: закрытие атласа после покупки без [ads]');
  check(await core(b, (c) => c.sectorRows().find((r) => r.id === 4).fresh), 'Ф6: «Поехали!» остаётся после закрытия «×»');
  await b.waitForTimeout(400);
  await b.mouse.click(100, 850); // открыть атлас снова
  await b.waitForTimeout(600);
  await b.mouse.click(396, 144);
  await b.waitForTimeout(400);
  check(await scene(b, 'atlas', (s) => s.sectorItems[3].goVisible()), 'Ф6: в повторно открытом атласе кнопка «Поехали!» на месте');
  const pulsed = [];
  for (let i = 0; i < 12; i++) {
    pulsed.push(await scene(b, 'atlas', (s) => s.children.list.length && s.sectorsKit.layer.list.filter((o) => o.texture && o.texture.key.includes('btn:accent') && o.visible).map((o) => o.displayWidth)[0]));
    await b.waitForTimeout(80);
  }
  const pulseW = pulsed.filter((x) => typeof x === 'number');
  check(pulseW.length > 0 && Math.max(...pulseW) - Math.min(...pulseW) > 1, 'Ф6: кнопка «Поехали!» пульсирует', pulseW.map((x) => x.toFixed(1)).join(' '));
  await b.mouse.click(423, 686);
  await b.waitForTimeout(500);
  check(!(await b.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), 'Ф6: «Поехали!» закрыла атлас');
  check(await core(b, (c) => c.status().hyperjumping), 'Ф6: после «Поехали!» идёт гиперпрыжок (JumpStarted purchase)');
  check(logs.filter((l) => l.includes('[ads] interstitial')).length === inter1, 'Ф6: покупочный прыжок без [ads]');
  await b.waitForTimeout(1800);
  const arrived = await core(b, (c) => ({ sector: c.status().sector, bar: c.status().jumpProgress, first: c.status().flags.firstJump }));
  check(arrived.sector === 4 && arrived.bar === 30 && arrived.first === false, 'Ф6: прилёт в сектор 4, полоска не сброшена, firstJump не поставлен', JSON.stringify(arrived));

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


  // ================= Ф6: оверлей прыжка, гиперпрыжок, rewarded =================
  const popOne = async (pg) => {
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
  };
  const sampleHyper = (pg, ms) =>
    pg.evaluate(
      (ms) =>
        new Promise((resolve) => {
          const g = window.__cosmoGame;
          const game = g.scene.getScene('game');
          const hud = g.scene.getScene('hud');
          const out = [];
          const t0 = performance.now();
          const step = () => {
            const f = game.deps.session.hyperjumpFrame;
            out.push({ f: f && { ...f }, zoom: game.cameras.main.zoom / game.view.scale, hudFlash: hud.flash.visible ? hud.flash.alpha : 0, label: hud.arrival.object.visible ? hud.arrival.object.text : null, streaking: game.backdrop.streaking });
            if (performance.now() - t0 < ms) requestAnimationFrame(step);
            else resolve(out);
          };
          step();
        }),
      ms,
    );

  // --- перчатка-подсказка: одна текстура hand.svg, 96 px, кончик пальца в (x+18, y+30) от тела ---
  const h0 = await open('');
  const hand = await scene(h0, 'hud', (h) => {
    const img = h.hint.hand;
    return { key: img.texture.key, w: img.displayWidth, h: img.displayHeight, srcW: img.texture.getSourceImage().width, tipX: img.x + (40 * img.displayWidth) / 100, tipY: h.hint.handY + (10 * img.displayHeight) / 100, visible: h.hint.group.visible };
  });
  check(hand.key === 'icon:hand' && hand.w === 96 && hand.h === 96 && hand.srcW >= 96, 'Ф6: подсказка — текстура icon:hand (hand.svg) 96 px', JSON.stringify(hand));
  check(Math.abs(hand.tipX - 288) < 0.01 && Math.abs(hand.tipY - 510) < 0.01 && hand.visible, 'Ф6: кончик пальца в (x+18, y+30) от тела', `${hand.tipX}, ${hand.tipY}`);
  await h0.close();

  // --- полоска → оверлей → «×» → пульс → снова оверлей → «Поехали!» → [ads] interstitial jump → гиперпрыжок → новый сектор ---
  const j = await open('sector=2&bar=59');
  const spawnedBefore = await core(j, (c) => c.status().jumpProgress);
  check(spawnedBefore === 59, 'Ф6: стартовая полоска 59 (?bar)');
  await popOne(j);
  await j.waitForTimeout(100);
  await j.mouse.click(446, 254); // «×» сразу после открытия: палец, лопнувший тело, глушится InputGuard
  await j.waitForTimeout(100);
  check(await j.evaluate(() => window.__cosmoGame.scene.isActive('jump')), 'Ф6: «×» сразу после открытия оверлея глушится InputGuard');
  await j.waitForTimeout(400);
  const ov = await j.evaluate(() => {
    const g = window.__cosmoGame;
    const jump = g.scene.getScene('jump');
    return { active: g.scene.isActive('jump'), gamePaused: g.scene.isPaused('game'), full: g.scene.getScene('game').deps.session.core.status().jumpBarFull, rare: jump.rareVisible, texts: jump.texts.map((t) => t.object.text) };
  });
  check(ov.active && ov.gamePaused && ov.full, 'Ф6: полоска полная → оверлей прыжка, полёт стоит', JSON.stringify(ov));
  check(ov.texts.includes('Прыжок в сектор 1') && ov.texts.includes('Окраина') && ov.texts.includes('Поехали!'), 'Ф6: оверлей: заголовок, название сектора, «Поехали!»', ov.texts.join(' | '));
  check(!ov.rare, 'Ф6: без ?ads=ok «Редкая находка» скрыта');
  const frozen = await j.evaluate(() => JSON.stringify(window.__cosmoGame.scene.getScene('game').deps.session.core.frames()));
  await j.waitForTimeout(500);
  check(frozen === (await j.evaluate(() => JSON.stringify(window.__cosmoGame.scene.getScene('game').deps.session.core.frames()))), 'Ф6: на оверлее полёт стоит');
  await j.mouse.click(446, 254); // «×»
  await j.waitForTimeout(300);
  const closed = await j.evaluate(() => {
    const g = window.__cosmoGame;
    const st = g.scene.getScene('game').deps.session.core.status();
    return { active: g.scene.isActive('jump'), gamePaused: g.scene.isPaused('game'), open: st.jumpOverlayOpen, bar: st.jumpProgress, full: st.jumpBarFull };
  });
  check(!closed.active && !closed.gamePaused && !closed.open && closed.full && closed.bar === 60, 'Ф6: «×» закрыл оверлей, полёт идёт, полоска остаётся полной', JSON.stringify(closed));
  let maxPulse = 1;
  for (let i = 0; i < 14; i++) {
    maxPulse = Math.max(maxPulse, await scene(j, 'hud', (h) => h.pulses.jumpBar.container.scale));
    await j.waitForTimeout(80);
  }
  check(maxPulse > 1.02, 'Ф6: после «×» полоска пульсирует', maxPulse.toFixed(3));
  await j.waitForTimeout(400);
  await j.mouse.click(270, 124); // тап по полной полоске
  await j.waitForTimeout(500);
  check(await j.evaluate(() => window.__cosmoGame.scene.isActive('jump')), 'Ф6: тап по полной полоске снова открывает оверлей');
  check((await scene(j, 'hud', (h) => h.pulses.jumpBar.container.scale)) === 1, 'Ф6: при открытом оверлее пульс полоски остановлен');
  const interJ = logs.filter((l) => l.includes('[ads] interstitial jump')).length;
  await j.waitForTimeout(300);
  await j.mouse.click(270, 548); // «Поехали!»
  const hyper = await sampleHyper(j, 1900);
  check(logs.filter((l) => l.includes('[ads] interstitial jump')).length === interJ + 1, 'Ф6: «Поехали!» вызвала [ads] interstitial jump');
  const live = hyper.filter((x) => x.f);
  check(live.length > 20 && Math.abs(live.length) > 0, 'Ф6: гиперпрыжок идёт', `кадров ${live.length}`);
  const maxOf = (k) => Math.max(...live.map((x) => x.f[k]));
  check(maxOf('streakLength') > 13 && maxOf('speed') > 11, 'Ф6: штрихи звёзд вытянулись ×14, скорость ×12', `${maxOf('streakLength').toFixed(1)}, ${maxOf('speed').toFixed(1)}`);
  check(Math.abs(maxOf('glowAlpha') - 0.55) < 0.02 && maxOf('vignetteAlpha') <= 0.35 + 1e-6, 'Ф6: glow до .55, виньетка не выше .35');
  check(Math.max(...hyper.map((x) => x.zoom)) <= 1.06 + 1e-3 && Math.max(...hyper.map((x) => x.zoom)) > 1.04, 'Ф6: zoom камеры 1 → 1.06, не выше', Math.max(...hyper.map((x) => x.zoom)).toFixed(4));
  const flashes = hyper.map((x) => x.hudFlash);
  let rises = 0;
  flashes.forEach((v, i) => {
    if (v > 0 && (flashes[i - 1] ?? 0) === 0) rises += 1;
  });
  check(rises === 1 && Math.max(...flashes) <= 0.6 + 1e-6 && Math.max(...flashes) > 0.3, 'Ф6: белая вспышка одна, α не выше .6', `вспышек ${rises}, максимум ${Math.max(...flashes).toFixed(2)}`);
  check(hyper.some((x) => x.label === 'Сектор 1 · Окраина'), 'Ф6: надпись «Сектор 1 · Окраина»');
  check(hyper.some((x) => x.streaking) && !hyper[hyper.length - 1].streaking, 'Ф6: после прилёта звёзды снова точки');
  const landed = await core(j, (c) => ({ sector: c.status().sector, bar: c.status().jumpProgress, first: c.status().flags.firstJump, jumping: c.status().hyperjumping, frames: c.frames().length }));
  check(landed.sector === 1 && landed.bar === 0 && landed.first === true && !landed.jumping, 'Ф6: прилёт в новый сектор, полоска пуста, firstJump поставлен', JSON.stringify(landed));
  await j.close();

  // --- тапы и спавн стоят во время гиперпрыжка ---
  const k = await open('sector=2&bar=59');
  await popOne(k);
  await k.waitForTimeout(600);
  await k.mouse.click(270, 548);
  await k.waitForTimeout(500);
  const cardsK = await core(k, (c) => c.status().cards);
  const gameLive = await k.evaluate(() => !window.__cosmoGame.scene.isPaused('game'));
  await k.mouse.click(270, 480);
  await k.mouse.click(300, 520);
  await k.waitForTimeout(200);
  const duringHyper = await core(k, (c) => ({ cards: c.status().cards, jumping: c.status().hyperjumping, frames: c.frames().length }));
  check(gameLive && duringHyper.jumping && duringHyper.cards === cardsK && duringHyper.frames === 0, 'Ф6: во время гиперпрыжка тапы и спавн стоят', JSON.stringify(duringHyper));
  await k.close();

  // --- сверхновая, ×2, «Редкая находка» с ?ads=ok ---
  const r = await open('ads=ok&charge=100');
  const hudR = await scene(r, 'hud', (h) => ({ vis: h.supernovaGroup.container.visible, zone: h.zones.get('supernova').input.enabled, full: h.hud.rewarded.supernovaReady, doubleVisible: h.double.image.visible, doubleText: h.doubleText.object.text, doubleZone: h.zones.get('double').input.enabled }));
  check(hudR.vis && hudR.zone && hudR.full, 'Ф6: с ?ads=ok и полным зарядом кнопка сверхновой видна и готова', JSON.stringify(hudR));
  check(hudR.doubleVisible && hudR.doubleText === 'Реклама ×2' && hudR.doubleZone, 'Ф6: кнопка «Реклама ×2» видна', hudR.doubleText);
  let maxSn = 1;
  for (let i = 0; i < 12; i++) {
    maxSn = Math.max(maxSn, await scene(r, 'hud', (h) => h.supernovaGroup.container.scale));
    await r.waitForTimeout(80);
  }
  check(maxSn > 1.03, 'Ф6: полная сверхновая пульсирует', maxSn.toFixed(3));
  // ×2 первым делом: таймер и игровое время
  const interR = logs.filter((l) => l.includes('[ads] rewarded')).length;
  await r.mouse.click(428, 190);
  await r.waitForTimeout(150);
  check(await r.evaluate(() => window.__cosmoGame.scene.isPaused('game')), 'Ф6: на время rewarded игра на паузе');
  await r.waitForTimeout(700);
  const dd = await core(r, (c) => c.status().doubleDust);
  check(dd.active && dd.remainingMs > 170_000 && logs.filter((l) => l.includes('[ads] rewarded')).length === interR + 1, 'Ф6: «Реклама ×2» → rewarded watched → ×2 на 3 мин', JSON.stringify(dd));
  const hudDd = await scene(r, 'hud', (h) => ({ text: h.doubleText.object.text, offer: h.hud.rewarded.doubleOffer, zone: h.zones.get('double').input.enabled }));
  check(/^×2 [23]:\d\d$/.test(hudDd.text) && !hudDd.offer && !hudDd.zone, 'Ф6: активная таблетка «×2 m:ss», кнопка предложения погашена', hudDd.text);
  const rem1 = await core(r, (c) => c.status().doubleDust.remainingMs);
  await r.waitForTimeout(500);
  await r.mouse.click(62, 56); // пауза
  await r.waitForTimeout(300);
  const rem2 = await core(r, (c) => c.status().doubleDust.remainingMs);
  await r.waitForTimeout(1200);
  const rem3 = await core(r, (c) => c.status().doubleDust.remainingMs);
  check(rem2 < rem1 && rem3 === rem2, 'Ф6: таймер ×2 идёт в игре и стоит на паузе', `${rem1} → ${rem2} → ${rem3}`);
  await r.mouse.click(270, 480); // «Продолжить»
  await r.waitForTimeout(600);
  // сверхновая: ждём тела, жмём
  const waitBodies = async (n) => {
    for (let i = 0; i < 120; i++) {
      if ((await core(r, (c) => c.frames().length)) >= n) return;
      await r.waitForTimeout(100);
    }
  };
  await waitBodies(3);
  const beforeSn = await core(r, (c) => ({ dust: c.status().dust, cards: c.status().cards, bodies: c.frames().length }));
  await r.mouse.click(270, 850);
  let maxParticles = 0;
  let sawWave = false;
  for (let i = 0; i < 60; i++) {
    const st = await r.evaluate(() => {
      const g = window.__cosmoGame;
      return { wave: g.scene.getScene('game').deps.session.core.status().waveActive, particles: g.scene.getScene('game').fx.particlesInUse, bodies: g.scene.getScene('game').deps.session.core.frames().length };
    });
    sawWave = sawWave || st.wave;
    maxParticles = Math.max(maxParticles, st.particles);
    await r.waitForTimeout(40);
  }
  const afterSn = await core(r, (c) => ({ dust: c.status().dust, cards: c.status().cards, charge: c.status().charge, bodies: c.frames().length }));
  check(sawWave && afterSn.charge < 100 && afterSn.dust > beforeSn.dust, 'Ф6: сверхновая: rewarded watched → волна, заряд сброшен, пыль выросла', JSON.stringify({ beforeSn, afterSn }));
  check(maxParticles > 0 && maxParticles <= 300, 'Ф6: FX волны сверхновой в пуле ≤ 300', String(maxParticles));
  const snAfter = await scene(r, 'hud', (h) => ({ vis: h.supernovaGroup.container.visible, zone: h.zones.get('supernova').input.enabled }));
  check(snAfter.vis && !snAfter.zone, 'Ф6: после волны кольцо видно, кнопка неактивна (заряд пуст)');
  await r.close();

  // --- без ?ads=ok: сверхновая, ×2 и «Редкая находка» скрыты ---
  const n = await open('charge=100');
  const hudN = await scene(n, 'hud', (h) => ({ vis: h.supernovaGroup.container.visible, zone: h.zones.get('supernova').input.enabled, doubleVisible: h.double.image.visible, doubleText: h.doubleText.object.visible, doubleZone: h.zones.get('double').input.enabled }));
  check(!hudN.vis && !hudN.zone && !hudN.doubleVisible && !hudN.doubleText && !hudN.doubleZone, 'Ф6: без ?ads=ok сверхновая (с кольцом) и «×2» скрыты, зон нет', JSON.stringify(hudN));
  const rewardedLogsN = logs.length;
  await n.mouse.click(270, 850);
  await n.mouse.click(428, 190);
  await n.waitForTimeout(300);
  check((await core(n, (c) => c.status().charge)) === 100 && logs.slice(rewardedLogsN).every((l) => !l.includes('rewarded')), 'Ф6: клики по скрытым кнопкам ничего не делают');
  await n.close();

  // --- «Редкая находка»: ★ первым спавном в целевом секторе ---
  const rf = await open('ads=ok');
  await rf.evaluate(() => {
    const s = window.__cosmoGame.scene.getScene('game').deps.session;
    s.run((c) => c.load(JSON.stringify({ v: 1, sectors: [1, 2], sector: 1, jumpProgress: 59, species: { 'planet-rock': 1 }, flags: { tapHint: true, atlasHint: true, jumpHint: true } })));
    window.__spawns = [];
    s.subscribe((events) => {
      for (const e of events) {
        if (e.type === 'JumpCompleted') window.__landed = true;
        if (e.type === 'BodySpawned' && window.__landed) window.__spawns.push(e.body.speciesId);
        if (e.type === 'RareFindArmed') window.__armed = e.sector;
      }
    });
  });
  await popOne(rf);
  await rf.waitForTimeout(700);
  const offered = await scene(rf, 'jump', (s) => s.rareVisible);
  check(offered, 'Ф6: с ?ads=ok и ★ в целевом секторе на оверлее есть «Реклама: Редкая находка»');
  const rareTxt = await scene(rf, 'jump', (s) => s.texts.map((t) => t.object.text));
  check(rareTxt.includes('Реклама: Редкая находка') && rareTxt.includes('Прыжок в сектор 2'), 'Ф6: подписи оверлея: «Прыжок в сектор 2», «Реклама: Редкая находка»', rareTxt.join(' | '));
  await rf.mouse.click(270, 648);
  await rf.waitForTimeout(900);
  const armed = await rf.evaluate(() => window.__armed);
  check(armed === 2 && !(await scene(rf, 'jump', (s) => s.rareVisible)) && (await rf.evaluate(() => window.__cosmoGame.scene.isActive('jump'))), 'Ф6: rewarded watched → RareFindArmed(2), кнопка погашена, оверлей открыт', String(armed));
  await rf.mouse.click(270, 548);
  await rf.waitForTimeout(2200);
  for (let i = 0; i < 80; i++) {
    if ((await rf.evaluate(() => window.__spawns.length)) > 0) break;
    await rf.waitForTimeout(150);
  }
  const firstSpawn = await rf.evaluate(() => {
    const c = window.__cosmoGame.scene.getScene('game').deps.session.core;
    const id = window.__spawns[0];
    const sp = c.catalog.byId(id);
    return { id, tier: sp?.tier, sector: sp?.sector, landedSector: c.status().sector };
  });
  check(firstSpawn.landedSector === 2 && firstSpawn.tier === 'rare' && firstSpawn.sector === 2, 'Ф6: после прыжка первым спавном приходит ★ сектора 2', JSON.stringify(firstSpawn));
  await rf.close();

  // Ф6б: траектории по типам. На ?sector=5 за 20 с на экране были тела всех четырёх траекторий;
  // тап по летящей сбоку комете её лопает; боковые тела не заходят в y < 300 и y > 690; V блуждает и на паузе стоит.
  const tp = await browser.newPage({ viewport: { width: W, height: H } });
  tp.on('pageerror', (e) => errors.push(e.message));
  await tp.goto('http://localhost:5198/?sector=5&dust=0');
  await tp.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await tp.waitForTimeout(500);
  const seen = new Set();
  let lateralOut = 0;
  let cometTap = null;
  const v0 = await tp.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.vanish());
  let vMoved = 0;
  for (let i = 0; i < 600 && !(seen.size === 4 && cometTap); i++) {
    const snap = await tp.evaluate(() => {
      const c = window.__cosmoGame.scene.getScene('game').deps.session.core;
      const frames = c.frames();
      const specs = c.bodySpecs();
      return { v: c.vanish(), bodies: specs.map((sp, k) => ({ id: sp.id, kind: sp.kind, pattern: sp.path.pattern, f: frames[k] })) };
    });
    vMoved = Math.max(vMoved, Math.hypot(snap.v.x - v0.x, snap.v.y - v0.y));
    for (const b of snap.bodies) {
      if (b.f.alpha > 0.5) seen.add(b.pattern);
      if (b.pattern === 'flyby' || b.pattern === 'drift') if (b.f.y < 300 - 1 || b.f.y > 690 + 1) lateralOut += 1;
      if (!cometTap && b.pattern === 'flyby' && b.f.u > 0.3 && b.f.u < 0.6 && b.f.x > 40 && b.f.x < 500) {
        await tp.mouse.click(b.f.x, b.f.y);
        cometTap = b.id;
      }
    }
    await tp.waitForTimeout(100);
  }
  check(seen.size === 4, 'Ф6б: на ?sector=5 за ≤ 60 с были тела всех четырёх траекторий', [...seen].join(','));
  check(lateralOut === 0, 'Ф6б: flyby и drift не заходят в y < 300 и y > 690');
  await tp.waitForTimeout(100);
  const stillThere = cometTap === null ? true : await tp.evaluate((id) => window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((sp) => sp.id === id), cometTap);
  check(cometTap !== null && !stillThere, 'Ф6б: тап по летящей сбоку комете её лопает', String(cometTap));
  check(vMoved > 5, 'Ф6б: точка схода V блуждает', `${vMoved.toFixed(1)} px`);
  await tp.evaluate(() => window.__cosmoGame.scene.pause('game'));
  const vp1 = await tp.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.vanish());
  await tp.waitForTimeout(600);
  const vp2 = await tp.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.vanish());
  check(vp1.x === vp2.x && vp1.y === vp2.y, 'Ф6б: на паузе V стоит');
  await tp.close();

  // Ф7: тела рисуются текстурами из SVG («вид:палитра»), плейсхолдеров нет; стартовый набор собран до игры;
  // гиперпрыжок с прогревом не даёт провала кадров > 100 мс.
  const tx = await browser.newPage({ viewport: { width: W, height: H } });
  tx.on('pageerror', (e) => errors.push(e.message));
  await tx.goto('http://localhost:5198/?sector=5&dust=0');
  await tx.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  const bad = new Set();
  const used = new Set();
  for (let i = 0; i < 100; i++) {
    const snap = await tx.evaluate(() => {
      const g = window.__cosmoGame;
      const layer = g.scene.getScene('game').bodies;
      const keys = [...layer.views.values()].map((v) => ({ key: v.image.texture.key, textured: v.textured, species: v.species.id, visible: v.image.visible }));
      return { keys, placeholders: g.textures.getTextureKeys().filter((k) => k.startsWith('ph:') || k.startsWith('fx-') && k !== 'fx-vignette') };
    });
    for (const k of snap.placeholders) bad.add(k);
    for (const b of snap.keys) {
      if (b.textured) used.add(b.key);
      if (b.textured && !/^[a-z-]+:[01]$/.test(b.key)) bad.add(b.key);
      if (b.textured && !b.key.startsWith(b.species + ':')) bad.add(`${b.species}≠${b.key}`);
    }
    await tx.waitForTimeout(200);
  }
  check(bad.size === 0 && used.size >= 6, 'Ф7: на ?sector=5 тела на текстурах «вид:палитра», плейсхолдеров нет', `использовано ${used.size} текстур; плохие: ${[...bad].join(',')}`);
  const stats = await tx.evaluate(() => ({ ...window.__cosmoStore.stats(), pending: window.__cosmoStore.pending }));
  check(stats.pending === 0 && stats.count >= 133, 'Ф7: пул сектора 5 догружен фоном, очередь пуста', JSON.stringify(stats));
  await tx.close();

  const hj = await browser.newPage({ viewport: { width: W, height: H } });
  hj.on('pageerror', (e) => errors.push(e.message));
  await hj.goto('http://localhost:5198/?dust=500');
  await hj.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await hj.waitForTimeout(800);
  const texBefore = await hj.evaluate(() => window.__cosmoStore.stats().count);
  const jumpMetrics = await hj.evaluate(
    () =>
      new Promise((resolve) => {
        const session = window.__cosmoGame.scene.getScene('game').deps.session;
        session.run((c) => c.buySector(2));
        session.run((c) => c.flyToBoughtSector());
        let last = performance.now();
        let worst = 0;
        const t0 = last;
        const step = () => {
          const now = performance.now();
          worst = Math.max(worst, now - last);
          last = now;
          if (now - t0 < 3000) requestAnimationFrame(step);
          else resolve({ worst, count: window.__cosmoStore.stats().count, jumping: session.core.status().hyperjumping });
        };
        requestAnimationFrame(step);
      }),
  );
  check(jumpMetrics.worst < 100, 'Ф7: гиперпрыжок с прогревом без провала кадров > 100 мс', `худший кадр ${jumpMetrics.worst.toFixed(1)} мс; текстур ${texBefore} → ${jumpMetrics.count}`);
  check(jumpMetrics.count > texBefore + 10, 'Ф7: на прыжке прогрет пул сектора 2', `${texBefore} → ${jumpMetrics.count}`);
  await hj.close();

  check(errors.length === 0, 'ошибок в консоли нет', errors.join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
