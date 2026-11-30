// 手感体检：跑满一整局，输出出怪密度/击杀节奏/生成点是否在屏外
import { chromium } from 'playwright-core';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const W = Number(process.argv[2] || 1600);
const H = Number(process.argv[3] || 700);
const HTML = process.argv[4] || '霓虹割草_可玩版.html';

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'zh-CN' });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root, HTML)), { waitUntil: 'load' });
await page.waitForTimeout(800);

const out = await page.evaluate(async () => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  // 自动选卡
  const open = g._openLevelUp.bind(g);
  g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };

  // 记录每次出怪的位置是否已经在屏幕外
  const spawnLog = { total: 0, inside: 0, insideDist: [] };
  const origSpawn = g.enemies.spawn.bind(g.enemies);
  g.enemies.spawn = function (key, x, z, hp, sz) {
    const e = origSpawn(key, x, z, hp, sz);
    if (e) {
      spawnLog.total++;
      const p = { x: e.x, z: e.z };
      // 用相机做 NDC 投影
      const vec = g._probeVec || (g._probeVec = g.camera.position.clone());
      vec.set(p.x, 0, p.z).project(g.camera);
      if (Math.abs(vec.x) < 1 && Math.abs(vec.y) < 1) {
        spawnLog.inside++;
        if (spawnLog.insideDist.length < 12) {
          spawnLog.insideDist.push(Math.round(Math.hypot(p.x - g.player.x, p.z - g.player.z)));
        }
      }
    }
    return e;
  };

  // 简易 AI：按到身边怪最少的方向跑，避免自杀
  g._inputDir = () => {
    let rx = 0, rz = 0;
    for (const e of g.enemies.list) {
      if (!e.alive) continue;
      const dx = g.player.x - e.x, dz = g.player.z - e.z, d2 = dx * dx + dz * dz;
      if (d2 < 100) { const d = Math.sqrt(d2) + 0.01; rx += (dx / d) / (d * 0.5 + 0.5); rz += (dz / d) / (d * 0.5 + 0.5); }
    }
    const l = Math.hypot(rx, rz);
    if (l < 0.001) {
      const t = g.time * 0.6;
      return { ix: Math.cos(t), iz: Math.sin(t) };
    }
    return { ix: rx / l, iz: rz / l };
  };

  g._startRun();
  const rows = [];
  let prevKills = 0;
  let prevT = 0;
  const DT = 1 / 60;
  for (let i = 0; i < 300 * 60; i++) {
    if (g.state === 'dead') {
      rows.push({ t: Math.round(g.time), dead: true });
      break;
    }
    g.update(DT);
    if (g.state === 'levelup') g._openLevelUp();
    if (i % (10 * 60) === 0) {
      rows.push({
        t: Math.round(g.time),
        kills: g.stats.kills,
        kps: +((g.stats.kills - prevKills) / Math.max(0.01, g.time - prevT)).toFixed(2),
        alive: g.enemies.list.length,
        near: g.nearCount || 0,
        target: Math.round(g.targetCount || 0),
        lv: g.level,
        hp: Math.round(g.player.hp),
        maxHp: g.player.maxHp,
        wp: JSON.stringify(g.player.wp),
      });
      prevKills = g.stats.kills;
      prevT = g.time;
    }
    if (g.state === 'win') break;
  }
  return { rows, spawnLog, state: g.state, aspect: g.camera.aspect };
});

console.log('viewport', W, 'x', H, 'aspect', out.aspect.toFixed(2), 'final', out.state);
console.log('spawn: total', out.spawnLog.total, 'insideScreen', out.spawnLog.inside,
  `(${((out.spawnLog.inside / Math.max(1, out.spawnLog.total)) * 100).toFixed(0)}%)`,
  'dist', out.spawnLog.insideDist.join(','));
for (const r of out.rows) console.log(JSON.stringify(r));
await browser.close();
