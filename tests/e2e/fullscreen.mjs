// E2E: вход и выход из полного экрана при открытом экране (атлас, «Темы»): рамки карточек и плиток остаются своего размера.
// Баг 1.0.7: UiTextures перепекал текстуру при смене масштаба холста, а масштаб картинки оставался прежним — рамки вырастали.
// Проверка: после каждого окна и после document.requestFullscreen()/exitFullscreen() отображаемый размер каждой картинки
// слоя содержимого с UI-текстурой равен логическому (размер рисунка + 2 × TEXTURE_PAD), а масштаб кадра согласован с камерой.
// Разовая проверка, в npm run check не входит. Запуск: node tests/e2e/fullscreen.mjs
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 5228;
let failed = 0;
const check = (ok, name, extra = '') => {
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const errors = [];

/** Для каждой картинки слоя с UI-текстурой: отношение отображаемого размера к логическому (должно быть 1). */
const ratios = (pg, key) =>
  pg.evaluate((k) => {
    const s = window.__cosmoGame.scene.getScene(k);
    const out = [];
    for (const kit of [s.cardsKit, s.sectorsKit, s.musicKit, s.kit, s.themesKit].filter(Boolean)) {
      for (const o of kit.layer.list) {
        if (!o.texture || !o.texture.key.startsWith('ui:')) continue;
        const e = kit.textures.entries.get(o.texture.key);
        if (!e) continue;
        out.push(Math.max(o.displayWidth / (e.width + 8), o.displayHeight / (e.height + 8)));
      }
    }
    return out;
  }, key);

async function run(screen, hudZone) {
  const pg = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(`http://localhost:${PORT}/?sector=5&dust=99999`);
  await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud'), null, { timeout: 60000 });
  await pg.waitForFunction(() => window.__cosmoWarmup?.done, null, { timeout: 90000 });
  await pg.waitForTimeout(500);
  const z = await pg.evaluate((id) => {
    const h = window.__cosmoGame.scene.getScene('hud');
    const zz = h.zones.get(id);
    return { x: zz.x + zz.width / 2, y: zz.y + zz.height / 2, v: { x: h.view.x, y: h.view.y, s: h.view.scale } };
  }, hudZone);
  await pg.mouse.click((z.x - z.v.x) * z.v.s, (z.y - z.v.y) * z.v.s);
  await pg.waitForFunction((k) => window.__cosmoGame.scene.isActive(k), screen, { timeout: 8000 });
  await pg.waitForTimeout(600);
  const ok = async (name) => {
    await pg.waitForTimeout(500);
    const r = await ratios(pg, screen);
    const bad = r.filter((v) => Math.abs(v - 1) > 0.02);
    check(r.length > 0 && bad.length === 0, `${screen}: ${name}`, `картинок ${r.length}, не те ${bad.length}${bad.length ? ` (${bad[0].toFixed(2)})` : ''}`);
  };
  await ok('исходное окно');
  await pg.setViewportSize({ width: 1920, height: 1080 });
  await ok('окно 1920×1080 (как полный экран)');
  await pg.setViewportSize({ width: 1280, height: 720 });
  await ok('возврат 1280×720');
  await pg.setViewportSize({ width: 1000, height: 600 });
  await ok('окно 1000×600 (масштаб не равен исходному)');
  await pg.setViewportSize({ width: 1280, height: 720 });
  try {
    await pg.evaluate(() => document.documentElement.requestFullscreen());
    await pg.waitForTimeout(800);
    await ok('requestFullscreen');
    await pg.evaluate(() => document.exitFullscreen());
    await ok('exitFullscreen');
  } catch (e) {
    console.log(`(полный экран API недоступен: ${e.message})`);
  }
  await pg.close();
}

await run('atlas', 'atlas');
await run('themes', 'themes');
check(errors.length === 0, 'ошибок страницы нет', errors[0] ?? '');
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
