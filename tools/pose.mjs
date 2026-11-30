import { chromium } from 'playwright-core';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(900);
await page.mouse.click(195, 690);
await page.waitForTimeout(300);
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._spawnOne = () => {};
  g.enemies.clear();
});

const dirs = [['idle', 0, 0], ['down', 0, 1], ['up', 0, -1], ['left', -1, 0], ['right', 1, 0]];
for (const [n, ix, iz] of dirs) {
  await page.evaluate(([ix, iz]) => { globalThis.__NEON_MOW__._inputDir = () => ({ ix, iz }); }, [ix, iz]);
  await page.waitForTimeout(750);
  await page.screenshot({ path: path.join(root, 'tools/shots/pose-' + n + '.png'), clip: { x: 115, y: 315, width: 185, height: 205 } });
  const info = await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    return { facing: +g.player.facing.toFixed(2), tex: g.player._texKey, x: +g.player.x.toFixed(1), z: +g.player.z.toFixed(1) };
  });
  console.log(n, JSON.stringify(info));
}
await browser.close();
console.log('pose done');
