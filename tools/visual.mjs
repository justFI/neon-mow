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
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._spawnOne_bak = g._spawnOne;
  g._spawnOne = () => {};            // 停止自动出怪
  g.enemies.clear();
  // 环形摆怪，四种类型都放
  const kinds = ['chaser','chaser','runner','tank','chaser','chaser','runner','tank'];
  for (let i = 0; i < 32; i++) {
    const a = (i/32)*Math.PI*2;
    const r = 3.2 + (i%3)*0.9;
    g.enemies.spawn(kinds[i%kinds.length], g.player.x+Math.cos(a)*r, g.player.z+Math.sin(a)*r, 1);
  }
  g.enemies.spawn('elite', g.player.x+4.2, g.player.z-2.2, 1.2);
  for (let i=0;i<10;i++){ const a=i/10*6.28; g.pickups.dropXP(g.player.x+Math.cos(a)*7, g.player.z+Math.sin(a)*7, 1); }
  g.weapons.timers.pulse = 0;
  g._noSpawn = true;
});
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(root,'tools/shots/v1-enemies.png') });
console.log(await page.evaluate(()=>{
  const g = globalThis.__NEON_MOW__;
  const m = g.enemies.meshes;
  return { counts: Object.fromEntries(Object.keys(m).map(k=>[k,m[k].mesh.count])),
           camY:+g.camera.position.y.toFixed(2), camZ:+g.camera.position.z.toFixed(2),
           fov:g.camera.fov, aspect:+g.camera.aspect.toFixed(3),
           gridVisible: !!g.scene.children.find(o=>o.type==='LineSegments') };
}));
await browser.close();
