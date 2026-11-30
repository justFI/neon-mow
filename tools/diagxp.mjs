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

console.log(await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  const st = { drop:0, dropVal:0, fail:0, add:0, addVal:0, orbsFullFrames:0 };
  const origDrop = g.pickups.dropXP.bind(g.pickups);
  g.pickups.dropXP = (x,z,val) => {
    st.drop++; st.dropVal += val;
    const before = g.pickups.orbs.filter(o=>o.active).length;
    origDrop(x,z,val);
    const after = g.pickups.orbs.filter(o=>o.active).length;
    if (after === before && before >= 240) st.fail++;
  };
  const origAdd = g.addXp.bind(g);
  g.addXp = (v) => { st.add++; st.addVal += v; return origAdd(v); };
  g._inputDir = () => {
    let rx=0, rz=0;
    for (const e of g.enemies.list){ if(!e.alive) continue;
      const dx=g.player.x-e.x, dz=g.player.z-e.z, d2=dx*dx+dz*dz;
      if(d2<64){ const d=Math.sqrt(d2)+0.01; rx+=(dx/d)/(d*0.6+0.4); rz+=(dz/d)/(d*0.6+0.4);}
    }
    rx += -g.player.z*0.03; rz += g.player.x*0.03;
    const n=Math.hypot(rx,rz)||1; return { ix:rx/n, iz:rz/n };
  };
  for (let i=0;i<60*60;i++){
    g.update(1/60);
    if (g.state==='levelup') g._pickOffer(0);
    if (i%600===0) st.orbsFullFrames = Math.max(st.orbsFullFrames, g.pickups.orbs.filter(o=>o.active).length);
  }
  st.maxOrbsActive = st.orbsFullFrames;
  st.lv = g.level; st.kills = g.stats.kills;
  return st;
}));
await browser.close();
