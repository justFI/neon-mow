import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:1280,height:720}, deviceScaleFactor:1 });
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(1200);
const info = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  const c = g.renderer.domElement;
  const r = c.getBoundingClientRect();
  return { state: g.state, taps: g.hud.taps.map(t=>({id:t.id,x:t.x,y:t.y,w:t.w,h:t.h})),
           cw: c.clientWidth, ch: c.clientHeight, r: {l:r.left,t:r.top,w:r.width,h:r.height}, LH: g.hud.LH };
});
console.log(JSON.stringify(info));
const t = info.taps.find(x=>x.id==='shop');
const k = info.r.w / 600;
const cssX = info.r.l + (t.x + t.w/2) * k;
const cssY = info.r.t + (t.y + t.h/2) * k;
console.log('click css', cssX, cssY, 'hit', await page.evaluate(([x,y]) => globalThis.__NEON_MOW__.hud.hitTest(x, y), [ (t.x+t.w/2), (t.y+t.h/2) ]));
await page.mouse.click(cssX, cssY);
await page.waitForTimeout(500);
console.log('after state', await page.evaluate(() => globalThis.__NEON_MOW__.state));
await page.screenshot({path: path.join(root,'tools/shots/dbg-shop.png')});
await browser.close();
