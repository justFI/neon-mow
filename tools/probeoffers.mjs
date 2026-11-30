import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:2 });
page.on('pageerror', e => console.log('ERR', e.stack||e.message));
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(700);
await page.mouse.click(195, 690);
await page.waitForTimeout(150);
const out = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g._inputDir = () => ({ix:1, iz:0});
  const log = [];
  for (let i=0;i<60*60;i++){
    g.update(1/60);
    if (g.state==='levelup') {
      if (log.length < 8) log.push({ lv:g.level, offers: g.offers.map(o=>o.kind+':'+o.id) });
      g._pickOffer(1);
    }
  }
  return log;
});
for (const l of out) console.log(JSON.stringify(l));
await browser.close();
