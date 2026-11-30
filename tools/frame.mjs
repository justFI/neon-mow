import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const shots = path.join(root,'tools/shots');
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox'] });
const page = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:2 });
page.on('pageerror', e => console.log('ERR', e.stack||e.message));
page.on('console', m => { if (m.type()==='error') console.log('CONSOLE-ERR', m.text()); });
await page.goto('file://' + encodeURI(path.join(root,'霓虹割草_可玩版.html')), {waitUntil:'load'});
await page.waitForTimeout(800);
await page.mouse.click(195, 690);
await page.waitForTimeout(150);

await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  globalThis.__bot = () => {
    let rx=0, rz=0;
    for (const e of g.enemies.list){ if(!e.alive) continue;
      const dx=g.player.x-e.x, dz=g.player.z-e.z, d2=dx*dx+dz*dz;
      if(d2<64){ const d=Math.sqrt(d2)+0.01; rx+=(dx/d)/(d*0.6+0.4); rz+=(dz/d)/(d*0.6+0.4);}
    }
    rx += -g.player.z*0.03; rz += g.player.x*0.03;
    const n=Math.hypot(rx,rz)||1; return { ix:rx/n, iz:rz/n };
  };
  g._inputDir = globalThis.__bot;
  // 截图期间自动秒选卡，避免画面被升级弹窗挡住
  const origOpen = g._openLevelUp.bind(g);
  g._openLevelUp = () => {
    origOpen();
    if (g.offers && g.offers.length) {
      const rank = (o) => (o.kind==='evo'?0:o.kind==='lv'?1:o.kind==='new'?2:3);
      let bi=0, best=99;
      g.offers.forEach((o,i)=>{ const r=rank(o); if(r<best){best=r;bi=i;} });
      g._pickOffer(bi);
    }
  };
});

async function at(sec, name) {
  await page.evaluate((s) => {
    const g = globalThis.__NEON_MOW__;
    const target = s;
    while (g.time < target && g.state !== 'dead' && g.state !== 'win') {
      g.update(1/60);
      if (g.state === 'levelup') {
        const rank = (o) => (o.kind==='evo'?0:o.kind==='lv'?1:o.kind==='new'?2:3);
        let bi=0, best=99;
        g.offers.forEach((o,i)=>{ const r=rank(o); if(r<best){best=r;bi=i;} });
        g._pickOffer(bi);
      }
    }
    if (!g._looping) { g._looping = true; g._last = 0; g.start(); }
  }, sec);
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    return { t: Math.round(g.time), lv: g.level, kills: g.stats.kills, alive: g.enemies.list.length,
             fps: g._fps, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles,
             hp: Math.round(g.player.hp) };
  });
  console.log(name, JSON.stringify(info));
  await page.screenshot({ path: path.join(shots, name) });
}

await at(75, 'm1-75s.png');
await at(150, 'm2-150s.png');
await at(245, 'm3-245s.png');
await browser.close();
