// 实战截图：四武器全开、机器人绕圈，卡在「前顶爆发」那一帧
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/castgame');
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
  let t = 0;
  g._inputDir = () => { t += 1 / 60; return { ix: Math.cos(t * 0.7), iz: Math.sin(t * 0.7) }; };
  for (let i = 0; i < 46 * 60; i++) { g.update(1 / 60); if (g.state === 'levelup') g._openLevelUp(); }
  // 找一帧「脉冲前顶」最明显的时刻
  const shots = [];
  for (let i = 0; i < 240; i++) {
    g.update(1 / 60);
    if (g.state === 'levelup') g._openLevelUp();
    if (g.player.cast > 0 && g.player.castKind === 'pulse') {
      const k = 1 - g.player.cast / g.player.castDur;
      if (k > 0.42 && k < 0.56 && g.weapons.novas.every((n) => n.life < 0.15)) {
        g.hud.update(1 / 60, g);
        g.renderer.info.autoReset = false;
        g.renderer.info.reset();
        g.render();
        shots.push({ at: +k.toFixed(2), calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles,
          enemies: g.enemies.list.filter((e) => e.alive).length, url: g.renderer.domElement.toDataURL('image/png') });
        if (shots.length >= 2) break;
      }
    }
  }
  return shots;
});
for (let i = 0; i < res.length; i++) {
  fs.writeFileSync(path.join(outDir, `g${i}.png`), Buffer.from(res[i].url.split(',')[1], 'base64'));
}
console.log(JSON.stringify(res.map(({ url, ...r }) => r)));
console.log('pageerror', errs.length ? errs : 'none');
await browser.close();
