import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const shots = path.join(root, 'tools/shots');
const W = 390, H = 844;
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:W,height:H}, deviceScaleFactor:2 });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERR ' + (e.stack||e.message)));
page.on('console', m => { if (m.type()==='error') errs.push('CONSOLE ' + m.text()); });
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(900);

const taps = () => page.evaluate(() => {
  const h = globalThis.__NEON_MOW__.hud;
  return { taps: h.taps.map(t => ({...t})), LW: h.LW, LH: h.LH, state: globalThis.__NEON_MOW__.state };
});
async function tapById(id) {
  const info = await taps();
  const t = info.taps.find(a => a.id === id);
  if (!t) throw new Error(`tap "${id}" not found; have: ${info.taps.map(a=>a.id).join(',')}`);
  const sx = (t.x + t.w/2) / info.LW * W;
  const sy = (t.y + t.h/2) / info.LH * H;
  await page.mouse.click(sx, sy);
  await page.waitForTimeout(260);
  return { sx: Math.round(sx), sy: Math.round(sy) };
}
async function settle(max = 10) {
  for (let i = 0; i < max; i++) {
    const s = await page.evaluate(() => globalThis.__NEON_MOW__.state);
    if (s !== 'levelup') return s;
    await tapById('card0');
  }
  return await page.evaluate(() => globalThis.__NEON_MOW__.state);
}
const st = () => page.evaluate(() => { const g = globalThis.__NEON_MOW__; return { state:g.state, lv:g.level, kills:g.stats.kills, hp:Math.round(g.player.hp), t:+g.time.toFixed(1) }; });

let r = await taps();
console.log('READY taps:', r.taps.map(t=>t.id).join(','));
await page.screenshot({ path: path.join(shots,'f1-ready.png') });
// 局外强化：进入商店、尝试购买第一张卡（晶核不足时只弹提示）、返回
console.log('click shop', await tapById('shop'));
await page.waitForTimeout(300);
r = await taps();
console.log('SHOP taps:', r.taps.map(t=>t.id).join(','), 'state', r.state);
await page.screenshot({ path: path.join(shots,'f1b-shop.png') });
console.log('click buy0', await tapById('buy0'));
console.log('click back', await tapById('back'));
await page.waitForTimeout(200);
console.log('click start', await tapById('start'));
await page.waitForTimeout(1200);
console.log('after start', JSON.stringify(await st()));

// 打到有怪、有升级
await page.waitForTimeout(6000);
await settle();
await page.waitForTimeout(3000);
await settle();
console.log('play 10s', JSON.stringify(await st()));
await page.screenshot({ path: path.join(shots,'f2-play.png') });

// 强制死亡
await page.evaluate(() => { const g = globalThis.__NEON_MOW__; g.player.hp = 0; g._die(); });
await page.waitForTimeout(2200);
console.log('dead', JSON.stringify(await st()));
r = await taps();
console.log('DEAD taps:', r.taps.map(t=>t.id).join(','));
await page.screenshot({ path: path.join(shots,'f3-dead.png') });

await tapById('revive');
await page.waitForTimeout(2600);
console.log('after revive', JSON.stringify(await st()));
await page.screenshot({ path: path.join(shots,'f4-revived.png') });

// 强制通关
await page.evaluate(() => { const g = globalThis.__NEON_MOW__; g.time = 299.9; g.timeLeft = 0.1; });
await page.waitForTimeout(3000);
await settle();
for (let i = 0; i < 40; i++) { if ((await st()).state === 'win') break; await page.waitForTimeout(250); }
console.log('win', JSON.stringify(await st()));
r = await taps();
console.log('WIN taps:', r.taps.map(t=>t.id).join(','));
await page.screenshot({ path: path.join(shots,'f5-win.png') });

await tapById('restart');
await page.waitForTimeout(900);
console.log('after restart', JSON.stringify(await st()));

console.log('ERRORS:', errs.length ? errs : 'none');
await browser.close();
