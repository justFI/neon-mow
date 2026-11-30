import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'web-dist/submission/covers');
fs.mkdirSync(outDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

const server = http.createServer((req, res) => {
  const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const fullPath = path.join(root, reqPath);
  if (!fullPath.startsWith(root) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fullPath).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

const TARGETS = [
  { mode: 'landscape', width: 1920, height: 1080, file: 'cover-landscape-1920x1080.png' },
  { mode: 'portrait', width: 800, height: 1200, file: 'cover-portrait-800x1200.png' },
  { mode: 'square', width: 800, height: 800, file: 'cover-square-800x800.png' },
];

const MAX_BYTES = 5 * 1024 * 1024;

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  for (const t of TARGETS) {
    const page = await browser.newPage({
      viewport: { width: t.width, height: t.height },
      deviceScaleFactor: 1,
    });
    page.on('pageerror', (e) => console.error(`[${t.mode}] pageerror:`, e.message));
    await page.goto(`http://127.0.0.1:${port}/tools/store-covers.html?mode=${t.mode}`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const imgs = Array.from(document.images);
      await Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; }))));
    });
    await page.waitForTimeout(150);

    const pngPath = path.join(outDir, t.file);
    await page.screenshot({ path: pngPath, type: 'png' });
    let finalPath = pngPath;
    let size = fs.statSync(pngPath).size;
    if (size >= MAX_BYTES) {
      const jpgPath = pngPath.replace(/\.png$/, '.jpg');
      await page.screenshot({ path: jpgPath, type: 'jpeg', quality: 90 });
      fs.unlinkSync(pngPath);
      finalPath = jpgPath;
      size = fs.statSync(jpgPath).size;
    }
    console.log(`${path.basename(finalPath)}: ${t.width}x${t.height}, ${(size / (1024 * 1024)).toFixed(2)} MiB (${size} bytes)`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
