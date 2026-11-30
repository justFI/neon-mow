import { chromium } from 'playwright-core';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(1200);

const info = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  const h = g.hud;
  const orig = h.paint.bind(h);
  h.paint = (game) => {
    orig(game);
    const c = h.ctx;
    c.fillStyle = '#ff00ff';
    c.fillRect(0, 0, h.LW, 4);
    c.fillRect(0, h.LH - 4, h.LW, 4);
    c.fillStyle = '#00ff00';
    c.fillRect(0, h.LH - 34, 40, 34);
  };
  return { LH: h.LH, LW: h.LW, cw: g.renderer.domElement.width, ch: g.renderer.domElement.height };
});
console.log(info);
await page.screenshot({ path: path.join(root, 'tools/shots/marker.png') });

// 读回屏幕像素：底部第 2 行是否有青色像素
const px = await page.evaluate(async () => {
  const img = new Image();
  const cv = document.createElement('canvas');
  return 'n/a';
});
await browser.close();
