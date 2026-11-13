// E2E-проверка ввода и подсказок Ф4, экранов Ф5 (атлас, «Темы», музыка) и Ф6 (оверлей прыжка, гиперпрыжок,
// покупка сектора по варианту B, «Новый вид» (Ф10а, вместо сверхновой), ×2, «Редкая находка», перчатка-подсказка) и Ф6б (траектории по типам, блуждающая V) в браузере (dev-сервер Vite + Chromium из Playwright).
// Ф8: звук (контекст после первого тапа, причины тишины, 10 переключений трека, превью), спокойная фраза, тосты на экранах, двойная вспышка.
// Ф9: Playgama Bridge (initialize до игры, game_ready один раз, сейв переживает перезагрузку, пауза платформы, самобудка после рекламы, ?bridge=0, ноль обращений игры к Web Storage).
// Разовая проверка для отчёта, в npm run check не входит. Запуск: node tests/e2e/smoke.mjs
// Игра доступна как window.__cosmoGame только в dev-сборке. Печатает ✓/✗ по пунктам, код выхода 1 при ✗.
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const CALM_IDLE_MS = JSON.parse(readFileSync(new URL('../../config.json', import.meta.url), 'utf8')).calm.idleSec * 1000;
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

  // тап по кнопке HUD (звук) не доходит до core.tap («Новый вид» без ?ads=ok скрыт: тап там — обычный тап по игре, Ф6)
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
    return { atlas: h.atlasGroup.container.visible, atlasText: h.atlasText.object.text, toast: h.toasts.text.object.visible, toastText: h.toasts.text.object.text, hint: h.hint.group.visible };
  });
  check(hud.atlas && hud.atlasText === '1/73', 'кнопка «Атлас» появилась с «1/73»', hud.atlasText);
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
    await pg.goto(`http://localhost:5198/?${/lang=/.test(query) ? '' : 'lang=ru&'}${query}`);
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
  /** Ф16: полоска «лопания» полна только ниже рубежа (на рубеже она показывает пыль): открыть игру и переставить игрока в сектор 1. */
  const openBelow = async (query) => {
    const pg = await open(query);
    await pg.evaluate(() => {
      window.__cosmoGame.scene.getScene('game').deps.session.run((c) => c.load(JSON.stringify({ ...c.snapshot(), sector: 1 })));
    });
    await pg.waitForTimeout(200);
    return pg;
  };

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
  const interBefore = logs.filter((l) => l.includes('ads] interstitial')).length;
  const soundBefore = await core(a, (c) => c.status().sound);
  await a.mouse.click(478, 56); // «×» стоит на месте кнопки звука
  await a.waitForTimeout(700);
  check(!(await a.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), 'Ф5: «×» закрыл атлас');
  check((await core(a, (c) => c.status().sound)) === soundBefore, 'Ф5: «×» атласа не переключил звук');
  check(logs.filter((l) => l.includes('ads] interstitial')).length === interBefore, 'Ф5: до первого прыжка interstitial при закрытии атласа не зовётся');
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
  check(cardsN === 73, 'Ф5: «Все» — 73 карточки', String(cardsN));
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
  check(filtered.f === 'planet' && filtered.n === 20 && filtered.off === 0, 'Ф5: чип фильтрует и прокручивает вверх', JSON.stringify(filtered));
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
  await b.mouse.click(270, 144);
  await b.waitForTimeout(400);
  await b.mouse.click(355, 368); // область сектора 4 (карта галактики, Ф13) → плашка с «Купить»
  await b.waitForTimeout(500);
  await b.mouse.click(425, 866); // кнопка плашки
  await b.waitForTimeout(200);
  const bought = await core(b, (c) => ({ dust: c.status().dust, max: c.status().maxSector }));
  check(bought.dust === 2500 && bought.max === 4, 'Ф5: покупка сектора списала пыль и открыла сектор', JSON.stringify(bought));
  check((await scene(b, 'atlas', (s) => s.galaxy.debug.plate)).action === 'go', 'Ф6: на плашке купленного сектора кнопка «Поехали!»');
  const inter1 = logs.filter((l) => l.includes('ads] interstitial')).length;
  await b.mouse.click(478, 56);
  await b.waitForTimeout(600);
  const afterClose = await core(b, (c) => ({ jump: c.status().hyperjumping, sector: c.status().sector }));
  check(!afterClose.jump && afterClose.sector === 3, 'Ф6: закрытие атласа после покупки не прыгает', JSON.stringify(afterClose));
  check(logs.filter((l) => l.includes('ads] interstitial')).length === inter1, 'Ф6: закрытие атласа после покупки без [ads]');
  check(await core(b, (c) => c.sectorRows().find((r) => r.id === 4).fresh), 'Ф6: «Поехали!» остаётся после закрытия «×»');
  await b.waitForTimeout(400);
  await b.mouse.click(100, 850); // открыть атлас снова
  await b.waitForTimeout(600);
  await b.mouse.click(270, 144);
  await b.waitForTimeout(400);
  check((await scene(b, 'atlas', (s) => s.galaxy.debug.selected)) === null, 'Ф13: при открытии вкладки плашки нет');
  await b.mouse.click(355, 368);
  await b.waitForTimeout(500);
  check((await scene(b, 'atlas', (s) => s.galaxy.debug.plate)).action === 'go', 'Ф6: в повторно открытом атласе у купленного сектора «Поехали!» на месте');
  const pulsed = [];
  for (let i = 0; i < 12; i++) {
    pulsed.push(await scene(b, 'atlas', (s) => s.galaxy.debug.plate.goWidth));
    await b.waitForTimeout(80);
  }
  const pulseW = pulsed.filter((x) => typeof x === 'number');
  check(pulseW.length > 0 && Math.max(...pulseW) - Math.min(...pulseW) > 1, 'Ф6: кнопка «Поехали!» пульсирует', pulseW.map((x) => x.toFixed(1)).join(' '));
  await b.mouse.click(425, 866);
  await b.waitForTimeout(500);
  check(!(await b.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), 'Ф6: «Поехали!» закрыла атлас');
  check(await core(b, (c) => c.status().hyperjumping), 'Ф6: после «Поехали!» идёт гиперпрыжок (JumpStarted purchase)');
  check(logs.filter((l) => l.includes('ads] interstitial')).length === inter1, 'Ф6: покупочный прыжок без [ads]');
  await b.waitForTimeout(1800);
  const arrived = await core(b, (c) => ({ sector: c.status().sector, bar: c.status().jumpProgress, first: c.status().flags.firstJump }));
  check(arrived.sector === 4 && arrived.bar === 30 && arrived.first === false, 'Ф6: прилёт в сектор 4, полоска не сброшена, firstJump не поставлен', JSON.stringify(arrived));

  // «Темы»: купить тему, применить, без перезапуска сцены
  await b.evaluate(() => { window.__gameSceneRef = window.__cosmoGame.scene.getScene('game'); });
  await b.waitForTimeout(300);
  await b.mouse.click(440, 850);
  await b.waitForTimeout(600);
  check(await b.evaluate(() => window.__cosmoGame.scene.isActive('themes')), 'Ф5: экран «Темы» открылся');
  const hits = await scene(b, 'themes', (s) => s.tiles[2].hits().length);
  check(hits === 2, 'Ф5: с ?ads=ok у закрытой темы есть кнопка rewarded', String(hits));
  await b.mouse.click(144, 688); // «Аврора» (300): плитки идут сразу под шапкой (y 116), вкладок нет
  await b.waitForTimeout(300);
  const th = await core(b, (c) => ({ theme: c.status().theme, dust: c.status().dust }));
  check(th.theme === 'aurora' && th.dust === 2200, 'Ф5: покупка темы списала пыль и применила её', JSON.stringify(th));
  await b.mouse.click(396, 308); // «Закат» (бесплатная, выбрать)
  await b.waitForTimeout(300);
  check((await core(b, (c) => c.status().theme)) === 'sunset', 'Ф5: выбор открытой темы');
  // rewarded: «Лиловый дым» (плитка 4, кнопка «Реклама»)
  await b.mouse.click(396, 580);
  await b.waitForTimeout(900);
  check(await core(b, (c) => c.themeItems().find((i) => i.id === 'lilac-smoke').owned), 'Ф5: rewarded «Открыть» за рекламу (?ads=ok) открыл тему');
  check(await scene(b, 'themes', (s) => s.chrome.tabCount === 0), 'Ф14: на «Темах» вкладок нет');
  const soundB = await core(b, (c) => c.status().sound);
  await b.mouse.click(478, 56);
  await b.waitForTimeout(700);
  check(!(await b.evaluate(() => window.__cosmoGame.scene.isActive('themes'))), 'Ф5: «×» закрыл «Темы»');
  check((await core(b, (c) => c.status().sound)) === soundB, 'Ф5: «×» «Тем» не переключил звук');
  // музыка — третья вкладка атласа (Ф14)
  await b.waitForTimeout(400);
  await b.mouse.click(100, 850);
  await b.waitForTimeout(700);
  await b.mouse.click(438, 144);
  await b.waitForTimeout(500);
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
  check((await b.evaluate(() => window.__cosmoAudio.debug().preview.trackId)) !== null, 'Ф5/Ф8: тап по строке закрытого трека запускает превью');
  await b.mouse.click(478, 56);
  await b.waitForTimeout(700);
  check(!(await b.evaluate(() => window.__cosmoGame.scene.isActive('atlas'))), 'Ф14: «×» закрыл атлас с вкладки «Музыка»');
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
  check((await scene(c0, 'themes', (s) => s.tiles[2].hits().length)) === 1, 'Ф5: без ?ads=ok rewarded у тем скрыт');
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
  const j = await openBelow('sector=2&bar=59');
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
  check(ov.texts.includes('Прыжок в сектор «Туманность»') && ov.texts.includes('Поехали!'), 'Ф6/Ф12: оверлей без пыли: цель — рубеж (сектор 2), заголовок, название, «Поехали!»', ov.texts.join(' | '));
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
  let maxBlink = 0;
  for (let i = 0; i < 14; i++) {
    maxBlink = Math.max(maxBlink, await scene(j, 'hud', (h) => h.barFx.debug.overlayAlpha));
    await j.waitForTimeout(80);
  }
  check(maxBlink > 0.3, 'Ф6/Ф13: после «×» полная полоска мигает (вариант F), пульса scale нет', maxBlink.toFixed(3));
  check((await scene(j, 'hud', (h) => h.pulses.jumpBar.container.scale)) === 1, 'Ф13: у полной полоски scale не меняется');
  await j.waitForTimeout(400);
  await j.mouse.click(270, 124); // тап по полной полоске
  await j.waitForTimeout(500);
  check(await j.evaluate(() => window.__cosmoGame.scene.isActive('jump')), 'Ф6: тап по полной полоске снова открывает оверлей');
  check((await scene(j, 'hud', (h) => h.pulses.jumpBar.container.scale)) === 1, 'Ф6: при открытом оверлее scale полоски 1');
  const interJ = logs.filter((l) => l.includes('ads] interstitial jump')).length;
  await j.waitForTimeout(300);
  await j.mouse.click(270, 572); // «Поехали!»
  const hyper = await sampleHyper(j, 1900);
  check(logs.filter((l) => l.includes('ads] interstitial jump')).length === interJ + 1, 'Ф6: «Поехали!» вызвала [ads] interstitial jump');
  const live = hyper.filter((x) => x.f);
  check(live.length > 10, 'Ф6: гиперпрыжок идёт', `кадров ${live.length}`);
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
  check(hyper.some((x) => x.label === 'Сектор 2 · Туманность'), 'Ф6: надпись «Сектор 2 · Туманность»');
  check(hyper.some((x) => x.streaking) && !hyper[hyper.length - 1].streaking, 'Ф6: после прилёта звёзды снова точки');
  const landed = await core(j, (c) => ({ sector: c.status().sector, bar: c.status().jumpProgress, first: c.status().flags.firstJump, jumping: c.status().hyperjumping, frames: c.frames().length }));
  check(landed.sector === 2 && landed.bar === 0 && landed.first === true && !landed.jumping, 'Ф6: прилёт в новый сектор, полоска пуста, firstJump поставлен', JSON.stringify(landed));
  await j.close();

  // --- Ф12: полоска ведёт вперёд — «Купить и лететь» при хватке пыли, строка «До … ещё N» при нехватке ---
  const buyP = await openBelow('sector=2&dust=600&bar=59&ads=ok');
  await popOne(buyP);
  await buyP.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
  await buyP.waitForTimeout(500);
  const buyTexts = await scene(buyP, 'jump', (s) => s.texts.map((t) => t.object.text));
  check(buyTexts.includes('Прыжок в сектор «Пояс гигантов»') && buyTexts.includes('Купить и лететь') && buyTexts.includes('500') && !buyTexts.includes('Поехали!'), 'Ф12: пыли хватает — «Купить и лететь · 500», цель сектор 3', buyTexts.join(' | '));
  const dustBefore = await core(buyP, (c) => c.status().dust);
  const interBuy = logs.filter((l) => l.includes('ads] interstitial jump')).length;
  await buyP.mouse.click(270, 572);
  await buyP.waitForFunction(() => { const st = window.__cosmoGame.scene.getScene('game').deps.session.core.status(); return st.sector === 3 && !st.hyperjumping; }, null, { timeout: 10000 }).catch(() => undefined);
  const buyRes = await core(buyP, (c) => ({ sector: c.status().sector, dust: c.status().dust, bar: c.status().jumpProgress, first: c.status().flags.firstJump, owned: c.snapshot().sectors }));
  check(buyRes.sector === 3 && buyRes.bar === 0 && buyRes.first && buyRes.owned.includes(3) && dustBefore - buyRes.dust >= 500 && dustBefore - buyRes.dust < 560, 'Ф12: «Купить и лететь» → сектор 3 куплен, пыль −500, прыжок по полоске', JSON.stringify({ dustBefore, ...buyRes }));
  check(logs.filter((l) => l.includes('ads] interstitial jump')).length === interBuy + 1, 'Ф12: покупка в оверлее вызвала [ads] interstitial jump');
  await buyP.close();

  const needP = await openBelow('sector=2&dust=10&bar=59');
  await popOne(needP);
  await needP.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
  await needP.waitForTimeout(500);
  const needTexts = await scene(needP, 'jump', (s) => s.texts.map((t) => t.object.text));
  check(needTexts.includes('Прыжок в сектор «Туманность»') && needTexts.includes('Поехали!') && needTexts.some((t) => t.startsWith('До «Пояс гигантов» ещё')), 'Ф12: пыли мало — цель сектор 2 и строка «До «Пояс гигантов» ещё N»', needTexts.join(' | '));
  const needN = needTexts.find((t, i) => needTexts[i - 1]?.startsWith('До «Пояс гигантов»'));
  check(/^\d+$/.test(needN ?? ''), 'Ф12: число нехватки отдельной частью строки (иконка dust-gem перед ним)', String(needN));
  await needP.close();

  // --- Ф12/Ф13-0а: заголовок оверлея «Прыжок в сектор «Название»» влезает в карточку (все 5 секторов, RU и EN) ---
  for (const lang of ['ru', 'en']) {
    for (const [sec, dust, target] of [[2, 0, 2], [3, 0, 3], [4, 0, 4], [4, 99999, 5], [5, 0, 1]]) {
      const tp = await (sec === 5 ? open : openBelow)(`sector=${sec}&dust=${dust}&bar=59&lang=${lang}`);
      await popOne(tp);
      await tp.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
      await tp.waitForTimeout(450);
      const ti = await scene(tp, 'jump', (s) => ({ text: s.titleText.object.text, w: s.titleText.width, h: s.titleText.object.displayHeight, size: s.titleText.object.style.fontSize, target: s.model.target }));
      check(ti.target === target && ti.w <= 392 + 0.5 && ti.h <= 130 && ti.text.includes('«') === (lang === 'ru'), `Ф12: заголовок оверлея ${lang} сектор ${target} влезает (≤ 392, ≤ 2 строк)`, JSON.stringify(ti));
      await tp.close();
    }
  }

  // --- тапы и спавн стоят во время гиперпрыжка ---
  const k = await openBelow('sector=2&bar=59');
  await popOne(k);
  await k.waitForTimeout(600);
  await k.mouse.click(270, 572);
  await k.waitForTimeout(500);
  const cardsK = await core(k, (c) => c.status().cards);
  const gameLive = await k.evaluate(() => !window.__cosmoGame.scene.isPaused('game'));
  await k.mouse.click(270, 480);
  await k.mouse.click(300, 520);
  await k.waitForTimeout(200);
  const duringHyper = await core(k, (c) => ({ cards: c.status().cards, jumping: c.status().hyperjumping, frames: c.frames().length }));
  check(gameLive && duringHyper.jumping && duringHyper.cards === cardsK && duringHyper.frames === 0, 'Ф6: во время гиперпрыжка тапы и спавн стоят', JSON.stringify(duringHyper));
  await k.close();

  // --- «Новый вид», ×2, «Редкая находка» с ?ads=ok ---
  const r = await open('ads=ok&charge=100');
  const hudR = await scene(r, 'hud', (h) => ({ vis: h.discoveryGroup.container.visible, zone: h.zones.get('discovery').input.enabled, full: h.hud.rewarded.discoveryReady, doubleVisible: h.double.image.visible, doubleText: `${h.doubleHead.object.text} ${h.doubleText.object.text}`, doubleZone: h.zones.get('double').input.enabled }));
  check(hudR.vis && hudR.zone && hudR.full, 'Ф6: с ?ads=ok и полным зарядом кнопка «Новый вид» видна и готова', JSON.stringify(hudR));
  check(hudR.doubleVisible && hudR.doubleText === 'Реклама ×2' && hudR.doubleZone, 'Ф6: кнопка «Реклама ×2» видна', hudR.doubleText);
  let maxSn = 1;
  for (let i = 0; i < 12; i++) {
    maxSn = Math.max(maxSn, await scene(r, 'hud', (h) => h.discoveryGroup.container.scale));
    await r.waitForTimeout(80);
  }
  check(maxSn > 1.03, 'Ф6: кнопка с полным зарядом пульсирует', maxSn.toFixed(3));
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
  // «Новый вид» (Ф10а, вместо сверхновой): rewarded → тело неоткрытого вида, заряд сброшен; подробно — tests/e2e/f10a.mjs
  await r.mouse.click(270, 850);
  await r.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((b) => b.forced === 'discovery'), null, { timeout: 5000 }).catch(() => undefined);
  const afterDv = await core(r, (c) => ({ charge: c.status().charge, pending: c.status().discoveryPending, body: c.bodySpecs().some((b) => b.forced === 'discovery' && !c.isDiscovered(b.speciesId)) }));
  check(afterDv.charge === 0 && afterDv.pending && afterDv.body, 'Ф10а: «Новый вид»: rewarded watched → тело неоткрытого вида, заряд сброшен', JSON.stringify(afterDv));
  const dvAfter = await scene(r, 'hud', (h) => ({ vis: h.discoveryGroup.container.visible, zone: h.zones.get('discovery').input.enabled }));
  check(dvAfter.vis && !dvAfter.zone, 'Ф10а: после награды кольцо видно, кнопка неактивна (заряд пуст)');
  await r.close();

  // --- без ?ads=ok: «Новый вид», ×2 и «Редкая находка» скрыты ---
  const n = await open('charge=100');
  const hudN = await scene(n, 'hud', (h) => ({ vis: h.discoveryGroup.container.visible, zone: h.zones.get('discovery').input.enabled, doubleVisible: h.double.image.visible, doubleText: h.doubleText.object.visible, doubleZone: h.zones.get('double').input.enabled }));
  check(!hudN.vis && !hudN.zone && !hudN.doubleVisible && !hudN.doubleText && !hudN.doubleZone, 'Ф6: без ?ads=ok «Новый вид» (с кольцом) и «×2» скрыты, зон нет', JSON.stringify(hudN));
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
  await rf.waitForFunction(() => window.__cosmoGame.scene.isActive('jump') && window.__cosmoGame.scene.getScene('jump').rareVisible, null, { timeout: 8000, polling: 100 }).catch(() => undefined);
  const offered = await scene(rf, 'jump', (s) => s.rareVisible);
  check(offered, 'Ф6: с ?ads=ok и ★ в целевом секторе на оверлее есть «Реклама: Редкая находка»');
  const rareTxt = await scene(rf, 'jump', (s) => s.texts.map((t) => t.object.text));
  check(rareTxt.includes('Реклама: Редкая находка') && rareTxt.includes('Прыжок в сектор «Туманность»'), 'Ф6: подписи оверлея: «Прыжок в сектор «Туманность»», «Реклама: Редкая находка»', rareTxt.join(' | '));
  // InputGuard может заглушить первый тап после показа оверлея: кликаем, пока награда не выдана
  for (let i = 0; i < 20 && (await rf.evaluate(() => window.__armed)) === undefined; i++) {
    await rf.mouse.click(270, 670);
    await rf.waitForFunction(() => window.__armed !== undefined, null, { timeout: 400, polling: 50 }).catch(() => undefined);
  }
  const armed = await rf.evaluate(() => window.__armed);
  check(armed === 2 && !(await scene(rf, 'jump', (s) => s.rareVisible)) && (await rf.evaluate(() => window.__cosmoGame.scene.isActive('jump'))), 'Ф6: rewarded watched → RareFindArmed(2), кнопка погашена, оверлей открыт', String(armed));
  for (let i = 0; i < 20 && !(await rf.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().hyperjumping)); i++) {
    await rf.mouse.click(270, 572);
    await rf.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().hyperjumping, null, { timeout: 400, polling: 50 }).catch(() => undefined);
  }
  // ожидание опросом: гиперпрыжок + окно rareFindWindowSec
  await rf.waitForFunction(() => window.__spawns.length > 0, null, { timeout: 30000, polling: 100 }).catch(() => undefined);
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
  await tp.goto('http://localhost:5198/?sector=5&dust=0&seed=29');
  await tp.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await tp.waitForTimeout(500);
  const seen = new Set();
  let lateralOut = 0;
  let cometTap = null;
  const tried = new Set();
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
      if (!cometTap && b.pattern === 'flyby' && b.f.u > 0.3 && b.f.u < 0.6 && b.f.x > 40 && b.f.x < 500 && !tried.has(b.id)) {
        tried.add(b.id);
        await tp.mouse.click(b.f.x, b.f.y);
        await tp.waitForTimeout(150);
        // не каждый первый тап по комете в headless-кадре попадает (так и на каталоге из 50 видов): пробуем следующую
        const gone = await tp.evaluate((id) => !window.__cosmoGame.scene.getScene('game').deps.session.core.bodySpecs().some((sp) => sp.id === id), b.id);
        if (gone) cometTap = b.id;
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

  // Ф7: тела рисуются текстурами из SVG («вид:палитра»; у комет и метеоров с Ф19 «вид:палитра:head» + «…:tail»), плейсхолдеров нет; стартовый набор собран до игры;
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
      // Ф19: у комет и метеоров голова в «вид:палитра:head», хвост («…:tail») — отдельный слой
      if (b.textured && !/^[a-z-]+:[01](:head)?$/.test(b.key)) bad.add(b.key);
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


  // ================= Ф8: звук, музыка, фразы =================
  {
  const audioOf = (pg) => pg.evaluate(() => window.__cosmoAudio.debug());
  const calmRu = Object.entries(JSON.parse(readFileSync(new URL('../../locales/ru.json', import.meta.url), 'utf8')))
    .filter(([k]) => k.startsWith('calm.'))
    .map(([, v]) => v);

  // --- фраза: после calm.idleSec без тапов, не раньше ---
  const cp = await open('dust=1');
  const calmOf = () => scene(cp, 'hud', (h) => ({ visible: h.calmLine.text.object.visible, text: h.calmLine.text.object.text, alpha: h.calmLine.text.object.alpha, y: h.calmLine.spec.y }));
  // open() уже ждал 0,6 с; отсчёт — calm.idleSec настоящего времени (точный замер задержки — tests/e2e/f10a.mjs)
  await cp.waitForTimeout(Math.max(0, CALM_IDLE_MS - 1600));
  check(!(await calmOf()).visible, 'Ф8: за секунду до calm.idleSec фразы ещё нет');
  await cp.waitForTimeout(2200);
  const calm = await calmOf();
  check(calm.visible && calmRu.includes(calm.text) && calm.y === 738, 'Ф8: спокойная фраза появляется после calm.idleSec без тапов (y=738)', JSON.stringify(calm));
  check(calm.alpha <= 0.7 + 1e-6, 'Ф8: фраза полупрозрачная (α ≤ .7)', String(calm.alpha));
  await cp.waitForTimeout(6000);
  check(!(await calmOf()).visible, 'Ф8: фраза уходит сама (calm.showSec) и не повторяется сразу (minGapSec)');
  await cp.close();

  // --- контекст, эффекты, музыка, причины тишины ---
  const au = await open('dust=50000');
  let dbg = await audioOf(au);
  check(dbg.elements === 2 && (await au.evaluate(() => document.querySelectorAll('audio').length)) === 0, 'Ф8: музыка — две постоянные деки, в DOM аудиоэлементов нет', JSON.stringify({ elements: dbg.elements }));
  await au.mouse.click(270, 300);
  await au.waitForFunction(() => window.__cosmoAudio.debug().context === 'running', null, { timeout: 5000 }).catch(() => undefined);
  await au.waitForFunction(() => window.__cosmoAudio.debug().sfxLoaded === 32, null, { timeout: 8000 }).catch(() => undefined);
  dbg = await audioOf(au);
  check(dbg.context === 'running', 'Ф8: после первого тапа аудиоконтекст running', dbg.context);
  check(dbg.sfxLoaded === 29 && dbg.format === 'ogg', 'Ф24: 29 слотов (25 нот pop-note-C4…C6, pop-rare, ui-*, hyperjump) загружены и декодированы (OGG в Chromium)', `${dbg.sfxLoaded}, ${dbg.format}`);
  await au.waitForFunction(() => window.__cosmoAudio.debug().decks.some((d) => d.track === 'calm-ambient' && !d.paused && d.level > 0.5 && d.timeSec > 0), null, { timeout: 15000 }).catch(() => undefined);
  dbg = await audioOf(au);
  const playing = dbg.decks.find((d) => d.track === 'calm-ambient');
  check(dbg.current === 'calm-ambient' && playing && !playing.paused && playing.timeSec > 0, 'Ф8: музыка из сейва играет стримом после первого тапа', JSON.stringify(dbg.decks));
  // лопание: звук и двойная вспышка glow
  const playedBefore = dbg.played;
  const glow = await au.evaluate(() => {
    const g = window.__cosmoGame.scene.getScene('game');
    const s = g.deps.session;
    for (let i = 0; i < 400 && s.core.frames().length === 0; i++) s.run((c) => c.tick(50));
    const f = s.core.frames()[0];
    s.run((c) => c.tap(f.x, f.y));
    return g.fx.sprites.filter((sp) => sp.img.texture.key === 'fx:glow' && sp.img.blendMode === 1).length;
  });
  check(glow === 2, 'Ф8: вспышка лопания — два спрайта glow в ADD', String(glow));
  await au.waitForTimeout(200);
  dbg = await audioOf(au);
  check(dbg.played > playedBefore, 'Ф8: лопание тела играет слот эффекта', `${playedBefore} → ${dbg.played}`);
  check(/^pop-note-[A-G]s?[456]$/.test(dbg.lastNote ?? ''), 'Ф11: лопание даёт ноту pop-note-<нота>', String(dbg.lastNote));
  check(dbg.voices <= 6, 'Ф8: голосов не больше audio.maxVoices', String(dbg.voices));

  // пауза глушит всё и возвращает
  await au.waitForTimeout(400);
  await au.mouse.click(62, 56);
  await au.waitForTimeout(300);
  dbg = await audioOf(au);
  const pauseCalm = await scene(au, 'pause', (p) => ({ visible: p.calmLine.text.object.visible, text: p.calmLine.text.object.text }));
  check(dbg.silent && dbg.causes.includes('pause') && dbg.decks.every((d) => d.paused) && dbg.voices === 0, 'Ф8: на паузе звук заглушён (причина pause, музыка стоит, голосов нет)', JSON.stringify(dbg.causes));
  check(pauseCalm.visible && calmRu.includes(pauseCalm.text), 'Ф8: на паузе — спокойная фраза под кнопками', pauseCalm.text);
  await au.mouse.click(270, 480);
  await au.waitForTimeout(500);
  dbg = await audioOf(au);
  check(!dbg.silent && dbg.decks.some((d) => d.track && !d.paused), 'Ф8: после «Продолжить» звук вернулся', JSON.stringify(dbg.causes));

  // скрытая вкладка
  const setHidden = (pg, hidden) =>
    pg.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { value: h, configurable: true });
      Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await setHidden(au, true);
  await au.waitForTimeout(200);
  dbg = await audioOf(au);
  check(dbg.silent && dbg.causes.includes('hidden') && dbg.decks.every((d) => d.paused), 'Ф8: при скрытой вкладке звук заглушён (причина hidden)', JSON.stringify(dbg.causes));
  await setHidden(au, false);
  await au.waitForTimeout(400);
  dbg = await audioOf(au);
  check(!dbg.causes.includes('hidden'), 'Ф8: вкладка вернулась — причина hidden снята', JSON.stringify(dbg.causes));
  if (await au.evaluate(() => window.__cosmoGame.scene.isActive('pause'))) {
    check(dbg.silent && dbg.causes.includes('pause'), 'Ф8: после возврата вкладки открыта пауза — тишина держится до «Продолжить»');
    await au.mouse.click(270, 480);
    await au.waitForTimeout(500);
  }
  // кнопка звука — причина player; платформа и реклама — свои причины, звук только когда причин нет
  await au.mouse.click(478, 56);
  await au.waitForTimeout(150);
  dbg = await audioOf(au);
  check(dbg.silent && dbg.causes.join() === 'player', 'Ф8: кнопка звука глушит (причина player)', JSON.stringify(dbg.causes));
  await au.evaluate(() => window.__cosmoAudio.platform.emitPauseState(true));
  await au.mouse.click(478, 56);
  await au.waitForTimeout(150);
  dbg = await audioOf(au);
  check(dbg.silent && dbg.causes.join() === 'platform', 'Ф8: кнопка звука снимает только свою причину (пауза платформы держит тишину)', JSON.stringify(dbg.causes));
  await au.evaluate(() => window.__cosmoAudio.platform.emitPauseState(false));
  await au.waitForTimeout(300);
  dbg = await audioOf(au);
  check(!dbg.silent && dbg.causes.length === 0, 'Ф8: причин нет — звук есть', JSON.stringify(dbg.causes));

  // 10 переключений трека: элементы не копятся, остаётся одна звучащая дека
  await au.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.run((c) => c.buyTrack('space-echo')));
  for (let i = 0; i < 10; i++) {
    await au.evaluate((id) => window.__cosmoGame.scene.getScene('game').deps.session.run((c) => c.selectTrack(id)), i % 2 === 0 ? 'calm-ambient' : 'space-echo');
    await au.waitForTimeout(250);
  }
  await au.waitForFunction(() => window.__cosmoAudio.debug().decks.filter((d) => d.track !== null).length === 1 && window.__cosmoAudio.debug().decks.some((d) => d.level === 1), null, { timeout: 10000 }).catch(() => undefined);
  dbg = await audioOf(au);
  const live = dbg.decks.filter((d) => d.track !== null);
  check(dbg.elements === 2 && (await au.evaluate(() => document.querySelectorAll('audio').length)) === 0, 'Ф8: 10 переключений трека не увеличили число аудиоэлементов', String(dbg.elements));
  check(live.length === 1 && live[0].track === 'space-echo' && !live[0].paused && live[0].level === 1, 'Ф8: после переключений звучит один трек — последний, вторая дека освобождена', JSON.stringify(dbg.decks));

  // превью на вкладке «Музыка»: дуга по готовности, повторный тап — стоп и возврат; тост внутри «Тем»
  await au.mouse.click(100, 850);
  await au.waitForTimeout(700);
  await au.mouse.click(438, 144); // вкладка «Музыка» атласа
  await au.waitForTimeout(500);
  await au.mouse.click(200, 560); // строка закрытого трека (не кнопка)
  dbg = await audioOf(au);
  check(dbg.preview.trackId !== null, 'Ф8: тап по строке закрытого трека — превью', JSON.stringify(dbg.preview));
  await au.waitForFunction(() => window.__cosmoAudio.debug().preview.state === 'playing', null, { timeout: 15000 }).catch(() => undefined);
  await au.waitForTimeout(2000);
  dbg = await audioOf(au);
  const pv = dbg.decks.find((d) => d.track === dbg.preview.trackId);
  check(dbg.preview.state === 'playing' && pv && !pv.paused && pv.level === 1, 'Ф8: превью играет по реальной готовности файла', JSON.stringify(dbg.decks));
  check(dbg.decks.some((d) => d.track === 'space-echo' && d.paused && d.level === 0), 'Ф8: текущий трек на время превью стоит на своей деке', JSON.stringify(dbg.decks));
  await au.mouse.click(200, 560);
  await au.waitForTimeout(2200);
  dbg = await audioOf(au);
  check(dbg.preview.state === 'idle' && dbg.decks.filter((d) => d.track !== null).map((d) => d.track).join() === 'space-echo', 'Ф8: повторный тап останавливает превью, возврат к текущему треку', JSON.stringify(dbg.decks));
  await au.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.toast('ui.toast.adFailed'));
  await au.waitForTimeout(400);
  const themesToast = await scene(au, 'atlas', (s) => ({ visible: s.chrome.toasts.text.object.visible, text: s.chrome.toasts.text.object.text, hud: window.__cosmoGame.scene.getScene('hud').toasts.text.object.visible }));
  check(themesToast.visible && themesToast.text === 'Реклама не загрузилась' && !themesToast.hud, 'Ф8: тост показывается внутри атласа (экрана поверх игры), а не в скрытом HUD', JSON.stringify(themesToast));
  await au.close();

  // --- ?mute=1: платформа выключила звук до первого звука ---
  const mu = await open('mute=1&dust=1');
  await mu.mouse.click(270, 300);
  await mu.waitForTimeout(1500);
  dbg = await audioOf(mu);
  check(dbg.silent && dbg.causes.join() === 'platformAudio' && dbg.decks.every((d) => d.paused) && dbg.played === 0, 'Ф8: ?mute=1 — тишина с причиной «платформа», музыка и эффекты не играют', JSON.stringify(dbg.causes));
  await mu.evaluate(() => window.__cosmoAudio.platform.emitAudioState(true));
  await mu.waitForTimeout(600);
  dbg = await audioOf(mu);
  check(!dbg.silent, 'Ф8: платформа включила звук — причина снята');
  await mu.close();

  // --- тост внутри оверлея прыжка и гиперпрыжок: звук, двойное свечение, фраза под надписью прибытия ---
  const jp = await openBelow('sector=2&bar=59&dust=1');
  await jp.mouse.click(270, 300);
  await jp.waitForFunction(() => window.__cosmoAudio.debug().sfxLoaded === 32, null, { timeout: 8000 }).catch(() => undefined);
  await popOne(jp);
  await jp.waitForTimeout(500);
  await jp.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.toast('ui.toast.adFailed'));
  await jp.waitForTimeout(400);
  const jumpToast = await scene(jp, 'jump', (s) => ({ visible: s.toasts.text.object.visible, text: s.toasts.text.object.text }));
  check(jumpToast.visible && jumpToast.text === 'Реклама не загрузилась', 'Ф8: тост показывается внутри оверлея прыжка', JSON.stringify(jumpToast));
  const playedJump = (await audioOf(jp)).played;
  await jp.mouse.click(270, 572); // «Поехали!»
  // свечение появляется на ≈0,7 с полёта: ждём опросом, а не фиксированной паузой
  await jp.waitForFunction(() => window.__cosmoGame.scene.getScene('game').backdrop.hyperGlow.filter((i) => i.visible && i.blendMode === 1).length === 2, null, { timeout: 1400 }).catch(() => undefined);
  const hyper = await jp.evaluate(() => {
    const g = window.__cosmoGame.scene.getScene('game');
    const h = window.__cosmoGame.scene.getScene('hud');
    return { glows: g.backdrop.hyperGlow.filter((i) => i.visible && i.blendMode === 1).length, jumping: g.deps.session.core.status().hyperjumping, calm: h.arrivalCalm.object.text };
  });
  check(hyper.jumping && hyper.glows === 2, 'Ф8: свечение гиперпрыжка — два спрайта glow в ADD', JSON.stringify(hyper));
  check(calmRu.includes(hyper.calm), 'Ф8: под надписью прибытия — спокойная фраза', hyper.calm);
  check((await audioOf(jp)).played > playedJump, 'Ф8: гиперпрыжок играет слот hyperjump');
  await jp.waitForTimeout(1700);
  check((await audioOf(jp)).voices === 0, 'Ф8: кусок hyperjump (1,5 с) остановлен, голос освобождён');
  await jp.close();

  // --- загрузочный экран: фраза под посылкой ---
  const bt = await browser.newPage({ viewport: { width: W, height: H } });
  bt.on('pageerror', (e) => errors.push(e.message));
  await bt.goto('http://localhost:5198/?lang=ru&hold=1');
  await bt.waitForFunction(() => window.__cosmoGame?.scene.getScene('boot')?.calmLine?.text.object.visible, null, { timeout: 8000 }).catch(() => undefined);
  const bootCalm = await bt.evaluate(() => window.__cosmoGame.scene.getScene('boot').calmLine?.text.object.text ?? '');
  check(calmRu.includes(bootCalm), 'Ф8: на загрузочном экране — спокойная фраза под посылкой', bootCalm);
  await bt.close();
  }


  // ================= Ф9: Playgama Bridge =================
  {
    // Счётчик обращений к Web Storage, IndexedDB и cookies со стеком: кто звал — игра (src/) или сам Bridge.
    const spyStorage = () => {
      window.__storageCalls = [];
      const note = (what) => window.__storageCalls.push({ what, stack: String(new Error().stack) });
      for (const name of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
        const original = Storage.prototype[name];
        Storage.prototype[name] = function (...args) {
          note(`storage.${name}`);
          return original.apply(this, args);
        };
      }
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        note('indexedDB.open');
        return open.apply(this, args);
      };
      const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
      Object.defineProperty(Document.prototype, 'cookie', {
        configurable: true,
        get() {
          note('cookie.get');
          return cookie.get.call(this);
        },
        set(value) {
          note('cookie.set');
          cookie.set.call(this, value);
        },
      });
    };
    const storageCalls = (pg) =>
      pg.evaluate(() => {
        const calls = window.__storageCalls ?? [];
        const fromGame = calls.filter((c) => /\/src\//.test(c.stack));
        return { total: calls.length, fromGame: fromGame.map((c) => c.what), fromBridge: calls.filter((c) => c.stack.includes('playgama-bridge.js')).length };
      });
    const ready = (pg) => pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
    const loopRunning = (pg) => pg.evaluate(() => window.__cosmoGame.loop.running);
    const frameOf = (pg) => pg.evaluate(() => window.__cosmoGame.loop.frame);

    // --- старт через Bridge (локальный режим): initialize до Phaser, game_ready один раз, сейв переживает перезагрузку ---
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx.addInitScript(spyStorage);
    const bp = await ctx.newPage();
    const bridgeLogs = [];
    bp.on('pageerror', (e) => errors.push(e.message));
    bp.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
      if (m.type() === 'info') bridgeLogs.push(m.text());
    });
    await bp.goto('http://localhost:5198/?lang=ru');
    await ready(bp);
    await bp.waitForTimeout(600);
    const boot = await bp.evaluate(() => ({
      status: window.__cosmoBridge.status,
      initialized: window.bridge.isInitialized,
      version: window.bridge.version,
      firstScript: document.querySelector('script')?.getAttribute('src') ?? '',
      firstScriptAsync: document.querySelector('script')?.async ?? true,
      firstScriptInHead: document.querySelector('script')?.parentElement === document.head,
    }));
    check(boot.status === 'ok' && boot.initialized, 'Ф9: Bridge инициализирован, игра стартовала через него', JSON.stringify(boot));
    check(boot.firstScript.endsWith('playgama-bridge.js') && boot.firstScriptInHead && !boot.firstScriptAsync, 'Ф9: playgama-bridge.js — первый скрипт в <head>, не async', boot.firstScript);
    const order = bridgeLogs.findIndex((l) => l.includes('PlaygamaBridge') && l.includes('initialized'));
    const startLine = bridgeLogs.findIndex((l) => l.includes('[bridge-ads] start:'));
    check(order >= 0 && startLine > order, 'Ф9: initialize завершён до сборки портов игры', `${order} < ${startLine}`);

    await bp.mouse.click(270, 480); // первое тело → карточка → ключевое событие, запись сразу
    await bp.waitForTimeout(400);
    await bp.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.run((c) => c.grantRewarded({ kind: 'theme', id: 'aurora' })));
    await bp.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.run((c) => c.toggleSound()));
    await bp.evaluate(() => window.__cosmoBridge.saver.flush());
    const before = await core(bp, (c) => ({ cards: c.status().cards, theme: c.status().theme, dust: c.status().dust, sound: c.status().sound, save: c.serialize() }));
    check(before.cards === 1 && before.theme === 'aurora' && before.sound === false, 'Ф9: перед перезагрузкой — карточка, тема и выключенный звук', JSON.stringify({ ...before, save: undefined }));
    await bp.reload();
    await ready(bp);
    await bp.waitForTimeout(400);
    const after = await core(bp, (c) => ({ cards: c.status().cards, theme: c.status().theme, dust: c.status().dust, sound: c.status().sound, save: c.serialize() }));
    check(after.save === before.save, 'Ф9: прогресс переживает перезагрузку — сейв тот же', JSON.stringify({ ...after, save: undefined }));
    check((await bp.evaluate(() => window.__cosmoAudio.debug().causes)).includes('player'), 'Ф9: после перезагрузки звук остаётся выключенным игроком');
    await bp.waitForTimeout(1500);
    const readyCount = bridgeLogs.filter((l) => l.includes('[bridge-ads] message game_ready')).length;
    check(readyCount === 2, 'Ф9: game_ready ровно один раз на загрузку (две загрузки — два сообщения)', String(readyCount));
    const calls = await storageCalls(bp);
    check(calls.fromGame.length === 0, 'Ф9: ноль обращений игры к Web Storage, IndexedDB и cookies', `игра: ${calls.fromGame.join(',') || '0'}; сам Bridge: ${calls.fromBridge}; всего: ${calls.total}`);

    // --- пауза платформы: цикл Phaser стоит, тишина, снятие — игра идёт сама ---
    await bp.evaluate(() => window.__cosmoAudio.platform.emitPauseState(true));
    const f1 = await frameOf(bp);
    await bp.waitForTimeout(400);
    const pausedState = { running: await loopRunning(bp), frames: (await frameOf(bp)) - f1, causes: await bp.evaluate(() => window.__cosmoAudio.debug().causes) };
    check(!pausedState.running && pausedState.frames <= 1 && pausedState.causes.includes('platform'), 'Ф9: пауза платформы останавливает цикл игры и глушит звук', JSON.stringify(pausedState));
    await bp.evaluate(() => window.__cosmoAudio.platform.emitPauseState(false));
    await bp.waitForTimeout(400);
    check((await loopRunning(bp)) && (await frameOf(bp)) - f1 > 5 && !(await bp.evaluate(() => window.__cosmoAudio.debug().causes)).includes('platform'), 'Ф9: пауза платформы снята — игра идёт сама, экран паузы не открыт');
    check(!(await bp.evaluate(() => window.__cosmoGame.scene.isActive('pause'))), 'Ф9: пауза платформы не открывает экран паузы игры');
    check(bridgeLogs.some((l) => l === '[bridge-ads] pause on') && bridgeLogs.some((l) => l === '[bridge-ads] pause off') && bridgeLogs.some((l) => l.startsWith('[bridge-ads] visibility')), 'Ф9: журнал [bridge-ads] пишет паузу платформы и видимость страницы');
    await ctx.close();

    // --- реклама: interstitial через Bridge (в локальном режиме Bridge отвечает failed), rewarded скрыт ---
    const ad = await openBelow('sector=2&bar=59');
    check(!(await scene(ad, 'hud', (h) => h.deps.ads.isRewardedAvailable())), 'Ф9: локальный Bridge rewarded не поддерживает — кнопки скрыты');
    const adLogs0 = logs.length;
    await popOne(ad);
    await ad.waitForFunction(() => window.__cosmoGame.scene.isActive('jump'), null, { timeout: 5000 }).catch(() => undefined);
    await ad.waitForTimeout(500);
    await ad.mouse.click(270, 572); // «Поехали!»
    await ad.waitForTimeout(2600);
    const adLines = logs.slice(adLogs0).filter((l) => l.startsWith('[bridge-ads]') && /interstitial/.test(l));
    check(adLines.join('|') === '[bridge-ads] interstitial jump: show|[bridge-ads] state interstitial: loading|[bridge-ads] state interstitial: failed|[bridge-ads] result interstitial jump: error', 'Ф9: «Поехали!» → bridge.advertisement.showInterstitial(jump), исход по событиям', adLines.join(' | '));
    const afterAd = await ad.evaluate(() => ({ jump: window.__cosmoGame.scene.isActive('jump'), game: window.__cosmoGame.scene.isActive('game'), running: window.__cosmoGame.loop.running }));
    check(!afterAd.jump && afterAd.game && afterAd.running && (await core(ad, (c) => c.snapshot().flags.firstJump)) === true, 'Ф9: после рекламы игра идёт сама (гиперпрыжок прошёл)', JSON.stringify(afterAd));
    const loading = logs.slice(adLogs0).filter((l) => l.startsWith('[bridge-ads] message in_game_loading'));
    await ad.close();

    // --- подгрузка после game_ready: пара in_game_loading_started / stopped ---
    const ld = await open('sector=5&dust=0');
    await ld.waitForFunction(() => window.__cosmoStore.pending === 0, null, { timeout: 20000 }).catch(() => undefined);
    await ld.waitForTimeout(300);
    const pairs = logs.filter((l) => l.startsWith('[bridge-ads] message')).map((l) => l.replace('[bridge-ads] message ', ''));
    const tail = pairs.slice(pairs.lastIndexOf('game_ready'));
    check(tail.join() === 'game_ready,in_game_loading_started,in_game_loading_stopped', 'Ф9: фоновая догрузка пула после game_ready — пара in_game_loading_started / stopped', `${tail.join()} (на прыжке: ${loading.length})`);
    await ld.close();

    // --- самобудка: во время rewarded платформа ставит паузу и не снимает её; после рекламы игра идёт сама, награда выдана ---
    const sw = await open('ads=ok&dust=0');
    await sw.mouse.click(270, 480);
    await sw.waitForTimeout(300);
    const guardBefore = await sw.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.inputBlocked());
    await sw.mouse.click(428, 190); // «Реклама ×2»
    await sw.waitForTimeout(100);
    await sw.evaluate(() => window.__cosmoAudio.platform.emitPauseState(true));
    const during = { running: await loopRunning(sw), causes: await sw.evaluate(() => window.__cosmoAudio.debug().causes), dd: await core(sw, (c) => c.status().doubleDust.active) };
    check(!during.running && during.causes.includes('ad') && during.causes.includes('platform') && !during.dd, 'Ф9: во время рекламы — пауза, тишина (ad + platform), награды ещё нет', JSON.stringify(during));
    await sw.waitForFunction(() => window.__cosmoGame.scene.getScene('game').deps.session.core.status().doubleDust.active, null, { timeout: 4000 }).catch(() => undefined);
    const woke = { running: await loopRunning(sw), causes: await sw.evaluate(() => window.__cosmoAudio.debug().causes), dd: await core(sw, (c) => c.status().doubleDust.active), guard: await sw.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.inputBlocked()), game: await sw.evaluate(() => window.__cosmoGame.scene.isActive('game')) };
    check(woke.running && woke.game && woke.dd && !woke.causes.includes('ad') && !woke.causes.includes('platform'), 'Ф9: после рекламы игра будит себя сама (без тапа и без события платформы), награда выдана', JSON.stringify(woke));
    check(!guardBefore && woke.guard, 'Ф9: сразу после рекламы ввод заглушен (InputGuard)');
    await sw.close();

    // --- журнал в панели ?fps=1 ---
    const fp = await open('fps=1');
    await fp.waitForTimeout(700);
    const panel = await scene(fp, 'hud', (h) => h.devText?.object.text ?? '');
    check(/visibility visible/.test(panel) && /fps \d+/.test(panel), 'Ф9: журнал [bridge-ads] виден в панели ?fps=1', panel.replace(/\n/g, ' / '));
    await fp.close();

    // --- ?bridge=0: старт без Bridge на безопасных значениях, к Web Storage никто не обращается ---
    const ctx0 = await browser.newContext({ viewport: { width: W, height: H } });
    await ctx0.addInitScript(spyStorage);
    const nb = await ctx0.newPage();
    nb.on('pageerror', (e) => errors.push(e.message));
    nb.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await nb.goto('http://localhost:5198/?bridge=0');
    await ready(nb);
    await nb.mouse.click(270, 480);
    await nb.waitForTimeout(400);
    const safe = await nb.evaluate(() => ({
      status: window.__cosmoBridge.status,
      initialized: window.bridge.isInitialized,
      lang: document.documentElement.lang,
      causes: window.__cosmoAudio.debug().causes,
      rewarded: window.__cosmoGame.scene.getScene('hud').deps.ads.isRewardedAvailable(),
      cards: window.__cosmoGame.scene.getScene('game').deps.session.core.status().cards,
    }));
    check(safe.status === 'off' && !safe.initialized && safe.lang === 'en' && safe.causes.length === 0 && !safe.rewarded && safe.cards === 1, 'Ф9: ?bridge=0 — игра стартует и играется на безопасных значениях (EN, звук есть, рекламы нет)', JSON.stringify(safe));
    const calls0 = await storageCalls(nb);
    check(calls0.total === 0, 'Ф9: ?bridge=0 — ноль обращений к Web Storage, IndexedDB и cookies', String(calls0.total));
    await nb.reload();
    await ready(nb);
    check((await core(nb, (c) => c.status().cards)) === 0, 'Ф9: ?bridge=0 — сейв в памяти, перезагрузка даёт нового игрока');
    await ctx0.close();
  }

  check(errors.length === 0, 'ошибок в консоли нет', errors.join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
