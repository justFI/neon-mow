import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:2 });
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(900);
await page.mouse.click(195, 690);
await page.waitForTimeout(200);
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._log = [];
  const o = g._pickOffer.bind(g);
  g._pickOffer = (i) => { g._log.push('PICK#'+i+' lv='+g.level+' offers='+g.offers.map(x=>x.title).join('|')); return o(i); };
  const ap = g.player.applyPassive.bind(g.player);
  g.player.applyPassive = (id) => { g._log.push('PASSIVE '+id); return ap(id); };
  g._startRun = g._startRun.bind(g);
});
// 自动跑 22 秒
let ang=0;
await page.mouse.move(120,640); await page.mouse.down();
const end=Date.now()+22000;
while(Date.now()<end){
  let st='';
  try{ st = await page.evaluate(()=>globalThis.__NEON_MOW__.state);}catch(e){break;}
  if(st==='levelup'){ await page.mouse.up(); await page.mouse.click(195,185); await page.waitForTimeout(300); await page.mouse.move(120,640); await page.mouse.down(); continue; }
  if(st!=='playing') break;
  ang+=0.6; await page.mouse.move(120+Math.cos(ang)*50, 640+Math.sin(ang)*50, {steps:3});
  await page.waitForTimeout(110);
}
await page.mouse.up();
const r = await page.evaluate(()=>{
  const g = globalThis.__NEON_MOW__;
  return { lv:g.level, hp:Math.round(g.player.hp), maxHp:g.player.maxHp, wp:JSON.stringify(g.player.wp), passive:JSON.stringify(g.player.passive), picks:g._log.filter(x=>x.startsWith('PICK')).length, log:g._log.join('\n') };
});
console.log(JSON.stringify({lv:r.lv,hp:r.hp,maxHp:r.maxHp,wp:r.wp,passive:r.passive,picks:r.picks},null,1));
console.log('--- LOG ---'); console.log(r.log);
await browser.close();
