import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 700 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(700);
const r = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  const open = g._openLevelUp.bind(g);
  g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
  g._inputDir = () => ({ ix: 0, iz: 0 });
  g._startRun();
  g.player.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8 };
  g.player.maxHp = 1e9; g.player.hp = 1e9;
  for (let i = 0; i < 40 * 60; i++) g.update(1 / 60);
  const t0 = performance.now();
  for (let i = 0; i < 60; i++) { g.update(1 / 60); g.hud.update(1 / 60, g); g.render(); }
  const t1 = performance.now();
  g.renderer.info.autoReset = false;
  g.renderer.info.reset();
  g.render();
  const info = g.renderer.info.render;
  return { msPerFrame: ((t1 - t0) / 60).toFixed(2), calls: info.calls, tris: info.triangles, alive: g.enemies.list.length };
});
console.log(JSON.stringify(r));
await browser.close();
