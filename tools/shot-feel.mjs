// 抓手感截图：指定时间点，自动走位，用于核对血条尺寸 / 怪海密度 / 进场方式
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/feel');
fs.mkdirSync(outDir, { recursive: true });

const cases = [
  { w: 1600, h: 700, tag: 'wide' },
  { w: 390, h: 844, tag: 'portrait' },
];
const marks = (process.argv[2] || '12,40,90,180').split(',').map(Number);

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

for (const c of cases) {
  const page = await browser.newPage({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 2, locale: 'zh-CN' });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
  await page.waitForTimeout(700);

  await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    const open = g._openLevelUp.bind(g);
    g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
    g._inputDir = () => {
      let rx = 0, rz = 0;
      for (const e of g.enemies.list) {
        if (!e.alive) continue;
        const dx = g.player.x - e.x, dz = g.player.z - e.z, d2 = dx * dx + dz * dz;
        if (d2 < 100) { const d = Math.sqrt(d2) + 0.01; rx += (dx / d) / (d * 0.5 + 0.5); rz += (dz / d) / (d * 0.5 + 0.5); }
      }
      const l = Math.hypot(rx, rz);
      if (l < 0.001) { const t = g.time * 0.6; return { ix: Math.cos(t), iz: Math.sin(t) }; }
      return { ix: rx / l, iz: rz / l };
    };
    g._startRun();
    g.__step = (n) => {
      for (let i = 0; i < n; i++) {
        g.update(1 / 60);
        if (g.state === 'levelup') g._openLevelUp();
      }
      g.hud.update(1 / 60, g);
      g.render();
    };
  });

  let cur = 0;
  for (const m of marks) {
    await page.evaluate((n) => globalThis.__NEON_MOW__.__step(n), Math.round((m - cur) * 60));
    cur = m;
    const file = path.join(outDir, `${c.tag}-t${m}.png`);
    await page.screenshot({ path: file });
    console.log('shot', file, await page.evaluate(() => {
      const g = globalThis.__NEON_MOW__;
      return `t=${g.time.toFixed(0)} alive=${g.enemies.list.length} near=${g.nearCount} kills=${g.stats.kills} hp=${Math.round(g.player.hp)}/${g.player.maxHp}`;
    }));
  }
  await page.close();
}
await browser.close();
