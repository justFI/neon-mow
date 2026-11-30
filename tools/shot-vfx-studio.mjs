// 特效"影棚"抓图：清空怪群、关掉刷怪，单独点燃每个技能看纯特效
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

const cases = [
  { w: 1600, h: 700, tag: 'wide' },
  { w: 390, h: 844, tag: 'portrait' },
];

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
    g._inputDir = () => ({ ix: 0, iz: 0 });
    g._startRun();
    g.player.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8 };
    g.player.maxHp = 1e9; g.player.hp = 1e9;
    g._spawnOne = () => {};            // 关掉刷怪
    g.weapons.timers.pulse = 1e9;      // 关掉自动释放，逐个手动点燃
    g.weapons.timers.nova = 1e9;
    g.weapons.timers.bolt = 1e9;
    g.__step = (n) => {
      for (let i = 0; i < n; i++) {
        g.update(1 / 60);
        if (g.state === 'levelup') g._openLevelUp();
      }
      g.hud.update(1 / 60, g);
      g.render();
    };
    g.__clear = () => {
      g.enemies.clear && g.enemies.clear();
      g.enemies.list.length = 0;
    };
    // 摆一排靶子，方便看弹道/电弧
    g.__prep = (n, d) => { g.__clear(); g.__step(40); g.__targets(n, d); };
    g.__targets = (n, d) => {
      g.__clear();
      const p = g.player;
      for (let i = 0; i < n; i++) {
        const a = -0.6 + i * (1.2 / Math.max(1, n - 1));
        g.enemies.spawn('tank', p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 40, 1.1);
      }
    };
  });

  const shots = [
    { tag: 's-pulse', fn: () => { const g = globalThis.__NEON_MOW__; g.__prep(3, 9); g.weapons.firePulse(g.player, g.weapons.pulseStats(g.player)); g.__step(4); } },
    { tag: 's-pulse2', fn: () => { const g = globalThis.__NEON_MOW__; g.__prep(3, 11); g.weapons.firePulse(g.player, g.weapons.pulseStats(g.player)); g.__step(12); } },
    { tag: 's-bolt', fn: () => { const g = globalThis.__NEON_MOW__; g.__prep(4, 7); g.weapons.fireBolt(g.player, g.weapons.boltStats(g.player)); g.__step(3); } },
    { tag: 's-nova', fn: () => { const g = globalThis.__NEON_MOW__; g.__prep(8, 5); g.weapons.fireNova(g.player, g.weapons.novaStats(g.player)); g.__step(10); } },
    { tag: 's-orbit', fn: () => { const g = globalThis.__NEON_MOW__; g.__prep(6, 3.4); g.__step(6); } },
  ];

  for (const s of shots) {
    await page.evaluate(s.fn);
    const file = path.join(outDir, `${c.tag}-${s.tag}.png`);
    await page.screenshot({ path: file });
    console.log('shot', file);
  }
  await page.close();
}
await browser.close();
