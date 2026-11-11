import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const server = await createServer({ server: { port: 5195, strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 540, height: 960 } });
await pg.goto('http://localhost:5195/?lang=ru&sector=2&dust=100&bar=60&ads=ok');
await pg.waitForFunction(() => window.__cosmoGame?.scene.isActive('hud')); await pg.waitForTimeout(2500);
const st = () => pg.evaluate(() => { const s = window.__cosmoGame.scene.getScene('game').deps.session.core.status(); return s && { dust: s.dust, sector: s.sector, max: s.maxSector, target: s.jumpTarget, bar: s.jumpProgress }; });
console.log('before', JSON.stringify(await st()));
await pg.mouse.click(270, 124); await pg.waitForTimeout(1000);
await pg.screenshot({ path: '/home/claude/work/jump-overlay.png' });
console.log('overlay', JSON.stringify(await st()));
await pg.mouse.click(270, 700); await pg.waitForTimeout(400);
for (const [x,y] of [[270,640],[270,660],[270,700],[270,740]]) {} 
await pg.waitForTimeout(3000); console.log('after?', JSON.stringify(await st()));
await b.close(); await server.close();
