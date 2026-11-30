// 实战画面验证：固定步长跑 N 秒后恢复实时渲染截图（不点开始按钮，避免 UI 命中差异）
import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('ERR', e.stack || e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(900);
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g.state = 'ready'; g._startRun();
  let t = 0;
  g._inputDir = () => ({ ix: Math.cos(t * 0.5), iz: Math.sin(t * 0.5) });
  for (let i = 0; i < 20 * 60; i++) {
    g.update(1 / 60); t += 1 / 60;
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  g._last = 0; g.start();
});
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(root, 'tools/shots/combat-new.png') });
// 特写机位，看立绘与杖头球
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._updateCamera = () => {
    g.camera.position.set(g.player.x, 1.0 + (22 / 25.5) * 8.2, g.player.z + (12.5 / 25.5) * 8.2);
    g.camera.lookAt(g.player.x, 1.0, g.player.z);
  };
});
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(root, 'tools/shots/combat-close.png') });
console.log('combat shots done');
await browser.close();
