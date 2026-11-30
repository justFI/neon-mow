// 交付用特效展示图：跑到中后期怪海，卡在"新星刚炸开"的那一帧
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/vfx');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

for (const c of [
  { w: 1600, h: 700, tag: 'wide' },
  { w: 390, h: 844, tag: 'portrait' },
]) {
  const page = await browser.newPage({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 2, locale: 'zh-CN' });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const info = await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    const open = g._openLevelUp.bind(g);
    g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
    g._inputDir = () => {
      let rx = 0, rz = 0;
      for (const e of g.enemies.list) {
        if (!e.alive) continue;
        const dx = g.player.x - e.x, dz = g.player.z - e.z, d2 = dx * dx + dz * dz;
        if (d2 < 64) { const d = Math.sqrt(d2) + 0.01; rx += (dx / d) / (d * 0.5 + 0.5); rz += (dz / d) / (d * 0.5 + 0.5); }
      }
      const l = Math.hypot(rx, rz);
      if (l < 0.001) return { ix: 0, iz: 1 };
      return { ix: rx / l, iz: rz / l };
    };
    g.player.maxHp = 1e9; g.player.hp = 1e9;
    g._startRun();
    g.player.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8 };
    const step = () => { g.update(1 / 60); if (g.state === 'levelup') g._openLevelUp(); };
    for (let i = 0; i < 52 * 60; i++) step();
    // 卡到新星扩散到中段
    for (let i = 0; i < 400; i++) {
      step();
      const nv = g.weapons.novas.find((n) => n.life > 0);
      if (nv && nv.life < nv.max * 0.62 && nv.life > nv.max * 0.5) break;
    }
    g.hud.update(1 / 60, g);
    g.render();
    return { t: g.time.toFixed(1), alive: g.enemies.list.length, kills: g.stats.kills };
  });
  const file = path.join(outDir, `show-${c.tag}.png`);
  await page.screenshot({ path: file });
  console.log('shot', file, JSON.stringify(info));
  await page.close();
}
await browser.close();
