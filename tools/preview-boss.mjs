// 只取「恶魔领主」精灵做快速预览，迭代建模用；正式产物走 tools/shoot-studio.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(8793, r));

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1080, height: 760 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERR', m.text().slice(0, 300)); });
await page.goto('http://localhost:8793/tools/studio/index.html', { waitUntil: 'load' });
await page.waitForFunction(() => globalThis.__STUDIO_READY__ === true, { timeout: 45000 });
await page.waitForTimeout(300);

const url = await page.evaluate(() => globalThis.__SPRITES__['恶魔领主']);
fs.mkdirSync(path.join(root, 'tools/shots'), { recursive: true });
fs.writeFileSync(path.join(root, 'tools/shots/boss-preview.png'), Buffer.from(url.split(',')[1], 'base64'));
console.log('boss preview saved');
await browser.close();
server.close();
