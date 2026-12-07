#!/usr/bin/env node
// npm run audit:release — автопроверка собранной игры перед релизом (решено 09.11, docs/playgama.md §8).
// Playwright (Chromium) по dist/ через vite preview. Сборка не меняется: игра проверяется «чёрным ящиком» —
// по журналу [bridge-ads] в консоли, по сейву через bridge.storage, по зонду страницы (probe.js: кадры,
// звук, обращения к хранилищам) и по пикселям скриншотов. Bridge вне площадки работает в режиме mock;
// звук платформы и рекламу зонд подменяет на его объекте.
// Проверяет: game_ready ровно один раз; старт без звука при isAudioEnabled = false; пауза платформы и
// возобновление; свёрнутая вкладка глушит звук; interstitial и rewarded на mock-рекламе; чужая реклама
// (показ самого Bridge в обход игры: пока окно открыто — 0 кадров, звук 0, ноль storage.set; после closed игра идёт сама); перезагрузка
// посреди сессии сохраняет прогресс; ноль обращений игры к Web Storage, IndexedDB, cookies; ноль запросов
// за пределы origin; ноль console.error; окна из hud-points.mjs → WINDOWS — без прокрутки страницы, HUD не
// обрезан, фон на всё окно. Скриншоты окон — в reports/f10a/ (или в каталог из --shots).
// Запуск: node tools/release-audit/audit.mjs [--no-build] [--shots <каталог>] [--verbose]. Код выхода 1 при ✗.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';
import { preview } from 'vite';
import { HUD_BOXES, TAP, WINDOWS, boxInWindow, closePointInWindow, hudBoxesFor, insideWindow, tapPointsFor, toWindow } from './hud-points.mjs';
import { decodePng } from './png.mjs';
import { installProbe } from './probe.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const SHOTS = resolve(ROOT, option('--shots', 'reports/f10a'));
const VERBOSE = flag('--verbose');
const PORT = 4179;
const ORIGIN = `http://localhost:${PORT}`;
const BASE = { width: 540, height: 960 };

const config = JSON.parse(readFileSync(resolve(ROOT, 'config.json'), 'utf8'));
const themes = JSON.parse(readFileSync(resolve(ROOT, 'themes.json'), 'utf8')).themes;
const { version } = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));

let failed = 0;
const results = [];
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  const line = `${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`;
  results.push(line);
  console.log(line);
};
const trace = (...parts) => VERBOSE && console.log('  ·', ...parts);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

if (!flag('--no-build')) execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
if (!existsSync(resolve(ROOT, 'dist/index.html'))) {
  console.error('audit: нет dist/index.html — сначала npm run build');
  process.exit(1);
}

const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true, host: 'localhost' }, logLevel: 'error' });
const browser = await chromium.launch();

/** Всё, что страница сказала и запросила: общие проверки в конце идут по всем страницам аудита. */
const consoleErrors = [];
const foreignRequests = [];
const failedRequests = [];

/** Страница игры с зондом. journal — строки [bridge-ads] этой страницы. */
async function openGame({ viewport = BASE, dpr = 1, probe = {}, context = null } = {}) {
  const ctx = context ?? (await browser.newContext({ viewport, deviceScaleFactor: dpr }));
  if (!context) await ctx.addInitScript(installProbe, probe);
  const page = await ctx.newPage();
  const journal = [];
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error') consoleErrors.push(text);
    if (text.startsWith('[bridge-ads] ')) journal.push(text.slice('[bridge-ads] '.length));
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(`${ORIGIN}/`) && !url.startsWith('data:') && !url.startsWith('blob:')) foreignRequests.push(url);
  });
  page.on('requestfailed', (request) => {
    // оборванный при перезагрузке стрим музыки — не ошибка
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') failedRequests.push(`${request.url()} (${request.failure()?.errorText})`);
  });
  const game = {
    ctx,
    page,
    journal,
    viewport,
    count: (line) => journal.filter((l) => l === line).length,
    /** Ждать строку журнала (с позиции from); false — не дождались. */
    async waitFor(test, { from = 0, timeoutMs = 15000 } = {}) {
      const matches = typeof test === 'string' ? (l) => l === test : test;
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (journal.slice(from).some(matches)) return true;
        await sleep(50);
      }
      return false;
    },
    async load() {
      const from = journal.length;
      await page.goto(`${ORIGIN}/`);
      return game.waitFor('message game_ready', { from, timeoutMs: 30000 });
    },
    async reload() {
      const from = journal.length;
      await page.reload();
      return game.waitFor('message game_ready', { from, timeoutMs: 30000 });
    },
    /** Тап по точке зоны 540×960. */
    async tap(point) {
      const p = toWindow(point, game.viewport.width, game.viewport.height);
      await page.mouse.click(p.x, p.y);
    },
    audio: () => page.evaluate(() => window.__audit.audio()),
    frames: () => page.evaluate(() => window.__audit.frames),
    /** Кадров игры за ms. */
    async framesIn(ms) {
      const before = await game.frames();
      await sleep(ms);
      return (await game.frames()) - before;
    },
    /** Сейв игрока, как его хранит Bridge (ключ save). */
    async save() {
      const raw = await page.evaluate(async () => {
        const value = await window.bridge.storage.get(['save'], false);
        const first = Array.isArray(value) ? value[0] : value?.save;
        return typeof first === 'string' ? first : first == null ? null : JSON.stringify(first);
      });
      return raw === null ? null : JSON.parse(raw);
    },
    setSave: (save) => page.evaluate((json) => window.bridge.storage.set(['save'], [json]), JSON.stringify(save)),
    /** Максимум уровня на выходе за ms (опрос каждые 50 мс). */
    async peak(ms) {
      let max = 0;
      for (let t = 0; t < ms; t += 50) {
        max = Math.max(max, await page.evaluate(() => window.__audit.rms()));
        await sleep(50);
      }
      return max;
    },
    async waitAudio(test, timeoutMs = 15000) {
      const deadline = Date.now() + timeoutMs;
      let last = await game.audio();
      while (Date.now() < deadline) {
        last = await game.audio();
        if (test(last)) return last;
        await sleep(100);
      }
      return last;
    },
    close: () => ctx.close(),
  };
  return game;
}

/** Порог «тишины» на выходе: ниже — звука нет (плавное глушение не даёт ровно 0). */
const SILENCE_RMS = 1e-4;
const musicPlaying = (a) => a.playing && a.media.some((m) => !m.paused && m.time > 0);
const hex = (color) => [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));

// ====================== 1. Новый игрок: старт, звук, пауза, вкладка, перезагрузка ======================
async function sessionChecks() {
  console.log('\n# Сессия нового игрока (540×960)');
  const game = await openGame();
  const ready = await game.load();
  check(ready, 'игра дошла до первого играбельного кадра (game_ready)');
  const boot = await game.page.evaluate(() => {
    const first = document.querySelector('script');
    return { src: first?.getAttribute('src') ?? '', inHead: first?.parentElement === document.head, async: first?.async ?? true, initialized: window.bridge?.isInitialized === true, platform: window.bridge?.platform?.id ?? '', version: window.bridge?.gameVersion ?? null };
  });
  trace('boot', JSON.stringify(boot));
  check(boot.src.endsWith('playgama-bridge.js') && boot.inHead && !boot.async, 'playgama-bridge.js — первый скрипт в <head>, не async', boot.src);
  check(boot.initialized, 'Bridge инициализирован (платформа вне площадки — mock)', boot.platform);
  await sleep(2500);
  check(game.count('message game_ready') === 1, 'game_ready отправлен ровно один раз за загрузку', String(game.count('message game_ready')));

  // первое тело: карточка и ключевое сохранение
  await game.tap(TAP.firstBody);
  await sleep(600);
  let save = await game.save();
  check(save?.species?.[config.onboarding.firstBodySpeciesId] === 1, 'тап по первому телу дал карточку, сейв записан через bridge.storage', JSON.stringify(save?.species ?? null));

  // звук после первого касания: музыка стримом, эффекты буферами
  const playing = await game.waitAudio(musicPlaying, 20000);
  check(musicPlaying(playing), 'после первого касания музыка играет', JSON.stringify({ contexts: playing.contexts, media: playing.media }));
  // кнопки паузы и «Продолжить» дают звук ui-tap (эффекты к этому времени загружены)
  await sleep(1500);
  const sfxBefore = (await game.audio()).sfxStarts;
  await game.tap(TAP.pause);
  await sleep(300);
  await game.tap(TAP.resume);
  await sleep(600);
  const sfxAfter = (await game.audio()).sfxStarts;
  check(sfxAfter > sfxBefore, 'эффекты звучат (запуски звуковых буферов)', `${sfxBefore} → ${sfxAfter}`);
  const loud = await game.peak(1500);
  check(loud > SILENCE_RMS, 'на выходе аудиоконтекста есть сигнал', loud.toExponential(2));

  // пауза платформы (окно потеряло фокус): цикл стоит, тишина; фокус вернулся — игра идёт сама
  let from = game.journal.length;
  await game.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const pauseOn = await game.waitFor('pause on', { from, timeoutMs: 3000 });
  await sleep(500);
  const framesPaused = await game.framesIn(600);
  const quiet = await game.peak(400);
  const audioPaused = await game.audio();
  check(pauseOn && framesPaused <= 2, 'пауза платформы останавливает цикл игры', `журнал «pause on»: ${pauseOn}, кадров за 0,6 с: ${framesPaused}`);
  check(quiet < SILENCE_RMS && !musicPlaying(audioPaused), 'пауза платформы глушит звук', `уровень ${quiet.toExponential(2)}, музыка играет: ${audioPaused.playing}`);
  from = game.journal.length;
  await game.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const pauseOff = await game.waitFor('pause off', { from, timeoutMs: 3000 });
  const framesResumed = await game.framesIn(600);
  const audioResumed = await game.waitAudio(musicPlaying, 8000);
  const loudAgain = await game.peak(1500);
  check(pauseOff && framesResumed > 10, 'возобновление: игра идёт сама, без тапа', `журнал «pause off»: ${pauseOff}, кадров за 0,6 с: ${framesResumed}`);
  check(musicPlaying(audioResumed) && loudAgain > SILENCE_RMS, 'возобновление: звук вернулся', `уровень ${loudAgain.toExponential(2)}`);

  // свёрнутая вкладка: тишина; возврат — экран паузы, звук после «Продолжить»
  from = game.journal.length;
  await game.page.evaluate(() => window.__audit.setVisibility('hidden'));
  const hiddenLogged = await game.waitFor('visibility hidden', { from, timeoutMs: 3000 });
  await sleep(500);
  const hiddenLevel = await game.peak(400);
  const hiddenAudio = await game.audio();
  check(hiddenLogged && hiddenLevel < SILENCE_RMS && !musicPlaying(hiddenAudio), 'свёрнутая вкладка глушит звук', `журнал «visibility hidden»: ${hiddenLogged}, уровень ${hiddenLevel.toExponential(2)}`);
  await game.page.evaluate(() => window.__audit.setVisibility('visible'));
  await sleep(700);
  const stillQuiet = await game.peak(400);
  await game.tap(TAP.resume);
  const back = await game.waitAudio(musicPlaying, 8000);
  const backLevel = await game.peak(1500);
  check(stillQuiet < SILENCE_RMS && musicPlaying(back) && backLevel > SILENCE_RMS, 'возврат на вкладку: экран паузы молчит, после «Продолжить» звук есть', `на паузе ${stillQuiet.toExponential(2)}, после ${backLevel.toExponential(2)}`);

  // перезагрузка посреди сессии: прогресс на месте, game_ready снова один раз
  await game.tap(TAP.sound); // выключить звук: поле sound уходит в сейв на потере фокуса
  await sleep(200);
  await game.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await sleep(400);
  await game.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await sleep(300);
  const before = await game.save();
  const reloaded = await game.reload();
  await sleep(2500);
  save = await game.save();
  check(reloaded && before !== null && JSON.stringify(save) === JSON.stringify(before) && save.species?.[config.onboarding.firstBodySpeciesId] === 1 && save.sound === false, 'перезагрузка посреди сессии: сейв тот же (карточка и выключенный звук на месте)', JSON.stringify({ species: save?.species, sound: save?.sound }));
  check(game.count('message game_ready') === 2, 'после перезагрузки game_ready снова ровно один раз (две загрузки — два сообщения)', String(game.count('message game_ready')));
  // игра показывает прогресс из сейва: кнопка «Атлас» (появляется с первой карточкой) нарисована, звук выключен
  await game.tap({ x: 20, y: 500 });
  await sleep(1500);
  const shot = decodePng(await game.page.screenshot());
  check(brightPixels(shot, boxInWindow(HUD_BOXES.atlas, BASE.width, BASE.height), 1) >= MIN_BRIGHT, 'после перезагрузки игра показывает прогресс: кнопка «Атлас» на экране');
  const mutedAudio = await game.audio();
  const mutedLevel = await game.peak(800);
  check(!musicPlaying(mutedAudio) && mutedLevel < SILENCE_RMS, 'после перезагрузки звук остаётся выключенным игроком', `уровень ${mutedLevel.toExponential(2)}`);

  const storage = await storageCalls(game);
  check(storage.game.length === 0, 'ноль обращений игры к Web Storage, IndexedDB и cookies', `игра: ${storage.game.join(', ') || '0'}; сам Bridge: ${storage.bridge}; прочее: ${storage.other.join(', ') || '0'}`);
  await game.close();
}

/** Обращения к хранилищам по стеку: код игры (dist/assets/*.js) или playgama-bridge.js. */
async function storageCalls(game) {
  return game.page.evaluate(() => {
    const calls = window.__audit.storage;
    const isBridge = (c) => c.stack.includes('playgama-bridge.js');
    const isGame = (c) => !isBridge(c) && /\/assets\/[^\s)]+\.js/.test(c.stack);
    return { game: calls.filter(isGame).map((c) => c.what), bridge: calls.filter(isBridge).length, other: calls.filter((c) => !isBridge(c) && !isGame(c)).map((c) => c.what) };
  });
}

// ====================== 2. Платформа выключила звук до старта ======================
async function mutedStartChecks() {
  console.log('\n# Старт при isAudioEnabled = false');
  const game = await openGame({ probe: { audioDisabled: true } });
  const ready = await game.load();
  const patched = await game.page.evaluate(() => ({ patched: window.__audit.bridgePatched, enabled: window.bridge.platform.isAudioEnabled }));
  check(ready && patched.patched && patched.enabled === false, 'Bridge отвечает isAudioEnabled = false до старта игры', JSON.stringify(patched));
  let peak = 0;
  await game.tap(TAP.firstBody);
  peak = Math.max(peak, await game.peak(1500));
  await game.tap(TAP.pause);
  await sleep(300);
  await game.tap(TAP.resume);
  peak = Math.max(peak, await game.peak(2500));
  await game.tap(TAP.sound); // кнопка звука причину «платформа» не снимает
  await sleep(200);
  await game.tap(TAP.sound);
  peak = Math.max(peak, await game.peak(2000));
  const audio = await game.audio();
  trace('muted start', JSON.stringify(audio));
  check((await game.save())?.species?.[config.onboarding.firstBodySpeciesId] === 1, 'игра при этом идёт: первое тело лопнуто');
  check(audio.sfxStarts === 0 && !audio.playing && audio.media.every((m) => m.time === 0), 'ни один эффект и ни один трек не запущен', JSON.stringify({ sfxStarts: audio.sfxStarts, media: audio.media }));
  check(peak < SILENCE_RMS, 'на выходе тишина всё время, кнопка звука её не снимает', peak.toExponential(2));
  await game.close();
}

// ====================== 3. Реклама на mock: rewarded и interstitial ======================
async function adChecks() {
  console.log('\n# Реклама (mock-показы на объекте Bridge)');
  const game = await openGame({ probe: { mockAds: true } });
  await game.load();
  // сейв игрока после первого прыжка с полным зарядом: кнопка «Новый вид» готова, закрытие атласа зовёт interstitial
  const threshold = config.discovery.chargeThreshold;
  await game.setSave({ v: 1, dust: 50, charge: threshold, sectors: [1], sector: 1, species: { [config.onboarding.firstBodySpeciesId]: 1 }, flags: { tapHint: true, atlasHint: true, jumpHint: true, firstJump: true } });
  const ready = await game.reload();
  await sleep(1200);
  check(ready && (await game.page.evaluate(() => window.__audit.bridgePatched)), 'игра стартовала с mock-рекламой (rewarded поддержан)');

  // rewarded «Новый вид»
  let from = game.journal.length;
  await game.tap(TAP.discovery);
  const rewardedDone = await game.waitFor((l) => l.startsWith('result rewarded discovery:'), { from, timeoutMs: 12000 });
  await sleep(600);
  const rewardedLines = game.journal.slice(from).filter((l) => /rewarded/.test(l));
  trace('rewarded', rewardedLines.join(' | '));
  check(rewardedDone && rewardedLines[0] === 'rewarded discovery: show' && rewardedLines.includes('result rewarded discovery: watched'), 'rewarded: кнопка «Новый вид» → showRewarded(discovery) → исход watched', rewardedLines.join(' | '));
  let save = await game.save();
  check(save?.charge === 0 && save?.discoveryPending === true, 'rewarded: награда выдана и сохранена (заряд 0, discoveryPending в сейве)', JSON.stringify({ charge: save?.charge, discoveryPending: save?.discoveryPending }));
  check((await game.framesIn(600)) > 10, 'после rewarded игра идёт сама');

  // перезагрузка с невостребованной наградой: флаг на месте
  await game.reload();
  await sleep(800);
  save = await game.save();
  check(save?.discoveryPending === true, 'награда «Новый вид» переживает перезагрузку', JSON.stringify({ discoveryPending: save?.discoveryPending }));

  // interstitial: закрытие атласа после первого прыжка
  from = game.journal.length;
  await game.tap(TAP.atlas);
  await sleep(900);
  await game.tap(TAP.close);
  const interDone = await game.waitFor((l) => l.startsWith('result interstitial atlasClose:'), { from, timeoutMs: 12000 });
  await sleep(600);
  const interLines = game.journal.slice(from).filter((l) => /interstitial/.test(l));
  trace('interstitial', interLines.join(' | '));
  check(interDone && interLines[0] === 'interstitial atlasClose: show' && interLines.includes('state interstitial: opened') && interLines.includes('state interstitial: closed'), 'interstitial: закрытие атласа → showInterstitial(atlasClose) → opened → closed', interLines.join(' | '));
  check((await game.framesIn(600)) > 10, 'после interstitial игра идёт сама');
  const ads = await game.page.evaluate(() => window.__audit.ads);
  trace('mock ads', ads.join(' '));
  const storage = await storageCalls(game);
  check(storage.game.length === 0, 'реклама: ноль обращений игры к Web Storage, IndexedDB и cookies', `игра: ${storage.game.join(', ') || '0'}; сам Bridge: ${storage.bridge}`);
  await game.close();
}

// ====================== 3а. Чужая реклама ======================
/** Показ рекламы самим Bridge (mock) в обход игры — так делает QA Tool: пока окно открыто, игра стоит и молчит. */
async function foreignAdChecks() {
  console.log('\n# Чужая реклама (showRewarded / showInterstitial самого Bridge, игра их не заказывала)');
  const WINDOW_MS = 4000;
  // на каждый вид рекламы своя страница: Bridge держит «показ идёт» отдельно и после rewarded с поздней наградой interstitial не пускает
  for (const kind of ['rewarded', 'interstitial']) {
    const game = await openGame({ probe: { mockAds: true } });
    await game.load();
    await game.tap(TAP.firstBody);
    await sleep(800);
    const music = await game.waitAudio(musicPlaying, 20000);
    check(musicPlaying(music), `${kind}: перед показом музыка играет и цикл идёт`, JSON.stringify({ media: music.media }));
    await game.page.evaluate((ms) => { window.__audit.adTimings = { opened: 80, closed: ms, rewarded: ms + 150 }; }, WINDOW_MS);
    const seenBefore = await game.page.evaluate(() => window.__audit.ads.length);
    const setsBefore = await game.page.evaluate(() => window.__audit.sets.length);
    const from = game.journal.length;
    await game.page.evaluate((k) => (k === 'rewarded' ? window.bridge.advertisement.showRewarded('foreign') : window.bridge.advertisement.showInterstitial('foreign')), kind);
    // окно открылось: ждём состояние opened на объекте Bridge
    const opened = await game.page.waitForFunction((n) => window.__audit.ads.slice(n).includes('opened'), seenBefore, { timeout: 5000 }).then(() => true, () => false);
    await sleep(500); // плавное глушение звука и остановка кадра
    const frames = await game.framesIn(800);
    const level = await game.peak(800);
    const during = await game.audio();
    const setsDuring = (await game.page.evaluate(() => window.__audit.sets.length)) - setsBefore;
    const windowLines = game.journal.slice(from).filter((l) => l.startsWith('ad window'));
    trace(kind, JSON.stringify({ frames, level, windowLines }));
    trace('journal', game.journal.slice(from).join(' | '));
    check(opened && windowLines.includes(`ad window open (${kind} opened)`), `${kind}: игра увидела открытое окно чужой рекламы (журнал «ad window open»)`, windowLines.join(' | '));
    check(frames <= 2, `${kind}: пока окно открыто, цикл игры стоит`, `кадров за 0,8 с: ${frames}`);
    check(level < SILENCE_RMS && !musicPlaying(during), `${kind}: пока окно открыто, звука нет`, `уровень ${level.toExponential(2)}, музыка играет: ${during.playing}`);
    check(setsDuring === 0, `${kind}: пока окно открыто, ни одного bridge.storage.set`, String(setsDuring));
    const closed = await game.page.waitForFunction((n) => window.__audit.ads.slice(n).includes('closed'), seenBefore, { timeout: WINDOW_MS + 5000 }).then(() => true, () => false);
    await sleep(1000);
    const framesAfter = await game.framesIn(600);
    const back = await game.waitAudio(musicPlaying, 10000);
    const levelAfter = await game.peak(1500);
    const closedLines = game.journal.slice(from).filter((l) => l.startsWith('ad window'));
    trace('journal after', game.journal.slice(from).join(' | '));
    check(closed && closedLines.some((l) => l.startsWith('ad window closed')), `${kind}: игра увидела закрытие окна (журнал «ad window closed»)`, closedLines.join(' | '));
    check(framesAfter > 10, `${kind}: после closed игра идёт сама, без тапа`, `кадров за 0,6 с: ${framesAfter}`);
    check(musicPlaying(back) && levelAfter > SILENCE_RMS, `${kind}: после closed звук вернулся`, `уровень ${levelAfter.toExponential(2)}`);
    await sleep(config.ads.lateRewardMs + 500);
    const save = await game.save();
    check(save?.species?.[config.onboarding.firstBodySpeciesId] === 1 && save?.discoveryPending !== true, `${kind}: чужая реклама награды игре не дала (сейв: карточка на месте, награды нет)`);
    await game.close();
  }
}

// ====================== 4. Окна ======================
/** Яркий пиксель: белые иконки и текст HUD на тёмном фоне. */
const BRIGHT = 170;
const MIN_BRIGHT = 12;

/** Число ярких пикселей скриншота внутри коробки (CSS px), k — пикселей скриншота на CSS px. */
function brightPixels(png, box, k) {
  let count = 0;
  for (let y = Math.ceil(box.y * k); y < Math.floor((box.y + box.height) * k); y++) {
    for (let x = Math.ceil(box.x * k); x < Math.floor((box.x + box.width) * k); x++) {
      const [r, g, b] = png.at(x, y);
      if (Math.min(r, g, b) >= BRIGHT) count += 1;
    }
  }
  return count;
}

/** Медиана по каналам для точек (звёзды и частицы на краю не должны ломать проверку). */
function medianColor(png, points) {
  const channel = (i) => {
    const values = points.map(([x, y]) => png.at(x, y)[i]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  };
  return [channel(0), channel(1), channel(2)];
}

/**
 * Фон на всё окно: цвет у каждого края — градиент темы для этой высоты окна (верх → низ), а не чёрная или
 * одноцветная полоса. Допуск учитывает виньетку, туманность и свечение темы; тело, пролетающее у края в момент
 * снимка, полосой не считается (оно светлее фона, полоса — темнее).
 */
function edgeFill(png, theme) {
  const top = hex(theme.top);
  const bottom = hex(theme.bottom);
  const expected = (y) => top.map((c, i) => c + (bottom[i] - c) * (y / (png.height - 1)));
  const W = png.width;
  const H = png.height;
  const inset = Math.max(2, Math.round(W / 400));
  const run = (fixed, along, count = 9) => Array.from({ length: count }, (_, i) => along(fixed, i - Math.floor(count / 2)));
  const samples = [];
  for (const fy of [0.3, 0.6, 0.9, 0.985]) {
    const y = Math.round((H - 1) * fy);
    for (const [edge, x] of [['левый', inset], ['правый', W - 1 - inset]]) samples.push({ edge, name: `${edge} край, ${Math.round(fy * 100)}% высоты`, y, color: medianColor(png, run(x, (fx, d) => [fx, y + d * 3])) });
  }
  for (const fx of [0.03, 0.5, 0.97]) {
    const x = Math.round((W - 1) * fx);
    for (const [edge, y] of [['верхний', inset], ['нижний', H - 1 - inset]]) samples.push({ edge, name: `${edge} край, ${Math.round(fx * 100)}% ширины`, y, color: medianColor(png, run(y, (fy, d) => [x + d * 3, fy])) });
  }
  const TOLERANCE = 34;
  const bad = [];
  const lighter = new Map();
  for (const s of samples) {
    const want = expected(s.y);
    const diff = s.color.map((c, i) => c - want[i]);
    const report = `${s.name}: ${s.color.join(',')} вместо ≈${want.map(Math.round).join(',')}`;
    // темнее градиента — полоса (чёрная или цвета верха темы); светлее — тело или частица, пролетающие у края:
    // на один край допускается одна такая проба
    if (Math.min(...diff) < -TOLERANCE) bad.push(report);
    else if (Math.max(...diff) > TOLERANCE) lighter.set(s.edge, [...(lighter.get(s.edge) ?? []), report]);
  }
  for (const reports of lighter.values()) if (reports.length > 1) bad.push(...reports);
  // низ окна заметно светлее верха: градиент дотянут до самого края, а не обрывается полосой цвета верха
  const low = samples.filter((s) => s.y > H * 0.95).map((s) => s.color);
  const reachesBottom = low.every((c) => Math.max(...c.map((v, i) => Math.abs(v - top[i]))) > 12);
  return { ok: bad.length === 0 && reachesBottom, bad, reachesBottom, samples: samples.length };
}

async function pageLayout(game) {
  return game.page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const r = canvas?.getBoundingClientRect();
    const doc = document.documentElement;
    return {
      inner: { w: window.innerWidth, h: window.innerHeight },
      scroll: { w: Math.max(doc.scrollWidth, document.body.scrollWidth), h: Math.max(doc.scrollHeight, document.body.scrollHeight) },
      offset: { x: window.scrollX, y: window.scrollY },
      canvas: r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null,
      canvases: document.querySelectorAll('canvas').length,
    };
  });
}

const noScroll = (l) => l.scroll.w <= l.inner.w && l.scroll.h <= l.inner.h && l.offset.x === 0 && l.offset.y === 0;
const canvasFills = (l) => l.canvas !== null && Math.abs(l.canvas.x) <= 0.5 && Math.abs(l.canvas.y) <= 0.5 && Math.abs(l.canvas.w - l.inner.w) <= 1 && Math.abs(l.canvas.h - l.inner.h) <= 1;

async function windowChecks() {
  console.log('\n# Окна');
  mkdirSync(SHOTS, { recursive: true });
  const theme = themes[0];
  for (const win of WINDOWS) {
    const label = `${win.width}×${win.height}`;
    const viewport = { width: win.width, height: win.height };
    const game = await openGame({ viewport, dpr: win.dpr });
    const ready = await game.load();
    await sleep(500);
    await game.tap(tapPointsFor(win.width, win.height).firstBody);
    await sleep(700);
    const save = await game.save();
    // тост «Открытие» уходит через 2 с игрового времени (в headless оно идёт медленнее): в кадре остаётся чистый HUD
    await sleep(4500);
    const layout = await pageLayout(game);
    trace(label, JSON.stringify(layout));
    check(ready && save?.species?.[config.onboarding.firstBodySpeciesId] === 1, `${label}: игра стартует, тап по первому телу попадает (зона по центру окна)`);
    check(noScroll(layout), `${label}: страница без прокрутки`, `документ ${layout.scroll.w}×${layout.scroll.h} в окне ${layout.inner.w}×${layout.inner.h}`);
    check(canvasFills(layout) && layout.canvases === 1, `${label}: холст занимает всё окно`, JSON.stringify(layout.canvas));

    const file = resolve(SHOTS, `window-${win.width}x${win.height}.png`);
    const buffer = await game.page.screenshot();
    writeFileSync(file, buffer);
    const png = decodePng(buffer);
    const k = png.width / win.width;
    const clipped = [];
    const missing = [];
    for (const [name, box] of Object.entries(hudBoxesFor(win.width, win.height))) {
      const css = boxInWindow(box, win.width, win.height);
      if (!insideWindow(css, win.width, win.height)) clipped.push(name);
      else if (brightPixels(png, css, k) < MIN_BRIGHT * k * k) missing.push(name);
    }
    check(clipped.length === 0 && missing.length === 0, `${label}: HUD не обрезан — пауза, пыль, звук, чип сектора, «Атлас», «Темы» целиком в окне и нарисованы`, [clipped.length ? `за краем: ${clipped.join(', ')}` : '', missing.length ? `не видны: ${missing.join(', ')}` : ''].filter(Boolean).join('; '));
    const fill = edgeFill(png, theme);
    check(fill.ok, `${label}: фон на всё окно, без чёрных и одноцветных полос (${fill.samples} проб по краям)`, fill.bad.join('; ') || (fill.reachesBottom ? '' : 'градиент не доходит до низа окна'));
    console.log(`  скриншот: ${relative(ROOT, file)} (${png.width}×${png.height})`);

    // поворот и смена размера окна: страница не вылезает за окно, холст перестраивается
    if (win.width === 412) {
      for (const size of [{ width: 915, height: 412 }, viewport]) {
        await game.page.setViewportSize(size);
        await sleep(700);
        const turned = await pageLayout(game);
        check(noScroll(turned) && canvasFills(turned), `${label} → ${size.width}×${size.height}: после смены размера окна без прокрутки, холст на всё окно`, JSON.stringify({ scroll: turned.scroll, canvas: turned.canvas }));
      }
    }
    await game.close();
  }
}

/** Ф27: атлас и «Темы» в ландшафте (1280×720, 844×390): открываются, закрываются, без console.error. */
async function landscapeScreenChecks() {
  console.log('\n# Атлас и «Темы» в ландшафте');
  for (const size of [{ width: 1280, height: 720 }, { width: 844, height: 390 }]) {
    const label = `${size.width}×${size.height}`;
    const errorsBefore = consoleErrors.length;
    const game = await openGame({ viewport: size, dpr: 1 });
    const ready = await game.load();
    await sleep(800);
    const pts = tapPointsFor(size.width, size.height);
    const close = closePointInWindow(size.width, size.height);
    await game.tap(pts.atlas);
    await sleep(900);
    const atlasFrames = await game.framesIn(500);
    await game.page.mouse.click(close.x, close.y);
    await sleep(700);
    const win = boxInWindow(hudBoxesFor(size.width, size.height).themes, size.width, size.height);
    await game.page.mouse.click(win.x + win.width / 2, win.y + win.height / 2);
    await sleep(900);
    const themesFrames = await game.framesIn(500);
    await game.page.mouse.click(close.x, close.y);
    await sleep(700);
    const after = await game.framesIn(500);
    check(ready && atlasFrames > 3 && themesFrames > 3 && after > 3, `${label}: атлас и «Темы» открываются и закрываются, игра идёт`, JSON.stringify({ atlasFrames, themesFrames, after }));
    check(consoleErrors.length === errorsBefore, `${label}: при открытии атласа и «Тем» нет console.error`, consoleErrors.slice(errorsBefore).join(' | '));
    await game.close();
  }
}

try {
  console.log(`# release-audit · Cosmo Coast ${version} · dist/ через vite preview (${ORIGIN})`);
  await sessionChecks();
  await mutedStartChecks();
  await adChecks();
  await foreignAdChecks();
  await windowChecks();
  await landscapeScreenChecks();
  console.log('\n# Общее по всем страницам аудита');
  check(foreignRequests.length === 0, 'ноль запросов за пределы origin', [...new Set(foreignRequests)].join(', '));
  check(failedRequests.length === 0, 'ноль неудачных запросов', [...new Set(failedRequests)].join(', '));
  check(consoleErrors.length === 0, 'ноль console.error и необработанных ошибок', [...new Set(consoleErrors)].join(' | '));
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
const passed = results.length - failed;
console.log(`\nrelease-audit: ${failed === 0 ? 'зелёный' : 'КРАСНЫЙ'} — ${passed}/${results.length} проверок`);
process.exit(failed ? 1 : 0);
