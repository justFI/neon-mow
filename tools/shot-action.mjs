// 实战环境下的攻击动作抽查：跑动中开火、密怪、四把武器都开
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/action');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'zh-CN' });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(700);

const res = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  const open = g._openLevelUp.bind(g);
  g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
  g._startRun();
  g.player.wp = { pulse: 6, orbit: 4, nova: 3, bolt: 2 };
  g.player.maxHp = 1e9; g.player.hp = 1e9;
  // 机器人：绕圈跑，保证一直在动 + 一直有怪
  let t = 0;
  g._inputDir = () => { t += 1 / 60; return { ix: Math.cos(t * 0.8), iz: Math.sin(t * 0.8) }; };
  for (let i = 0; i < 40 * 60; i++) { g.update(1 / 60); if (g.state === 'levelup') g._openLevelUp(); }
  const shots = [];
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 9; i++) { g.update(1 / 60); if (g.state === 'levelup') g._openLevelUp(); }
    g.hud.update(1 / 60, g);
    g.render();
    shots.push({ tex: g.player._texKey, cast: +g.player.cast.toFixed(3), orb: g.player.castOrb.visible,
      kills: g.stats ? g.stats.kills : 0, url: g.renderer.domElement.toDataURL('image/png') });
  }
  g.renderer.info.autoReset = false;
  return { shots, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
});
for (let i = 0; i < res.shots.length; i++) {
  fs.writeFileSync(path.join(outDir, `a${i}.png`), Buffer.from(res.shots[i].url.split(',')[1], 'base64'));
}
console.log(JSON.stringify(res.shots.map(({ url, ...r }) => r)));
console.log('draw calls', res.calls, 'tris', res.tris);
console.log('pageerror', errs.length ? errs : 'none');
await browser.close();
