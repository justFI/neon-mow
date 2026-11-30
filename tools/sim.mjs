import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:2 });
page.on('pageerror', e => console.log('ERR', e.stack||e.message));
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(800);
await page.evaluate(() => globalThis.__NEON_MOW__._startRun());
await page.waitForTimeout(200);

const out = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  // 机器人走位：躲开最近的一坨怪，并绕场
  g._inputDir = () => {
    let rx=0, rz=0;
    const list = g.enemies.list;
    for (let i=0;i<list.length;i++){
      const e=list[i]; if(!e.alive) continue;
      const dx=g.player.x-e.x, dz=g.player.z-e.z;
      const d2=dx*dx+dz*dz;
      if(d2<64){ const d=Math.sqrt(d2)+0.01; rx+=(dx/d)/(d*0.6+0.4); rz+=(dz/d)/(d*0.6+0.4); }
    }
    rx += -g.player.z*0.03; rz += g.player.x*0.03;
    const n = Math.hypot(rx,rz)||1;
    return { ix: rx/n*1.0, iz: rz/n*1.0 };
  };
  const rows = [];
  let picks = 0;
  const dt = 1/60;
  for (let i=0;i<1500*60;i++){
    g.update(dt);
    if (g.state === 'levelup') {
      // 简单策略：优先武器升级/解锁，其次被动，其次进化
      const rank = (o) => (o.kind==='evo'?0:o.kind==='lv'?1:o.kind==='new'?2:3);
      let bi=0; let best=99;
      g.offers.forEach((o,idx)=>{ const r=rank(o); if(r<best){best=r;bi=idx;} });
      g._pickOffer(bi); picks++;
    }
    if (i % 600 === 0) rows.push({ t:+(i/60).toFixed(0), lv:g.level, k:g.stats.kills, en:g.enemies.list.length, near:g.nearCount,
        hp:Math.round(g.player.hp), maxHp:g.player.maxHp,
        pspd:+g.player.speed.toFixed(2),
        chaser:+(g.player.speed*1.05*(1+Math.min(0.12,g.level*0.003))).toFixed(2),
        runner:+(g.player.speed*1.12*(1+Math.min(0.12,g.level*0.003))).toFixed(2) });
    if (g.state === 'dead' || g.state === 'win') { rows.push({ t:+(i/60).toFixed(0), END:g.state, k:g.stats.kills, lv:g.level, picks }); break; }
  }
  return rows;
});
for (const r of out) console.log(JSON.stringify(r));
await browser.close();
