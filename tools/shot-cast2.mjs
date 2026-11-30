// 清场 + 定向，抓「施法动作」与「杖头充能球」的纯净连拍
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/cast2');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'zh-CN' });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(700);

const run = async (kind, faceFront, needFire) => {
  const info = await page.evaluate(({ kind, faceFront, needFire }) => {
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    const open = g._openLevelUp.bind(g);
    g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
    g._inputDir = () => ({ ix: 0, iz: 0 });
    g._startRun();
    g.player.wp = { pulse: 1, orbit: 0, nova: 0, bolt: 0 };
    g.player.maxHp = 1e9; g.player.hp = 1e9;
    for (let i = 0; i < 6 * 60; i++) g.update(1 / 60);
    for (const k of Object.keys(g.weapons.timers)) g.weapons.timers[k] = 1e9;
    if (g.weapons.novas) g.weapons.novas.forEach((n) => (n.life = 0));
    // 清掉附近的怪，只留一个当靶子
    g.enemies.list.forEach((e) => { if (e.alive) { e.alive = false; e.dead = true; } });
    g.player.facing = faceFront ? 0 : Math.PI / 2;
    const orbPos = [];
    g.player.cast = 0;
    g.player.playCast(kind, g.player.x, g.player.z + 3);
    const frames = [];
    for (let i = 0; i < 16; i++) {
      g.update(1 / 60);
      g.hud.update(1 / 60, g);
      g.render();
      frames.push({ i, tex: g.player._texKey, cast: +g.player.cast.toFixed(3), url: g.renderer.domElement.toDataURL('image/png') });
    }
    return { frames, tex: g.player._texKey };
  }, { kind, faceFront, needFire });
  for (const f of info.frames) {
    fs.writeFileSync(path.join(outDir, `${kind}-${String(f.i).padStart(2, '0')}.png`), Buffer.from(f.url.split(',')[1], 'base64'));
  }
  console.log(kind, 'frames', info.frames.length);
};

await run('pulse', true, false);
await run('nova', true, false);
await browser.close();
