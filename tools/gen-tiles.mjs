// 生成地面地块贴图（tile-void 等），与 tools/gen-sprites.mjs 分开，避免重渲全部角色
// 用法：node tools/gen-tiles.mjs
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
await new Promise((r) => server.listen(8791, r));

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1080, height: 400 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:8791/tools/tiles.html', { waitUntil: 'load' });
await page.waitForFunction(() => globalThis.__TILES_READY__ === true, { timeout: 20000 });

const tiles = await page.evaluate(() => globalThis.__TILES__);
const outDirs = [path.join(root, 'assets/sprites'), path.join(root, 'minigame/assets/sprites')];
for (const [name, dataUrl] of Object.entries(tiles)) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  for (const d of outDirs) {
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, name + '.png'), buf);
  }
  console.log('saved', name, (buf.length / 1024).toFixed(0), 'KB →', outDirs.join(' , '));
}
await browser.close();
server.close();
console.log('done');
