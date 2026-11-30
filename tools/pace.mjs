// 升级节奏实测：固定输入（绕圈）+ 固定步长，记录每个时间点的等级/击杀/经验
// 用法：node tools/pace.mjs [标签]
import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const tag = process.argv[2] || 'run';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERR ' + (e.stack || e.message)));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(800);
const rows = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g.state = 'ready';
  g._startRun();
  const out = [];
  let tt = 0;
  g._inputDir = () => ({ ix: Math.cos(tt * 0.55), iz: Math.sin(tt * 0.55) });
  const marks = [5, 10, 15, 20, 30, 45, 60, 90, 120];
  let mi = 0;
  const lvAt = [];
  for (let i = 0; i < 120 * 60; i++) {
    g.update(1 / 60);
    tt += 1 / 60;
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
    if (g.state === 'dead') { out.push({ tag: 'DIED', t: +tt.toFixed(1) }); break; }
    if (mi < marks.length && tt >= marks[mi]) {
      out.push({ t: marks[mi], lv: g.level, kills: g.stats.kills, xp: Math.round(g.xp), need: g.xpNeed });
      mi++;
    }
  }
  return out;
});
console.log('[' + tag + ']');
for (const r of rows) console.log(JSON.stringify(r));
console.log('ERRORS:', errs.length ? errs.slice(0, 3) : 'none');
await browser.close();
