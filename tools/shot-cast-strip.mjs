// 出「攻击动作连拍」展示图：实战环境里点燃一次脉冲，逐帧裁主角
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/caststrip');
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
  g.player.wp = { pulse: 1, orbit: 0, nova: 0, bolt: 0 };
  g.player.maxHp = 1e9; g.player.hp = 1e9;
  g._inputDir = () => ({ ix: 0, iz: 0 });
  for (let i = 0; i < 14 * 60; i++) { g.update(1 / 60); if (g.state === 'levelup') g._openLevelUp(); }
  // 把残留的脉冲环清掉（fx 里 rings 是池）
  for (const k of Object.keys(g.weapons.timers)) g.weapons.timers[k] = 1e9;
  if (g.weapons.novas) g.weapons.novas.forEach((n) => (n.life = 0));
  // 清掉残留特效环，避免连拍里混进上一发的圈
  for (const pool of ['rings', 'flashes']) {
    const arr = g.fx && g.fx[pool];
    if (arr && arr.list) arr.list.forEach((o) => (o.life = 0));
    else if (Array.isArray(arr)) arr.forEach((o) => (o.life = 0));
  }

  // 站定，朝屏幕下方（正面）
  g.player.facing = 0;
  // 让附近有怪：把最近的几只挪到主角下方
  const near = g.enemies.list.filter((e) => e.alive).sort((a, b) =>
    Math.hypot(a.x - g.player.x, a.z - g.player.z) - Math.hypot(b.x - g.player.x, b.z - g.player.z));
  near.slice(0, 8).forEach((e, i) => {
    e.x = g.player.x + (i % 4 - 1.5) * 1.6;
    e.z = g.player.z + 3.2 + Math.floor(i / 4) * 1.8;
  });

  const frames = [];
  g.player.cast = 0;
  g.player.playCast('pulse', g.player.x, g.player.z + 3);
  for (let i = 0; i < 14; i++) {
    g.update(1 / 60);
    g.hud.update(1 / 60, g);
    g.render();
    frames.push({ i, k: +(1 - g.player.cast / g.player.castDur).toFixed(2), tex: g.player._texKey,
      url: g.renderer.domElement.toDataURL('image/png') });
  }
  return frames;
});
for (const f of res) {
  fs.writeFileSync(path.join(outDir, `s${String(f.i).padStart(2, '0')}.png`), Buffer.from(f.url.split(',')[1], 'base64'));
}
console.log(res.map((f) => `${f.i}:${f.k}:${f.tex}`).join(' '));
console.log('pageerror', errs.length ? errs : 'none');
await browser.close();
