// 生成法师八方向立绘（5 朝向 × 待机/施法）+ 杖头宝石锚点
// 输出：assets/sprites/mage-*.png（含 minigame 副本）、src/mage-anchors.js、tools/shots/mage8.png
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

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 512 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('ERR', e.stack || e.message));
page.on('console', (m) => { if (m.text().startsWith('IMG-FAIL') || m.type() === 'error') console.log('LOG', m.text().slice(0, 200)); });
await page.goto('http://localhost:8791/tools/studio/mage8.html', { waitUntil: 'load' });
await page.waitForFunction(() => globalThis.__MAGE8_READY__ === true, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(root, 'tools/shots/mage8.png') });

const data = await page.evaluate(() => ({ frames: globalThis.__MAGE8__.frames, anchors: globalThis.__MAGE8__.anchors }));

const dirs = [path.join(root, 'assets/sprites'), path.join(root, 'minigame/assets/sprites')];
let total = 0;
for (const [key, url] of Object.entries(data.frames)) {
  const buf = Buffer.from(url.split(',')[1], 'base64');
  total += buf.length;
  for (const d of dirs) fs.writeFileSync(path.join(d, key + '.png'), buf);
}

const lines = ['// 自动生成：tools/gen-mage8.mjs，勿手改',
  '// 杖头宝石在每张施法立绘上的位置：x = 平面横向偏移（世界单位），u = 距平面底边高度',
  'export const MAGE_ORB_AT = {'];
for (const [k, a] of Object.entries(data.anchors)) {
  lines.push(`  '${k}': [${a[0].toFixed(3)}, ${a[1].toFixed(3)}],`);
}
lines.push('};', '');
fs.writeFileSync(path.join(root, 'src/mage-anchors.js'), lines.join('\n'));

console.log('frames:', Object.keys(data.frames).length, 'bytes:', total);
console.log('anchors:', JSON.stringify(data.anchors));
await browser.close();
server.close();
