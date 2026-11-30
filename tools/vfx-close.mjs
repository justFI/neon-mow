// 技能特效近景影棚：近机位 + 固定靶子，逐个技能抓"出手 / 飞行 / 命中"
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const tag = process.argv[2] || 'vfx-close';
const outDir = path.join(root, 'tools/shots', tag);
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('ERR', e.stack || e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(800);

await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g.state = 'ready';
  g._startRun();
  const open = g._openLevelUp.bind(g);
  g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
  g._inputDir = () => ({ ix: 0, iz: 0 });
  g.player.wp = { pulse: 0, orbit: 0, nova: 0, bolt: 0 };
  g.__wp = (k, lv = 8) => { g.player.wp = { pulse: 0, orbit: 0, nova: 0, bolt: 0 }; g.player.wp[k] = lv; };
  g.__quiet = () => { const t = g.weapons.timers; t.pulse = 1e9; t.nova = 1e9; t.bolt = 1e9; };
  g.__step = (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      g.update(dt);
      if (g.state === 'levelup') g._openLevelUp();
    }
    g.hud.update(1 / 60, g);
    g.render();
  };
  g.__clear = () => { g.enemies.list.length = 0; };
  g.__prep = (n, d, type = 'chaser') => {
    g.__clear();
    const p = g.player;
    for (let i = 0; i < n; i++) {
      const a = n === 1 ? 0 : -0.5 + i * (1.0 / Math.max(1, n - 1));
      g.enemies.spawn(type, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 40, 1);
    }
    g.enemies.list.length = n;
    if (g.enemies.grid && g.enemies.grid.rebuild) g.enemies.grid.rebuild(g.enemies.list);
  };
  g.__cam = (d = 6.5) => {
    const p = g.player;
    g._updateCamera = () => {
      g.camera.position.set(p.x, 1.0 + (22 / 25.5) * d, p.z + (12.5 / 25.5) * d);
      g.camera.lookAt(p.x, 1.0, p.z);
    };
    g.camera.position.set(p.x, 1.0 + (22 / 25.5) * d, p.z + (12.5 / 25.5) * d);
    g.camera.lookAt(p.x, 1.0, p.z);
  };
});

const shots = [
  { tag: 'pulse-fire', fn: `(() => { const g = globalThis.__NEON_MOW__; g.__wp('pulse'); g.__cam(9); g.__step(30); g.__quiet(); g.__prep(1, 5.6); g.weapons.firePulse(g.player, g.weapons.pulseStats(g.player)); g.__step(2); })()` },
  { tag: 'pulse-fly', fn: `(() => { globalThis.__NEON_MOW__.__step(8); })()` },
  { tag: 'pulse-hit', fn: `(() => { globalThis.__NEON_MOW__.__step(4); })()` },
  { tag: 'orbit', fn: `(() => { const g = globalThis.__NEON_MOW__; g.__wp('orbit'); g.__cam(9); g.__prep(6, 3.0); g.__step(24); })()` },
  { tag: 'nova-0', fn: `(() => { const g = globalThis.__NEON_MOW__; g.__wp('nova'); g.__cam(9); g.__prep(8, 3.6); g.__quiet(); g.weapons.fireNova(g.player, g.weapons.novaStats(g.player)); g.__step(3); })()` },
  { tag: 'nova-1', fn: `(() => { globalThis.__NEON_MOW__.__step(10); })()` },
  { tag: 'nova-2', fn: `(() => { globalThis.__NEON_MOW__.__step(14); })()` },
  { tag: 'bolt-0', fn: `(() => { const g = globalThis.__NEON_MOW__; g.__wp('bolt'); g.__cam(9); g.__prep(4, 4.6); g.__quiet(); g.weapons.fireBolt(g.player, g.weapons.boltStats(g.player)); g.__step(2); })()` },
  { tag: 'bolt-1', fn: `(() => { globalThis.__NEON_MOW__.__step(6); })()` },
];

for (const s of shots) {
  await page.evaluate(s.fn);
  await page.screenshot({ path: path.join(outDir, `${s.tag}.png`) });
  console.log('shot', s.tag);
}
await browser.close();
