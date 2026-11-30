import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:2 });
page.on('pageerror', e => console.log('ERR', e.stack||e.message));
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(800);
await page.mouse.click(195, 690);
await page.waitForTimeout(150);
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g._inputDir = () => ({ ix: 0.7, iz: -0.7 });
  for (let i = 0; i < 240; i++) { g.update(1/60); if (g.state==='levelup') g._pickOffer(0); }
  // 特写机位
  g._updateCamera = () => {
    g.camera.position.set(g.player.x + 3.2, 5.2, g.player.z + 5.2);
    g.camera.lookAt(g.player.x, 1.0, g.player.z);
  };
  g._last = 0; g.start();
});
await page.waitForTimeout(1200);
await page.screenshot({ path: path.join(root,'tools/shots/hero.png') });
console.log('hero done');
await browser.close();
