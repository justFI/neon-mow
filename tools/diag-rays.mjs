// 诊断：同一帧里逐个关掉特效层，定位"长射线"来自哪一层
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/vfx/diag');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2, locale: 'zh-CN' });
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
  for (let i = 0; i < 49 * 60; i++) {
    g.update(1 / 60);
    if (g.state === 'levelup') g._openLevelUp();
  }
  g.hud.update(1 / 60, g);
  g.render();
  g.__hide = {
    streak: () => { g.weapons.bulletStreak.visible = false; },
    bullet: () => { g.weapons.bulletMesh.visible = false; g.weapons.bulletHead.visible = false; },
    orbit: () => { g.weapons.orbitBlade.visible = false; g.weapons.orbitGlow.visible = false; g.weapons.orbitRing.visible = false; },
    nova: () => { for (const n of g.weapons.novas) { n.band.visible = false; n.line.visible = false; n.dome.visible = false; } },
    bolt: () => { g.weapons.boltCore.visible = false; g.weapons.boltHalo.visible = false; },
    bulletCore: () => { g.weapons.bulletMesh.visible = false; },
    bulletHead: () => { g.weapons.bulletHead.visible = false; },
    bulletStreak: () => { g.weapons.bulletStreak.visible = false; },
    onlyCore: () => { g.weapons.bulletHead.visible = false; g.weapons.bulletStreak.visible = false; g.weapons.orbitBlade.visible = false; g.weapons.orbitGlow.visible = false; g.weapons.orbitRing.visible = false; },
    fx: () => {
      g.fx.particles.points.visible = false;
      g.fx.rings.pool.forEach((r) => { r.mesh.visible = false; });
      g.fx.flashes.pool.forEach((f) => { f.sp.visible = false; });
    },
  };
});

const steps = ['reset', 'bulletHead', 'reset2', 'bulletStreak', 'reset3', 'bulletCore', 'reset4', 'onlyCore'];
await page.evaluate(() => { const g = globalThis.__NEON_MOW__; g.__on = { bulletMesh: true, bulletHead: true, bulletStreak: true, orbitBlade: true, orbitGlow: true, orbitRing: true }; });

for (const s of steps) {
  await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    g.weapons.bulletMesh.visible = true; g.weapons.bulletHead.visible = true; g.weapons.bulletStreak.visible = true;
    g.weapons.orbitBlade.visible = true; g.weapons.orbitGlow.visible = true; g.weapons.orbitRing.visible = true;
  });
  if (s !== 'none' && !s.startsWith('reset')) await page.evaluate((k) => globalThis.__NEON_MOW__.__hide[k](), s);
  await page.evaluate(() => globalThis.__NEON_MOW__.render());
  const file = path.join(outDir, `off-${s}.png`);
  await page.screenshot({ path: file });
  console.log('shot', file);
}
await browser.close();
