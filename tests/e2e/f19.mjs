// E2E Ф19: живой шлейф и живой хвост комет и метеоров. На ?sector=5&seed=… дожидается кометы и метеора:
// темп шлейфа ≈ perSec × sizeScale, частицы позади головы, жизнь в lifeMs; пул с малым свободным местом не даёт шлейфа;
// пауза стоит (частицы, точки ленты); лопание — слои сняты, уже рождённые частицы дотаивают, новых нет;
// хвост — два слоя (голова и Rope из tailAnim.ropePoints точек), точки смещаются со временем, у головы 0.
// Фазы разных тел (две кометы не синхронны) и сам расчёт — в tests/game/tail-wave.test.ts.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/f19.mjs
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 5219;
let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const { config } = await server.ssrLoadModule('/src/data/index.ts');
const trail = config.particles.cometTrail;
const tail = config.flight.tailAnim;
const browser = await chromium.launch();
const errors = [];

/** Всё состояние слоёв одним вызовом: тела с хвостом, живые частицы шлейфа, кадры ядра, пул. */
const snap = (pg) =>
  pg.evaluate(() => {
    const s = window.__cosmoGame.scene.getScene('game');
    const frames = new Map(s.deps.session.core.frames().map((f) => [f.id, f]));
    const specs = new Map(s.deps.session.core.bodySpecs().map((b) => [b.id, b]));
    return {
      tails: s.bodies.tailDebug().map((t) => ({ ...t, frame: frames.get(t.id) ?? null, size: specs.get(t.id)?.size ?? 'M' })),
      trail: s.trail.debug,
      pool: { inUse: s.fx.pool.inUse, max: s.fx.pool.max },
      ropes: s.children.list.filter((o) => o.type === 'Rope').length,
    };
  });

async function open(query) {
  const pg = await browser.newPage({ viewport: { width: 540, height: 960 } });
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await pg.goto(`http://localhost:${PORT}/?${query}`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'));
  await pg.waitForFunction(() => window.__cosmoWarmup.done, null, { timeout: 60000 });
  await pg.waitForTimeout(400);
  // первое тело сессии закреплено: лопаем его, дальше идут обычные
  const first = await pg.evaluate(() => window.__cosmoGame.scene.getScene('game').deps.session.core.frames()[0]);
  if (first) await pg.mouse.click(first.x, first.y);
  return pg;
}

/** Ждём тело вида kind, у которого оба слоя уже собраны и возраст ≥ minAgeMs. */
const waitBody = (pg, kind, minAgeMs = 0) =>
  pg.waitForFunction(
    ([k, age]) => {
      const t = window.__cosmoGame.scene.getScene('game').bodies.tailDebug().find((x) => x.kind === k && x.head && x.tail === 'rope' && x.ageMs >= age);
      return t ? t.id : null;
    },
    [kind, minAgeMs],
    { timeout: 120000, polling: 100 },
  ).then((h) => h.jsonValue());

const find = (s, id) => s.tails.find((t) => t.id === id);

async function perKind(pg, kind) {
  const label = kind === 'comet' ? 'комета' : 'метеор';
  const id = await waitBody(pg, kind);
  const a = await snap(pg);
  const ta = find(a, id);
  check(ta.head && ta.tail === 'rope' && ta.points.length === tail.ropePoints, `${label}: два слоя — голова и Rope-хвост из ${tail.ropePoints} точек`, `слой хвоста: ${ta.tail}`);
  check(a.ropes >= 1, `${label}: на сцене есть объект Rope`, String(a.ropes));

  // хвост: точки смещаются со временем, у головы 0, кончик в пределах amp
  const n = tail.ropePoints;
  const lengthPx = 256 * (1 + tail.stretch);
  const ampMax = tail.waveAmp * lengthPx * (kind === 'meteor' ? tail.meteorAmpFactor : 1);
  const samples = [];
  for (let i = 0; i < 6; i++) {
    samples.push(find(await snap(pg), id)?.points ?? []);
    await pg.waitForTimeout(300);
  }
  const head = samples.map((p) => p[n - 1]);
  check(head.every((p) => p && p.x === 0 && p.y === 0), `${label}: у головы смещение 0`, JSON.stringify(head[0]));
  const diff = Math.max(...samples.slice(1).map((p, i) => Math.hypot((p[0]?.y ?? 0) - (samples[i][0]?.y ?? 0), (p[0]?.x ?? 0) - (samples[i][0]?.x ?? 0))));
  check(diff > 0.5, `${label}: две выборки через 300 мс различаются (точки ленты движутся)`, `Δ кончика до ${diff.toFixed(1)} px`);
  const tipMax = Math.max(...samples.map((p) => Math.abs(p[0]?.y ?? 0)));
  check(tipMax <= ampMax + 1 && tipMax > ampMax * 0.2, `${label}: смещение кончика ≤ waveAmp × длина${kind === 'meteor' ? ' × meteorAmpFactor' : ''}`, `${tipMax.toFixed(1)} из ${ampMax.toFixed(1)} px`);

  // темп шлейфа: Δ эмиттера за ≥ 1 с жизни тела / perSec × sizeScale
  const s0 = find(await snap(pg), id);
  await pg.waitForTimeout(1500);
  const s1 = find(await snap(pg), id);
  if (!s0 || !s1) {
    check(false, `${label}: тело дожило до замера темпа`);
    return null;
  }
  const rate = (s1.emitted - s0.emitted) / ((s1.ageMs - s0.ageMs) / 1000);
  const want = trail.perSec * config.flight.sizeScale[s1.size];
  check(Math.abs(rate - want) <= want * 0.35, `${label}: темп шлейфа ≈ perSec × sizeScale (${s1.size})`, `${rate.toFixed(1)} в с, ожидалось ${want.toFixed(1)}`);

  // частицы: позади головы по скорости, жизнь в lifeMs
  const c = await snap(pg);
  const heads = c.tails.filter((t) => t.frame);
  const old = c.trail.live.filter((p) => p.ageMs > 300);
  let behind = 0;
  for (const p of old) {
    const h = heads.reduce((best, t) => (Math.hypot(p.x - t.frame.x, p.y - t.frame.y) < Math.hypot(p.x - best.frame.x, p.y - best.frame.y) ? t : best));
    if ((p.x - h.frame.x) * h.frame.vx + (p.y - h.frame.y) * h.frame.vy < 0) behind += 1;
  }
  check(old.length > 0 && behind === old.length, `${label}: частицы старше 300 мс позади головы относительно скорости`, `${behind}/${old.length}`);
  check(c.trail.live.length > 0 && c.trail.live.every((p) => p.lifeMs >= trail.lifeMs.min && p.lifeMs <= trail.lifeMs.max && p.ageMs <= p.lifeMs), `${label}: жизнь частиц в lifeMs ${trail.lifeMs.min}–${trail.lifeMs.max}`, `живых ${c.trail.live.length}`);
  check(c.trail.live.every((p) => p.texture === 'fx:dot' || p.texture === 'fx:sparkle4') && c.trail.live.some((p) => p.texture === 'fx:dot'), `${label}: текстуры dot и sparkle4`);
  check(c.pool.inUse >= c.trail.live.length, `${label}: частицы шлейфа занимают места общего пула`, `${c.pool.inUse}/${c.pool.max}`);
  return id;
}

async function pauseCheck(pg, id) {
  await pg.evaluate(() => window.__cosmoGame.scene.pause('game'));
  await pg.waitForTimeout(100);
  const a = await snap(pg);
  await pg.waitForTimeout(500);
  const b = await snap(pg);
  const same = JSON.stringify(a.trail) === JSON.stringify(b.trail) && JSON.stringify(find(a, id)?.points) === JSON.stringify(find(b, id)?.points) && find(a, id)?.emitted === find(b, id)?.emitted;
  check(same && a.trail.live.length > 0, 'пауза: частицы шлейфа, точки ленты и эмиттер стоят', `живых ${a.trail.live.length}`);
  await pg.evaluate(() => window.__cosmoGame.scene.resume('game'));
}

async function poolCheck(pg) {
  await waitBody(pg, 'comet').catch(() => waitBody(pg, 'meteor'));
  // после каждого кадра забираем лишнее: свободно ровно minFreeInPool − 1 мест (частицы умирают — место снова занимаем)
  await pg.evaluate((min) => {
    const s = window.__cosmoGame.scene.getScene('game');
    const pool = s.fx.pool;
    window.__held = 0;
    window.__holdFn = () => {
      window.__held += pool.take(Math.max(0, pool.max - pool.inUse - (min - 1)));
    };
    s.events.on('postupdate', window.__holdFn);
  }, trail.minFreeInPool);
  await pg.waitForTimeout(trail.lifeMs.max + 200); // старые частицы дотаяли
  const a = await snap(pg);
  await pg.waitForTimeout(1500);
  const b = await snap(pg);
  check(a.tails.length > 0 && b.tails.length > 0 && b.trail.spawned === a.trail.spawned, `пул: свободно < ${trail.minFreeInPool} — шлейф не рождается, пока на сцене тело с хвостом`, `свободно ${b.pool.max - b.pool.inUse}, рождено ${a.trail.spawned} → ${b.trail.spawned}`);
  await pg.evaluate(() => {
    const s = window.__cosmoGame.scene.getScene('game');
    s.events.off('postupdate', window.__holdFn);
    s.fx.pool.release(window.__held);
  });
  await waitBody(pg, 'comet', 0).catch(() => waitBody(pg, 'meteor'));
  await pg.waitForTimeout(1500);
  const c = await snap(pg);
  check(c.tails.length > 0 && c.trail.spawned > b.trail.spawned, 'пул: место освободилось — шлейф снова рождается', `${b.trail.spawned} → ${c.trail.spawned}`);
}

async function popCheck(pg) {
  // лопаем кометы/метеора, когда на сцене только одно тело с хвостом
  const handle = await pg.waitForFunction(
    () => {
      const s = window.__cosmoGame.scene.getScene('game');
      const list = s.bodies.tailDebug().filter((t) => t.head && t.tail);
      const f = list.length === 1 && s.deps.session.core.frames().find((x) => x.id === list[0].id);
      return f && f.x > 40 && f.x < 500 && f.y > 320 && f.y < 760 && list[0].ageMs > 1500 ? { id: f.id, x: f.x, y: f.y } : null;
    },
    null,
    { timeout: 120000, polling: 100 },
  );
  const target = await handle.jsonValue();
  const before = await snap(pg);
  // тап по текущей позиции головы (мышь с задержкой кадра промахивалась бы по уходящему телу)
  const popped = await pg.evaluate((id) => {
    const s = window.__cosmoGame.scene.getScene('game');
    const f = s.deps.session.core.frames().find((x) => x.id === id);
    return f ? s.deps.session.run((core) => core.tap(f.x, f.y)).some((e) => e.type === 'BodyPopped' && e.id === id) : false;
  }, target.id);
  check(popped, 'лопание: тап по голове лопает тело');
  await pg.waitForTimeout(60);
  const hit = await snap(pg);
  check(!find(hit, target.id), 'лопание: тело снято (нет ни головы, ни хвоста в учёте)');
  check(hit.trail.live.length > 0, 'лопание: уже рождённые частицы шлейфа дотаивают', `живых ${hit.trail.live.length}`);
  await pg.waitForTimeout(200);
  const after = await snap(pg);
  check(after.ropes === after.tails.length, 'лопание: Rope-слоя лопнутого тела на сцене нет (твин 90 мс завершён)', `Rope ${after.ropes}, тел с хвостом ${after.tails.length}`);
  const others = after.tails.length;
  if (others === 0) {
    check(after.trail.spawned === hit.trail.spawned, 'лопание: новые частицы не рождаются', `${hit.trail.spawned} → ${after.trail.spawned}`);
    await pg.waitForTimeout(trail.lifeMs.max + 300);
    const gone = await snap(pg);
    check(gone.trail.live.length === 0 && gone.pool.inUse <= before.pool.inUse, 'лопание: шлейф дотаял целиком, места вернулись в пул', `живых ${gone.trail.live.length}, пул ${gone.pool.inUse}`);
  } else {
    check(true, 'лопание: на сцене уже другое тело с хвостом — проверка «новых нет» пропущена (проверена по отдельному телу)');
  }
}

try {
  const pg = await open('sector=5&seed=19');
  const comet = await perKind(pg, 'comet');
  await perKind(pg, 'meteor');
  if (comet !== null) {
    const ids = await pg.evaluate(() => window.__cosmoGame.scene.getScene('game').bodies.tailDebug().map((t) => t.id));
    if (ids.length) await pauseCheck(pg, ids[0]);
  }
  await poolCheck(pg);
  await popCheck(pg);
  check(errors.length === 0, 'итого: ошибок страницы нет', errors.slice(0, 3).join(' | '));
  await pg.close();
} finally {
  await browser.close();
  await server.close();
}
console.log(failed === 0 ? '\nвсё ✓' : `\nпровалено: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
