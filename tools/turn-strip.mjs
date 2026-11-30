// 转身过渡帧条：先向右跑，再突然向左，逐帧截图检查镜像/选帧是否跳变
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
  const CW = 190, CH = 280, COLS = 8;
  const sheet = document.createElement('canvas');
  sheet.width = CW * COLS; sheet.height = CH;
  const cx = sheet.getContext('2d');
  const cv = g.renderer.domElement;
  const shoot = (col, label) => {
    const D = 8.2;
    g.camera.position.set(p.x, 1.0 + (22 / 25.5) * D, p.z + (12.5 / 25.5) * D);
    g.camera.lookAt(p.x, 1.0, p.z);
    g.renderer.render(g.scene, g.camera);
    cx.drawImage(cv, cv.width / 2 - CW / 2, cv.height / 2 - CH * 0.62, CW, CH, col * CW, 0, CW, CH);
    cx.fillStyle = '#8fe9ff'; cx.font = '12px sans-serif';
    cx.fillText(label, col * CW + 5, 14);
  };
  for (let s = 0; s < 40; s++) p.update(1 / 60, 1, 0);
  let col = 0;
  shoot(col++, 'right ' + p._texKey);
  for (let f = 1; f <= 7; f++) {
    for (let s = 0; s < 4; s++) p.update(1 / 60, -1, 0); // 每 4 帧取一张
    shoot(col++, 't=' + (f * 4) + 'f flip' + p.flipX.toFixed(2));
  }
  return sheet.toDataURL('image/png');
});
fs.writeFileSync(path.join(root, 'tools/shots/turn-strip.png'), Buffer.from(out.split(',')[1], 'base64'));
console.log('turn strip saved');
await browser.close();
