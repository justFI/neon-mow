import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:2 });
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(900);
await page.mouse.click(195, 690);
await page.waitForTimeout(300);

// 打钩统计：监视 _pickOffer 调用次数
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._pickCount = 0;
  const orig = g._pickOffer.bind(g);
  g._pickOffer = (i) => { g._pickCount++; return orig(i); };
  g._downCount = 0;
  const od = g._onDown.bind(g);
  g._onDown = (x,y) => { g._downCount++; return od(x,y); };
});

await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g.addXp(g.xpNeed + 1);
});
await page.waitForTimeout(400);
console.log('AFTER_FORCE', await page.evaluate(()=>{
  const g = globalThis.__NEON_MOW__;
  return { st:g.state, lv:g.level, offers:g.offers.map(o=>o.title), taps:g.hud.taps.map(t=>t.id), maxHp:g.player.maxHp, pick:g._pickCount, down:g._downCount };
}));

await page.mouse.click(195, 470);
await page.waitForTimeout(500);
console.log('AFTER_CLICK1', await page.evaluate(()=>{
  const g = globalThis.__NEON_MOW__;
  return { st:g.state, lv:g.level, maxHp:g.player.maxHp, passive:JSON.stringify(g.player.passive), wp:JSON.stringify(g.player.wp), pick:g._pickCount, down:g._downCount, xp:g.xp };
}));
await browser.close();
