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
const { config, species: speciesList } = await server.ssrLoadModule('/src/data/index.ts');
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

// ---------- Ф22б: новые виды с головой (comet-far с hx 80, meteor-shower, ★ meteor-glass) ----------
// ★ meteor-glass своим ходом приходит редко (доля ★ 3% на 22 вида), поэтому вид подставляется в странице:
// следующий обычный спавн берёт заданный вид (обёртка над Spawner.chooseSpecies, в src ничего не меняется).
const forceSpecies = (pg, id) =>
  pg.evaluate((want) => {
    const core = window.__cosmoGame.scene.getScene('game').deps.session.core;
    const sp = core.spawner;
    if (!sp.__f22orig) {
      sp.__f22orig = sp.chooseSpecies;
      sp.chooseSpecies = function (ctx) {
        const w = window.__f22want;
        if (!w) return sp.__f22orig.call(this, ctx);
        window.__f22want = null;
        return { species: core.catalog.released.find((s) => s.id === w), forced: null };
      };
    }
    window.__f22want = want;
  }, id);

/** Тело вида speciesId с собранными головой и Rope-хвостом, возраст ≥ minAgeMs, голова в кадре. */
const waitSpecies = (pg, speciesId, minAgeMs) =>
  pg
    .waitForFunction(
      ([sid, age]) => {
        const s = window.__cosmoGame.scene.getScene('game');
        const specs = new Map(s.deps.session.core.bodySpecs().map((b) => [b.id, b]));
        const frames = new Map(s.deps.session.core.frames().map((f) => [f.id, f]));
        const t = s.bodies.tailDebug().find((x) => specs.get(x.id)?.speciesId === sid && x.head && x.tail === 'rope' && x.ageMs >= age);
        const f = t && frames.get(t.id);
        return f && f.x > 30 && f.x < 510 && f.y > 200 && f.y < 860 ? t.id : null;
      },
      [speciesId, minAgeMs],
      { timeout: 60000, polling: 50 },
    )
    .then((h) => h.jsonValue());

async function speciesPass(pg, speciesId) {
  const sp = speciesList.find((s) => s.id === speciesId);
  const label = `${speciesId} (hx ${sp.hx})`;
  // ждём, пока на сцене меньше maxBodies тел, иначе подменённый спавн придёт позже
  await forceSpecies(pg, speciesId);
  let id;
  try {
    id = await waitSpecies(pg, speciesId, 600);
  } catch {
    check(false, `${label}: тело появилось с головой и хвостом за 60 с`);
    return;
  }
  const look = await pg.evaluate((bid) => {
    const s = window.__cosmoGame.scene.getScene('game');
    const v = s.bodies.views.get(bid);
    const f = s.deps.session.core.frames().find((x) => x.id === bid);
    return {
      origin: [v.image.originX, v.image.originY],
      headKey: v.image.texture.key,
      tailKey: v.tail?.texture.key ?? null,
      image: [v.image.x, v.image.y],
      tail: [v.tail?.x ?? NaN, v.tail?.y ?? NaN],
      frame: f ? { x: f.x, y: f.y, hit: f.hitRadiusPx, side: f.boxSidePx } : null,
      palette: v.spec.paletteIndex,
    };
  }, id);
  check(Math.abs(look.origin[0] - sp.hx / 100) < 1e-6 && Math.abs(look.origin[1] - sp.hy / 100) < 1e-6, `${label}: origin головы = hx,hy / 100`, look.origin.join(', '));
  check(look.headKey === `${speciesId}:${look.palette}:head` && look.tailKey === `${speciesId}:${look.palette}:tail`, `${label}: текстуры «вид:палитра:head» и «…:tail»`, `${look.headKey} / ${look.tailKey}`);
  const near = (a, b) => Math.abs(a - b) < 6; // кадр ядра мог уйти на шаг вперёд
  check(look.frame && near(look.image[0], look.frame.x) && near(look.image[1], look.frame.y) && near(look.tail[0], look.frame.x) && near(look.tail[1], look.frame.y), `${label}: голова, хвост и центр зоны попадания в одной точке`, JSON.stringify({ image: look.image, tail: look.tail, frame: look.frame }));
  // лента хвоста: у головы 0, кончик в пределах амплитуды
  const n = tail.ropePoints;
  const ampMax = tail.waveAmp * 256 * (1 + tail.stretch) * (sp.kind === 'meteor' ? tail.meteorAmpFactor : 1);
  const samples = [];
  for (let i = 0; i < 4; i++) {
    samples.push(find(await snap(pg), id)?.points ?? []);
    await pg.waitForTimeout(150);
  }
  check(samples.every((p) => p.length === n && p[n - 1].x === 0 && p[n - 1].y === 0), `${label}: Rope из ${n} точек, у головы смещение 0`);
  const tipMax = Math.max(...samples.map((p) => Math.abs(p[0]?.y ?? 0)));
  check(tipMax <= ampMax + 1, `${label}: кончик хвоста в пределах waveAmp × длина${sp.kind === 'meteor' ? ' × meteorAmpFactor' : ''}`, `${tipMax.toFixed(1)} из ${ampMax.toFixed(1)} px`);
  // тап по голове: тело лопается, вспышка — в точке головы, по оси хвоста, радиус диска головы 13–19
  await pg.evaluate(() => {
    const s = window.__cosmoGame.scene.getScene('game');
    window.__f22pops = [];
    if (!s.fx.__f22orig) {
      s.fx.__f22orig = s.fx.pop;
      s.fx.pop = function (arg) {
        window.__f22pops.push({ kind: arg.kind, x: arg.x, y: arg.y, side: arg.boxSidePx, disc: arg.discRadiusPx, axis: arg.tailAxis ?? null });
        return s.fx.__f22orig.call(this, arg);
      };
    }
  });
  const res = await pg.evaluate((bid) => {
    const s = window.__cosmoGame.scene.getScene('game');
    const f = s.deps.session.core.frames().find((x) => x.id === bid);
    if (!f) return null;
    // тап на краю зоны попадания со стороны движения (дальше от хвоста): зона — круг вокруг головы
    const v = Math.hypot(f.vx, f.vy) || 1;
    const k = f.hitRadiusPx * 0.9;
    const x = f.x + (f.vx / v) * k;
    const y = f.y + (f.vy / v) * k;
    const popped = s.deps.session.run((core) => core.tap(x, y)).some((e) => e.type === 'BodyPopped' && e.id === bid);
    return { popped, head: { x: f.x, y: f.y }, side: f.boxSidePx };
  }, id);
  check(res?.popped === true, `${label}: тап у края зоны попадания перед головой лопает тело`);
  await pg.waitForTimeout(80);
  const pops = await pg.evaluate(() => window.__f22pops);
  const pop = pops.at(-1);
  const discUnits = Math.min(19, Math.max(13, sp.hit_r));
  check(
    pop && res && Math.hypot(pop.x - res.head.x, pop.y - res.head.y) < 6 && pop.axis !== null && Math.abs(pop.disc - (pop.side * discUnits) / 100) < 0.5,
    `${label}: вспышка в точке головы, по оси хвоста, радиус диска ${discUnits} ед.`,
    JSON.stringify(pop ?? null),
  );
  await pg.waitForTimeout(200);
  check(!find(await snap(pg), id), `${label}: после лопания головы и хвоста нет`);
}

/** Края текстур хвоста 256×128: левый столбец с непрозрачными пикселями и нет ли их на кромке (обрезка). */
async function tailEdges(pg) {
  const rows = await pg.evaluate(() => {
    const s = window.__cosmoGame.scene.getScene('game');
    const out = [];
    for (const key of s.textures.getTextureKeys().filter((k) => k.endsWith(':tail')).sort()) {
      const src = s.textures.get(key).getSourceImage();
      const c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(src, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
      let left = width;
      let right = -1;
      let top = height;
      let bottom = -1;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          if (data[(y * width + x) * 4 + 3] > 8) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
      out.push({ key, w: width, h: height, left, right, top, bottom });
    }
    return out;
  });
  for (const r of rows) console.log(`  хвост ${r.key}: ${r.w}×${r.h}, непрозрачное x ${r.left}..${r.right}, y ${r.top}..${r.bottom}`);
  const touches = (r) => r.left <= 0 || r.top <= 0 || r.right >= r.w - 1 || r.bottom >= r.h - 1;
  const far = rows.filter((r) => r.key.startsWith('comet-far:'));
  check(far.length > 0 && !far.some(touches), 'хвост comet-far (длина 98 из 100) не касается кромки 256×128', far.map((r) => `${r.key}: x ${r.left}..${r.right}, y ${r.top}..${r.bottom}`).join('; '));
  // Наблюдение Ф22б (вопрос в штаб, данные Ф19): comet-fire — кончик шипа y −27 за viewBox (−25), comet-ghost — полукруг
  // у основания x 0..17 за кромкой головы (его закрывает голова). Не провал: печатаем, чтобы правку данных было видно.
  const clipped = rows.filter(touches);
  console.log(`  кромку 256×128 задевают: ${clipped.map((r) => r.key).join(', ') || 'никто'}`);
}

try {
  const pg0 = await open('sector=5&seed=19');
  for (const sid of ['comet-far', 'meteor-glass', 'meteor-shower']) await speciesPass(pg0, sid);
  await tailEdges(pg0);
  await pg0.close();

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
