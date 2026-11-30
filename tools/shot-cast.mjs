// 抓主角施法动作的关键帧（连拍），验证姿态切换与节奏
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/cast');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'zh-CN' });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(700);

const info = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  const open = g._openLevelUp.bind(g);
  g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
  g._inputDir = () => ({ ix: 0, iz: 0 });
  g._startRun();
  g.player.wp = { pulse: 6, orbit: 4, nova: 3, bolt: 2 };
  g.player.maxHp = 1e9; g.player.hp = 1e9;
  for (let i = 0; i < 22 * 60; i++) { g.update(1 / 60); if (g.state === 'levelup') g._openLevelUp(); }
  // 停掉自动开火，手动点燃一次脉冲，连拍 13 帧（0.22s）
  g.weapons.timers.pulse = 1e9; g.weapons.timers.nova = 1e9; g.weapons.timers.bolt = 1e9;
  const e = g.enemies.list.find((x) => x.alive);
  g.player.cast = 0;
  g.player.playCast('pulse', e ? e.x : g.player.x + 3, e ? e.z : g.player.z);
  g.__frames = [];
  for (let i = 0; i < 16; i++) {
    g.update(1 / 60);
    g.hud.update(1 / 60, g);
    g.render();
    g.__frames.push({ i, tex: g.player._texKey, cast: +g.player.cast.toFixed(3) });
    const url = g.renderer.domElement.toDataURL('image/png');
    g.__frames[g.__frames.length - 1].url = url;
  }
  return { tex: g.player._texKey, frames: g.__frames.map(({ i, tex, cast, url }) => ({ i, tex, cast, url })) };
});
console.log(JSON.stringify(info.frames.map(({ i, tex, cast }) => ({ i, tex, cast }))));
for (const f of info.frames) {
  fs.writeFileSync(path.join(outDir, `f${String(f.i).padStart(2, '0')}.png`), Buffer.from(f.url.split(',')[1], 'base64'));
}
console.log('frames written', info.frames.length);
await browser.close();
