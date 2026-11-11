// Уровни обработки звука (Ф18): офлайн-рендер OfflineAudioContext, N секунд трека через цепочку
// «шина → high-pass → low-shelf → мастер → лимитер» (src/services/audio/audio-graph.ts, числа из config.json).
// Печатает RMS ниже 60 Гц до и после и пик после лимитера. Разовый, в npm run check не входит.
// Запуск: node tests/perf/audio-levels.mjs [секунды=10] [трек ...]  (по умолчанию quiet-signal moon-dust out-there)
/* global process */
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const seconds = Number(process.argv[2] ?? 10);
const tracks = process.argv.length > 3 ? process.argv.slice(3) : ['quiet-signal', 'moon-dust', 'out-there'];
const PORT = 5220;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${PORT}/`);

const result = await page.evaluate(
  async ({ seconds, tracks }) => {
    const { buildAudioGraph } = await import('/src/services/audio/audio-graph.ts');
    const cfg = await (await fetch('/config.json')).json();
    const rms = (buf) => {
      let sum = 0;
      let n = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) { sum += v * v; n++; }
      return Math.sqrt(sum / n);
    };
    const peak = (buf) => {
      let p = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) p = Math.max(p, Math.abs(v));
      return p;
    };
    const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
    /** RMS ниже 60 Гц: два каскада lowpass 60 Гц (≈24 дБ/окт). */
    const sub60 = async (buf) => {
      const ctx = new OfflineAudioContext(buf.numberOfChannels, buf.length, buf.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const a = ctx.createBiquadFilter();
      const b = ctx.createBiquadFilter();
      for (const f of [a, b]) { f.type = 'lowpass'; f.frequency.value = 60; f.Q.value = Math.SQRT1_2; }
      src.connect(a).connect(b).connect(ctx.destination);
      src.start();
      return rms(await ctx.startRendering());
    };
    const out = [];
    for (const id of tracks) {
      const bytes = await (await fetch(`/assets/audio/music/${id}.mp3`)).arrayBuffer();
      const decoded = await new AudioContext().decodeAudioData(bytes);
      const length = Math.min(decoded.length, Math.floor(seconds * decoded.sampleRate));
      const render = async (processed) => {
        const ctx = new OfflineAudioContext(decoded.numberOfChannels, length, decoded.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        if (processed) {
          const g = buildAudioGraph(ctx, cfg.audio);
          src.connect(g.musicInput);
        } else {
          const gain = ctx.createGain();
          gain.gain.value = cfg.audio.musicGain;
          src.connect(gain).connect(ctx.destination);
        }
        src.start();
        return ctx.startRendering();
      };
      const before = await render(false);
      const after = await render(true);
      out.push({ id, rmsAll: [db(rms(before)), db(rms(after))], sub60: [db(await sub60(before)), db(await sub60(after))], peak: [db(peak(before)), db(peak(after))] });
    }
    return out;
  },
  { seconds, tracks },
);

const f = (x) => x.toFixed(1).padStart(7);
console.log(`Офлайн-рендер ${seconds} с, дБFS (до: только musicGain; после: цепочка Ф18)`);
console.log('трек          RMS общий до/после   RMS<60Гц до/после    пик до/после');
for (const r of result) console.log(`${r.id.padEnd(13)} ${f(r.rmsAll[0])} ${f(r.rmsAll[1])}      ${f(r.sub60[0])} ${f(r.sub60[1])}      ${f(r.peak[0])} ${f(r.peak[1])}`);
await browser.close();
await server.close();
