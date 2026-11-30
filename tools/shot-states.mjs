// 一张图看全状态：启动页 / 升级选卡 / 结算页，核对 HUD 排版
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = '/tmp/hud-check';
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

for (const c of [{ w: 1600, h: 700, tag: 'wide' }, { w: 390, h: 844, tag: 'portrait' }]) {
  const page = await browser.newPage({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 2, locale: 'zh-CN' });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, `${c.tag}-ready.png`) });

  await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    g._startRun();
    for (let i = 0; i < 60 * 40; i++) {
      g.update(1 / 60);
      if (g.state === 'levelup') break;
      g._inputDir = () => ({ ix: 0.6, iz: -0.8 });
    }
    g.state = 'levelup';
    g.offers = g._buildOffers();
    g.hud.update(1 / 60, g);
    g.render();
  });
  await page.screenshot({ path: path.join(outDir, `${c.tag}-levelup.png`) });

  await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    g.player.hp = 0;
    g.player.dead = true;
    g.state = 'dead';
    g._saveBest();
    g.hud.update(1 / 60, g);
    g.render();
  });
  await page.screenshot({ path: path.join(outDir, `${c.tag}-dead.png`) });
  await page.close();
}
await browser.close();
console.log('done', outDir);
