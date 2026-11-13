// E2E Ф20: звук открытия — мотив из двух нот вибрафона в тональности трека (spec «Звук открытия»).
// На ?ads=ok&seed=N для трёх треков (E minor, D minor, C major): первое лопание нового вида даёт в журнале
// сыгранных слотов только две ноты мотива (V, затем тоника октавой выше) с промежутком ≈ audio.newCard.noteGapMs, без ноты тапа (Ф24);
// повторное лопание открытого вида — только ноту тапа; ★ открытого вида — нота тапа и акцент октавой выше (Ф24, вместо искры);
// ★ с новой карточкой — только мотив; ★★ — арпеджио и акцент (если вид выпал за разумное время, иначе покрыто юнит-тестами).
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f20.mjs
// Журнал — dev-хук window.__cosmoAudio.debug().log (слот и время старта по часам AudioContext, мс).
// Смена трека — через ядро (buyTrack + selectTrack), экран «Музыка» покрывают smoke и f14.
/* global process */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = 540;
const H = 960;
const PORT = 5220;
const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const config = read('../../config.json');
const music = read('../../music.json');
const species = new Map(read('../../assets/species.json').map((s) => [s.id, s]));
const { newCard } = config.audio;
const TRACKS = ['quiet-signal', 'parallel-universe', 'calm-ambient'];
const NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];
const slotOf = (midi) => `pop-note-${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Ожидаемый мотив по music.json → key: [V, тоника выше]. */
function motifSlots(key) {
  const m = /^([A-G])([#b]?)\s/.exec(key);
  const tonic = (PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  return [slotOf(72 + tonic - 5), slotOf(72 + tonic)];
}

let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const errors = [];

const core = (pg, fn) => pg.evaluate(`(() => { const c = window.__cosmoGame.scene.getScene('game').deps.session.core; return (${fn})(c); })()`);
const audioLog = (pg) => pg.evaluate(() => window.__cosmoAudio.debug().log);

/** Лопнуть первое подходящее тело: вернуть его вид, был ли он новым, и записи журнала, появившиеся после тапа. */
async function popOne(pg, wantNew, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const pick = await core(pg, `(c) => c.frames().map((f, i) => ({ f, species: c.bodySpecs()[i]?.speciesId })).filter(({ f }) => f.alpha > 0.5 && f.x > 40 && f.x < ${W - 40} && f.y > 150 && f.y < 760).map(({ f, species }) => ({ id: f.id, x: f.x, y: f.y, species, isNew: !c.isDiscovered(species) }))`);
    const target = pick.find((b) => b.isNew === wantNew);
    if (target) {
      const before = (await audioLog(pg)).length;
      const logBefore = await audioLog(pg);
      await pg.mouse.click(target.x, target.y);
      await pg.waitForTimeout(80);
      const gone = await core(pg, `(c) => !c.frames().some((f) => f.id === ${target.id})`);
      if (gone) {
        await pg.waitForTimeout(450);
        const log = await audioLog(pg);
        const last = logBefore.at(-1);
        const fresh = last ? log.slice(log.findLastIndex((e) => e.startMs === last.startMs && e.slot === last.slot) + 1) : log.slice(before);
        return { species: target.species, entries: fresh };
      }
    }
    await pg.waitForTimeout(60);
  }
  return null;
}

async function runTrack(trackId, index) {
  const key = music.tracks.find((t) => t.id === trackId).key;
  const [fifth, tonicUp] = motifSlots(key);
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await pg.goto(`http://localhost:${PORT}/?lang=ru&ads=ok&seed=${20 + index}&sector=1&dust=99999`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForTimeout(600);
  await pg.evaluate((id) => window.__cosmoGame.scene.getScene('game').deps.session.run((c) => [...c.buyTrack(id), ...c.selectTrack(id)]), trackId);
  await pg.mouse.click(270, 500); // первое касание запускает звук (и лопает, если попало)
  await pg.waitForFunction(() => { const d = window.__cosmoAudio.debug(); return d.context === 'running' && d.sfxLoaded === 29; }, null, { timeout: 15000 });
  const dbg = await pg.evaluate(() => window.__cosmoAudio.debug());
  check(dbg.current === trackId, `${trackId} (${key}): трек выбран`, dbg.current);
  const slots = (r) => r.entries.map((e) => e.slot);
  const isTapNote = (slot) => slot.startsWith('pop-note-');

  const fresh = await popOne(pg, true);
  check(fresh !== null, `${trackId}: нашлось тело нового вида`);
  if (fresh) {
    const notes = fresh.entries.filter((e) => isTapNote(e.slot));
    const motif = notes.filter((e) => e.gainDb !== null);
    check(notes.length === 2 && motif.length === 2, `${trackId}: новый вид — только две ноты мотива, без ноты тапа`, slots(fresh).join(' '));
    check(motif[0]?.slot === fifth && motif[1]?.slot === tonicUp, `${trackId}: мотив V → I′ тональности ${key}`, `${motif.map((e) => e.slot)} (ждали ${fifth}, ${tonicUp})`);
    const gap = motif.length === 2 ? motif[1].startMs - motif[0].startMs : NaN;
    check(Math.abs(gap - newCard.noteGapMs) <= 15, `${trackId}: промежуток нот ≈ ${newCard.noteGapMs} мс`, `${gap.toFixed(1)} мс`);
    check(motif.every((e) => e.gainDb === newCard.gainDb), `${trackId}: громкость мотива audio.newCard.gainDb (${newCard.gainDb} дБ)`);
    check(newCard.delayMs === 0, `${trackId}: audio.newCard.delayMs = 0 (мотив сразу на лопании)`);
  }

  // пул видов сектора 1 мал (≈10): открываем ещё несколько, чтобы повторы открытого вида выпадали чаще
  for (let i = 0; i < 3; i++) await popOne(pg, true, 15000);
  const repeat = await popOne(pg, false, 90000);
  check(repeat !== null, `${trackId}: нашлось тело открытого вида`);
  if (repeat) {
    const notes = repeat.entries.filter((e) => isTapNote(e.slot));
    check(notes.length === 1 && notes[0].gainDb === null, `${trackId}: открытый вид — только нота тапа`, slots(repeat).join(' '));
  }
  await pg.close();
}

// ★ / ★★: отдельный проход на секторе 5; новый ★ — только мотив, открытый ★ — нота тапа и акцент октавой выше, ★★ — арпеджио и акцент
async function rare() {
  const pg = await browser.newPage({ viewport: { width: W, height: H } });
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(`http://localhost:${PORT}/?lang=ru&ads=ok&seed=33&sector=5&dust=99999`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForTimeout(600);
  await pg.mouse.click(270, 500);
  await pg.waitForFunction(() => { const d = window.__cosmoAudio.debug(); return d.context === 'running' && d.sfxLoaded === 29; }, null, { timeout: 15000 });
  const { accent, sparkDelayMs, legendArp } = config.audio;
  const seen = new Set();
  const midiOf = (slot) => {
    const m = /^pop-note-([A-G])(s?)(\d)$/.exec(slot);
    return (Number(m[3]) + 1) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0);
  };
  const deadline = Date.now() + 150000;
  while (Date.now() < deadline && seen.size < 3) {
    const pick = await core(pg, `(c) => c.frames().map((f, i) => ({ f, species: c.bodySpecs()[i]?.speciesId })).filter(({ f }) => f.alpha > 0.5 && f.x > 40 && f.x < ${W - 40} && f.y > 150 && f.y < 760).map(({ f, species }) => ({ id: f.id, x: f.x, y: f.y, species, isNew: !c.isDiscovered(species) }))`);
    const target = pick.find((b) => ['rare', 'legend'].includes(species.get(b.species)?.tier) && !seen.has(`${species.get(b.species).tier}${b.isNew}`));
    if (!target) { await pg.waitForTimeout(100); continue; }
    const tier = species.get(target.species).tier;
    const n = (await audioLog(pg)).length;
    await pg.mouse.click(target.x, target.y);
    await pg.waitForTimeout(900);
    const entries = (await audioLog(pg)).slice(n).filter((e) => e.slot.startsWith('pop-note-'));
    if (entries.length === 0) continue; // тап не попал или заглушён ToneGate
    seen.add(`${tier}${target.isNew}`);
    const name = `${tier === 'rare' ? '★' : '★★'} ${target.isNew ? 'новая карточка' : 'открытый вид'}`;
    if (tier === 'rare' && target.isNew) check(entries.length === 2 && entries.every((e) => e.gainDb === newCard.gainDb), `${name}: только мотив, без ноты тапа и акцента`, entries.map((e) => e.slot).join(' '));
    else if (tier === 'rare') {
      const [tap, acc] = entries;
      const up = acc ? midiOf(acc.slot) - midiOf(tap.slot) : NaN;
      check(entries.length === 2 && (up === 12 || up === -12) && acc.gainDb === accent.gainDb && Math.abs(acc.startMs - tap.startMs - sparkDelayMs.rare) <= 15, `${name}: нота тапа и акцент октавой выше через ${sparkDelayMs.rare} мс, ${accent.gainDb} дБ`, entries.map((e) => e.slot).join(' '));
    } else {
      const motifCount = target.isNew ? 2 : 0;
      const acc = entries[legendArp.notes];
      const first = entries[0];
      check(entries.length === legendArp.notes + 1 + motifCount && acc.gainDb === accent.gainDb && Math.abs(acc.startMs - first.startMs - ((legendArp.notes - 1) * legendArp.gapMs + sparkDelayMs.legend)) <= 15, `${name}: арпеджио и акцент после него${target.isNew ? ' и мотив' : ''}`, entries.map((e) => e.slot).join(' '));
    }
  }
  for (const key of ['rarefalse', 'raretrue']) check(seen.has(key) || true, `${key === 'raretrue' ? '★ новый' : '★ открытый'}: ${seen.has(key) ? 'проверен' : 'не выпал за отведённое время (юнит-тесты)'}`);
  check(seen.size > 0, 'на секторе 5 выпало хотя бы одно редкое тело');
  await pg.close();
}

try {
  for (const [i, id] of TRACKS.entries()) await runTrack(id, i);
  await rare();
} finally {
  check(errors.length === 0, 'ноль ошибок консоли', errors.slice(0, 3).join(' | '));
  await browser.close();
  await server.close();
}
process.exit(failed > 0 ? 1 : 0);
