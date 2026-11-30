// 主角八方向 / 施法动作拼图：只步进 player.update，不跑导演，画面干净
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('ERR', e.stack || e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(900);
const out = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g.state = 'ready'; g._startRun();
  const p = g.player;
  const CW = 200, CH = 300, COLS = 8;
  const sheet = document.createElement('canvas');
  sheet.width = CW * COLS; sheet.height = CH * 2;
  const cx = sheet.getContext('2d');
  cx.fillStyle = '#101408'; cx.fillRect(0, 0, sheet.width, sheet.height);
  const cv = g.renderer.domElement;
  const shoot = (col, row, label) => {
    const D = 8.2, ny = 22 / 25.5, nz = 12.5 / 25.5;
    g.camera.position.set(p.x, 1.0 + ny * D, p.z + nz * D);
    g.camera.lookAt(p.x, 1.0, p.z);
    g.renderer.render(g.scene, g.camera);
    const sx = cv.width / 2 - CW / 2, sy = cv.height / 2 - CH * 0.62;
    cx.drawImage(cv, sx, sy, CW, CH, col * CW, row * CH, CW, CH);
    cx.fillStyle = '#8fe9ff'; cx.font = '13px sans-serif';
    cx.fillText(label, col * CW + 6, row * CH + 16);
  };
  for (let i = 0; i < COLS; i++) {
    const ang = (i / COLS) * Math.PI * 2;
    const ix = Math.sin(ang), iz = Math.cos(ang);
    for (let s = 0; s < 42; s++) p.update(1 / 60, ix, iz);
    shoot(i, 0, 'dir ' + (i * 45) + ' ' + p._texKey);
    p.playCast('pulse', p.x + ix * 6, p.z + iz * 6);
    for (let s = 0; s < 6; s++) p.update(1 / 60, ix, iz);
    shoot(i, 1, 'cast ' + p._texKey);
    p.cast = 0;
  }
  return { sheet: sheet.toDataURL('image/png'), facing: p.facing, flip: p.flipX };
});
fs.writeFileSync(path.join(root, 'tools/shots/anim8.png'), Buffer.from(out.sheet.split(',')[1], 'base64'));
console.log('anim8 saved', out.flip.toFixed(2));
await browser.close();
