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
await new Promise((r) => server.listen(8788, r));

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1080, height: 760 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERR', m.text().slice(0, 300)); });
await page.goto('http://localhost:8788/tools/studio/index.html', { waitUntil: 'load' });
await page.waitForFunction(() => globalThis.__STUDIO_READY__ === true, { timeout: 45000 });
await page.waitForTimeout(500);

const shots = path.join(root, 'tools/shots');
fs.mkdirSync(shots, { recursive: true });
await page.screenshot({ path: path.join(shots, 'studio-showcase.png'), fullPage: true });

const sprites = await page.evaluate(() => globalThis.__SPRITES__);
const NAMES = {
  '小法师 · 正面': 'mage-front',
  '小法师 · 侧面': 'mage-side',
  '小法师 · 背面': 'mage-back',
  '小法师 · 施法正': 'mage-cast-front',
  '小法师 · 施法侧': 'mage-cast-side',
  '小法师 · 施法背': 'mage-cast-back',
  '小恶魔（追击）': 'demon-front',
  '蝙蝠（快速）': 'bat-front',
  '石头人（坦克/精英）': 'golem-front',
  '狂战恶魔': 'brute-front',
  '骷髅萨满': 'shaman-front',
  '恶魔领主': 'boss-front',
  '灌木': 'bush-front',
  '石头': 'rock-front',
  '宝箱': 'chest-front',
  '红心': 'heart-front',
  '磁铁': 'magnet-front',
  '炸弹': 'bomb-front',
  '水晶': 'crystal-front',
  '草地': 'tile-grass',
  '石板': 'tile-stone',
};
const outDirs = [path.join(root, 'assets/sprites'), path.join(root, 'minigame/assets/sprites')];
for (const d of outDirs) fs.mkdirSync(d, { recursive: true });
for (const [k, v] of Object.entries(sprites)) {
  const name = NAMES[k] || k;
  const buf = Buffer.from(v.split(',')[1], 'base64');
  for (const d of outDirs) fs.writeFileSync(path.join(d, name + '.png'), buf);
  console.log('saved', name);
}
await browser.close();
server.close();
console.log('done');
