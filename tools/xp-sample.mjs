// 采样：当前曲线下，每 5 秒实际获得的经验（含 build 反馈），供离线模拟新曲线
import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(800);
const res = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g.state = 'ready'; g._startRun();
  let tt = 0;
  g._inputDir = () => ({ ix: Math.cos(tt * 0.55), iz: Math.sin(tt * 0.55) });
  let gain = 0;
  const orig = g.addXp.bind(g);
  g.addXp = (v) => { gain += v * g.xpMul; orig(v); };
  const buckets = [];
  for (let i = 0; i < 150 * 60; i++) {
    g.update(1 / 60); tt += 1 / 60;
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
    if (g.state === 'dead') break;
    if (i % 300 === 299) { buckets.push(Math.round(gain)); gain = 0; }
  }
  return { buckets, end: +tt.toFixed(1), level: g.level };
});
console.log(JSON.stringify(res));
await browser.close();
