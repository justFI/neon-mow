// 终局密度验证：给机器人叠无敌，只看 150~300s 的出怪/击杀节奏（不改游戏逻辑）
import { chromium } from 'playwright-core';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const W = Number(process.argv[2] || 390), H = Number(process.argv[3] || 844);
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'zh-CN' });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(700);

const out = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  const open = g._openLevelUp.bind(g);
  g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
  g._inputDir = () => { const t = g.time * 0.55; return { ix: Math.cos(t), iz: Math.sin(t) }; };
  g._startRun();
  const rows = [];
  let pk = 0, pt = 0;
  for (let i = 0; i < 300 * 60; i++) {
    g.player.invuln = 9; // 无敌，只看密度
    g.update(1 / 60);
    if (g.state === 'levelup') g._openLevelUp();
    if (i % (20 * 60) === 0) {
      rows.push({ t: Math.round(g.time), kps: +((g.stats.kills - pk) / Math.max(0.01, g.time - pt)).toFixed(1),
        alive: g.enemies.list.length, near: g.nearCount, target: Math.round(g.targetCount), lv: g.level });
      pk = g.stats.kills; pt = g.time;
    }
    if (g.state === 'win') break;
  }
  return { rows, state: g.state, kills: g.stats.kills, cap: g.enemies.cap };
});
console.log('viewport', W, H, 'state', out.state, 'kills', out.kills, 'cap', out.cap);
for (const r of out.rows) console.log(JSON.stringify(r));
await browser.close();
