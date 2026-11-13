// E2E Ф23: аудио-лаборатория — игра (?lab=1) и панель /audio-lab/ на одном dev-сервере, связь через канал Vite.
// 1) связь и имя устройства; 2) телеметрия ≥ 10 раз в секунду, спектр непустой при музыке; 3) «Музыка» глушит шину
// музыки; 4) «Ноты тапа» глушит ноты; 5) срез баса меняет частоту узла; 6) ловец частоты вставляется и снимается;
// 7) смена трека без покупки; 8) отметка «ТРЕСК ТУТ» (Пробел) и отчёт с нужными полями; 9) затухание при
// вытеснении: 12 нот подряд при 6 голосах — вытесненные звучавшие голоса затухают за evictFadeMs, а не обрываются.
// Состояние: игра — window.__cosmoAudio.debug() (поле lab), панель — window.__cosmoLabPanel.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f23.mjs
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 5223;
const BASE = `http://localhost:${PORT}`;
const config = JSON.parse(readFileSync(new URL('../../config.json', import.meta.url), 'utf8'));

let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const errors = [];
const watch = (pg, who) => {
  pg.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  pg.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${who}: ${m.text()}`);
  });
};

// окно игры 360×640: в облаке GL программный, и на 540×960 главный поток успевает лишь ≈ 10 оборотов в секунду —
// это предел среды, не телеметрии (на телефоне кадр короче); 360×640 — самое частое окно телефона в audit:release
const game = await browser.newPage({ viewport: { width: 360, height: 640 } });
watch(game, 'игра');
await game.goto(`${BASE}/?lab=1&seed=23&sector=5`);
const panel = await browser.newPage({ viewport: { width: 1280, height: 720 } });
watch(panel, 'панель');
await panel.goto(`${BASE}/audio-lab/`);

const audio = (fn) => game.evaluate(`(${fn})(window.__cosmoAudio.debug())`);
const lab = (fn) => panel.evaluate(`(${fn})(window.__cosmoLabPanel)`);
async function untilGame(fn, timeout = 10000) {
  try {
    await game.waitForFunction(`(${fn})(window.__cosmoAudio && window.__cosmoAudio.debug())`, null, { timeout, polling: 100 });
    return true;
  } catch {
    return false;
  }
}
async function untilPanel(fn, timeout = 10000) {
  try {
    await panel.waitForFunction(`window.__cosmoLabPanel && (${fn})(window.__cosmoLabPanel)`, null, { timeout, polling: 100 });
    return true;
  } catch {
    return false;
  }
}
const click = (sel) => panel.click(sel);

// 1) связь
await game.waitForFunction('window.__cosmoGame && window.__cosmoGame.isRunning', null, { timeout: 30000 });
check(await untilPanel((p) => p.selected() !== null), 'панель видит игру');
const linkText = await panel.textContent('.link');
check(/игра на связи: .*(Linux|Windows|Mac|Android)/.test(linkText ?? ''), 'имя устройства в панели', linkText ?? '');
check(await audio((d) => d.lab !== null), 'в игре лаборатория запущена (только при ?lab=1)');

// звук стартует по первому касанию
await game.mouse.click(180, 600);
check(await untilGame((d) => d.context === 'running' && d.sfxLoaded > 20 && d.lab && d.lab.graph !== null, 15000), 'контекст запущен, граф лаборатории собран');
check(await untilGame((d) => d.decks.some((k) => !k.paused && k.timeSec > 0.5), 15000), 'музыка играет');

// 2) телеметрия
const r0 = await lab((p) => p.received());
const g0 = await audio((d) => d.lab.sent);
await panel.waitForTimeout(2000);
const r1 = await lab((p) => p.received());
const g1 = await audio((d) => d.lab.sent);
check((r1 - r0) / 2 >= 10, 'телеметрия ≥ 10 раз в секунду', `панель ${((r1 - r0) / 2).toFixed(1)}/с, игра отправила ${((g1 - g0) / 2).toFixed(1)}/с`);
check(await untilPanel((p) => (p.games.get(p.selected())?.state?.spectrum ?? []).reduce((a, b) => a + b, 0) > 0), 'спектр непустой при музыке');
const detector = await lab((p) => p.games.get(p.selected()).state.clickDetector);
check(detector === 'ok', 'детектор щелчков работает (localhost — защищённый контекст)', detector);

// 3) «Музыка»
await click('[data-id=music]');
check(await untilGame((d) => d.lab.graph.musicBus < 0.01), '«Музыка» ВЫКЛ глушит шину музыки');
await click('[data-id=music]');
check(await untilGame((d) => d.lab.graph.musicBus > 0.99), '«Музыка» ВКЛ возвращает шину');

// 4) «Ноты тапа»
await click('[data-id=src-tap]');
check(await untilGame((d) => d.lab.applied && d.lab.applied.sources.tap === false), 'выключатель «Ноты тапа» дошёл до игры');
const played0 = await audio((d) => d.played);
await game.evaluate(() => window.__cosmoAudio.play('pop-note-C5', { source: 'tap' }));
await game.evaluate(() => window.__cosmoAudio.play('pop-note-E5', { source: 'motif' }));
const played1 = await audio((d) => d.played);
check(played1 - played0 === 1, '«Ноты тапа» ВЫКЛ: нота тапа не играет, мотив играет', `сыграно ${played1 - played0}`);
await click('[data-id=src-tap]');
await untilGame((d) => d.lab.applied.sources.tap === true);
await game.evaluate(() => window.__cosmoAudio.play('pop-note-C5', { source: 'tap' }));
check((await audio((d) => d.played)) - played1 === 1, '«Ноты тапа» ВКЛ: нота снова играет');

// 5) срез баса: ползунок до упора (400 Гц)
const setRange = (id, value) =>
  panel.evaluate(
    ([sel, v]) => {
      const input = document.querySelector(`[data-id="${sel}"]`);
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    [id, value],
  );
await setRange('hp-hz', 1000);
check(await untilGame((d) => Math.abs(d.lab.graph.highpassHz - 400) < 2), 'срез баса меняет частоту узла', `${await audio((d) => d.lab.graph.highpassHz.toFixed(1))} Гц`);
await click('[data-id=hp-on]');
check(await untilGame((d) => d.lab.graph.bypass.highpass === true), 'срез баса ВЫКЛ — узел в обходе');
await click('[data-id=preset-game]');
check(await untilGame(`(d) => Math.abs(d.lab.graph.highpassHz - ${config.audio.musicFilter.highpassHz}) < 1 && !d.lab.graph.bypass.highpass`), '«Как в игре сейчас» возвращает числа config');

// 6) ловец частоты
await click('[data-id=catcher-mode] button[data-value=cut]');
await click('[data-id=catcher-target] button[data-value=music]');
check(await untilGame((d) => d.lab.graph.catcher && d.lab.graph.catcher.type === 'peaking' && d.lab.graph.catcher.target === 'music' && d.lab.graph.catcher.gainDb < -10), 'ловец «вырезать» вставлен на музыку');
await click('[data-id=catcher-mode] button[data-value=band]');
check(await untilGame((d) => d.lab.graph.catcher && d.lab.graph.catcher.type === 'bandpass'), 'ловец «слушать только полосу» — bandpass');
await click('[data-id=catcher-mode] button[data-value=off]');
check(await untilGame((d) => d.lab.graph.catcher === null), 'ловец снят');

// 7) трек без покупки
await click('[data-id=track-moon-dust]');
check(await untilGame((d) => d.current === 'moon-dust'), 'смена трека без покупки');

// 8) отметка и отчёт (снимок берётся из последней телеметрии: ждём, пока в ней новый трек)
await untilPanel((p) => p.games.get(p.selected())?.state?.track === 'moon-dust');
await panel.keyboard.press('Space');
check(await untilPanel((p) => p.marks().length === 1), 'Пробел ставит отметку «ТРЕСК ТУТ»');
const report = await lab((p) => p.report());
const fields = ['Отметка 1', 'Трек: Лунная пыль', 'Отличия от игры', 'Уровень: пик', 'Пики спектра', 'Перегрузы', 'щелчки', 'fps', 'Буфер: interactive', 'Последние звуки', 'Устройство'];
const missing = fields.filter((f) => !report.includes(f));
check(missing.length === 0, 'отчёт собирает нужные поля', missing.join(', '));

// 9) затухание при вытеснении: только ноты, 12 нот подряд при maxVoices 6
await click('[data-id=preset-notes]');
await untilGame((d) => d.lab.graph.musicBus < 0.01);
const burst = () =>
  game.evaluate(async () => {
    const slots = ['pop-note-C4', 'pop-note-E4', 'pop-note-G4', 'pop-note-C5', 'pop-note-E5', 'pop-note-G5'];
    for (let i = 0; i < 12; i++) {
      window.__cosmoAudio.play(slots[i % slots.length], { source: 'tap' });
      await new Promise((r) => setTimeout(r, 40));
    }
  });
// рампы громкости к 0 на часах AudioContext: длительность = evictFadeMs (а не мгновенный stop)
await game.evaluate(() => {
  const proto = AudioParam.prototype;
  const ramp = proto.linearRampToValueAtTime;
  const hold = proto.setValueAtTime;
  const starts = new WeakMap();
  window.__ramps = [];
  // начало рампы — время setValueAtTime перед ней (часы контекста идут блоками, currentTime в момент вызова не годится)
  proto.setValueAtTime = function (value, t) {
    starts.set(this, { value, t });
    return hold.call(this, value, t);
  };
  proto.linearRampToValueAtTime = function (value, end) {
    const start = starts.get(this);
    if (value === 0 && start) window.__ramps.push({ from: start.value, ms: (end - start.t) * 1000 });
    return ramp.call(this, value, end);
  };
});
const before = await audio((d) => ({ ev: d.evictions, n: d.retired.length }));
await burst();
await game.waitForTimeout(300);
const after = await audio((d) => ({ ev: d.evictions, retired: d.retired, fadeMs: d.fadeMs, maxVoices: d.maxVoices }));
const evicted = after.retired.slice(-(after.ev - before.ev)).filter((r) => r.reason === 'evict');
check(after.maxVoices === config.audio.maxVoices && after.ev - before.ev >= 6, '12 нот при лимите голосов вытесняют старейшие', `вытеснено ${after.ev - before.ev}`);
check(evicted.length > 0 && evicted.every((r) => r.kind === 'fade' && r.fadeMs === config.audio.evictFadeMs && r.fromGain > 0), `вытеснение — затухание ${config.audio.evictFadeMs} мс от текущей громкости, не обрыв`, evicted.map((r) => `${r.kind}:${r.fadeMs}`).join(' '));
const config_fade = config.audio.evictFadeMs;
const ramps = await game.evaluate(() => window.__ramps);
const fadeRamps = ramps.filter((r) => r.from > 0 && Math.abs(r.ms - config_fade) < 0.5);
check(fadeRamps.length >= evicted.length, 'громкость вытесненных голосов идёт к 0 рампой', ramps.map((r) => `${r.from.toFixed(3)}→0 за ${r.ms.toFixed(1)} мс`).slice(0, 6).join(', '));
check(await untilGame((d) => d.voices <= d.maxVoices), 'голосов не больше лимита');
// для отчёта: щелчки детектора при затухании и при обрыве (fadeMs 0, как в 1.0.4)
const clicksOf = () => lab((p) => p.games.get(p.selected()).state.clicks);
const c0 = await clicksOf();
await burst();
await panel.waitForTimeout(500);
const c1 = await clicksOf();
await setRange('fade-ms', 0);
await untilGame((d) => d.fadeMs === 0);
await burst();
await panel.waitForTimeout(500);
const c2 = await clicksOf();
console.log(`  щелчки детектора на 12 нотах: затухание ${config.audio.evictFadeMs} мс — ${c1 - c0}, обрыв (0 мс) — ${c2 - c1}`);
check(await audio((d) => d.retired.slice(-3).every((r) => r.kind === 'stop')), 'затухание 0 мс — обрыв, как в 1.0.4 (перепараметр на лету)');
await click('[data-id=preset-game]');

check(errors.length === 0, 'нет ошибок в консоли', errors.slice(0, 5).join(' | '));

await browser.close();
await server.close();
console.log(failed === 0 ? 'Ф23: всё зелёное' : `Ф23: провалов ${failed}`);
process.exit(failed === 0 ? 0 : 1);
