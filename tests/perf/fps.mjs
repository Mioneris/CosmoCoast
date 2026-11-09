// Headless-замер fps (Ф4): dev-сервер Vite + Chromium из Playwright, режим ?bench=1 (7 тел всегда,
// пул частиц полный), окно ПК 1280×720. Разовый замер для отчёта, в npm run check не входит.
// Запуск: node tests/perf/fps.mjs [секунды=10]. Playwright не зависимость проекта: берётся из окружения
// (require('playwright') через NODE_PATH) — в облачной сессии он предустановлен.
// Печатает: rAF fps страницы, fps цикла Phaser, CPU-время шага (p50/p95/max), тела и частицы.
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const seconds = Number(process.argv[2] ?? 10);
const VIEWPORT = { width: 1280, height: 720 };
const CASES = [
  { name: 'bench: 7 тел + полный пул', query: '?bench=1' },
  { name: 'обычная игра, сектор 5', query: '?fps=1&sector=5' },
  { name: 'база: загрузочный экран без игры', query: '?hold=1&fps=1' },
];

const quantile = (xs, q) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  const page0 = await browser.newPage();
  const renderer = await page0.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'нет WebGL';
  });
  await page0.close();
  console.log(`Chromium ${browser.version()}, WebGL: ${renderer}, окно ${VIEWPORT.width}×${VIEWPORT.height}, DPR 1, ${seconds} с на случай`);
  for (const c of CASES) {
    const page = await browser.newPage({ viewport: VIEWPORT });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://localhost:5199/${c.query}`);
    await page.waitForTimeout(3000);
    const raf = await page.evaluate(
      (ms) =>
        new Promise((resolve) => {
          let frames = 0;
          let bodiesMin = Infinity;
          let particlesMin = Infinity;
          const t0 = performance.now();
          const step = () => {
            frames += 1;
            const f = window.__cosmoFrames;
            if (f) {
              bodiesMin = Math.min(bodiesMin, f.stats.bodies);
              particlesMin = Math.min(particlesMin, f.stats.particles);
            }
            if (performance.now() - t0 < ms) requestAnimationFrame(step);
            else resolve({ fps: frames / ((performance.now() - t0) / 1000), bodiesMin, particlesMin });
          };
          requestAnimationFrame(step);
        }),
      seconds * 1000,
    );
    const frames = await page.evaluate(() => {
      const f = window.__cosmoFrames;
      return f ? { samples: f.samples, phaserFps: f.fps, stats: { ...f.stats } } : null;
    });
    const s = frames?.samples ?? [];
    console.log(
      [
        `\n${c.name} (${c.query})`,
        `  rAF fps страницы: ${raf.fps.toFixed(1)}; fps цикла Phaser: ${frames ? frames.phaserFps.toFixed(1) : '—'}`,
        `  CPU на шаг, мс: p50 ${quantile(s, 0.5).toFixed(2)}, p95 ${quantile(s, 0.95).toFixed(2)}, max ${Math.max(...s).toFixed(2)} (кадров ${s.length})`,
        frames ? `  тела: сейчас ${frames.stats.bodies}, минимум ${raf.bodiesMin}; частицы: сейчас ${frames.stats.particles}/${frames.stats.particlesMax}, минимум ${raf.particlesMin}` : '',
        errors.length ? `  ОШИБКИ: ${errors.join('; ')}` : '  ошибок страницы нет',
      ].join('\n'),
    );
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
