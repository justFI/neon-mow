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
  g._inputDir = () => { const n=Math.hypot(1,0.3); return {ix:1/n, iz:0.3/n}; };
  for (let i=0;i<150*60;i++){ g.update(1/60); if(g.state==='levelup') g._pickOffer(0); }
  const rows = [];
  for (const c of g.scene.children) {
    rows.push({ type: c.type, geo: c.geometry ? c.geometry.type : '', mat: c.material ? (c.material.type||'') : '',
      vis: c.visible, sc: [ +c.scale.x.toFixed(2), +c.scale.y.toFixed(2), +c.scale.z.toFixed(2) ],
      pos: [ +c.position.x.toFixed(1), +c.position.y.toFixed(1), +c.position.z.toFixed(1) ], name: c.name||'' });
  }
  return { n: g.scene.children.length, rows };
});
console.log('children', out.n);
for (const r of out.rows) console.log(JSON.stringify(r));
await browser.close();
