// E2E-проверка ввода и подсказок Ф4 в браузере (dev-сервер Vite + Chromium из Playwright).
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

  // тап по кнопкам HUD не доходит до core.tap
  for (const [, x, y] of [
    ['звук', 478, 56],
    ['темы', 440, 850],
    ['сверхновая', 270, 850],
  ]) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(80);
  }
  s = await state();
  check(s.tapCalls === 0, 'тап по кнопкам HUD не доходит до core.tap', `вызовов ${s.tapCalls}`);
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

  check(errors.length === 0, 'ошибок в консоли нет', errors.join(' | '));
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
