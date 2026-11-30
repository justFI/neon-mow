// 软著说明书配图：从最终可玩版抓取中文界面截图
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const out = '/Users/yangyaohui/Doubao/chats/2026-11-24/new-chat-2/霓虹割草_软著申请/说明书配图';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'zh-CN',
});
page.on('pageerror', (e) => console.log('ERR', e.stack || e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(1200);

// 1) 启动界面（中文标题）
await page.screenshot({ path: path.join(out, '01-启动界面.png') });
console.log('shot 01');

await page.mouse.click(195, 690);
await page.waitForTimeout(200);

// 冻结实时循环，改为手动推进，保证时间点精确
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g._looping = false;
  g._startRun();
  g.render();
  g._inputDir = () => {
    let rx = 0, rz = 0;
    for (const e of g.enemies.list) {
      if (!e.alive) continue;
      const dx = g.player.x - e.x, dz = g.player.z - e.z, d2 = dx * dx + dz * dz;
      if (d2 < 64) { const d = Math.sqrt(d2) + 0.01; rx += (dx / d) / (d * 0.6 + 0.4); rz += (dz / d) / (d * 0.6 + 0.4); }
    }
    rx += -g.player.z * 0.03; rz += g.player.x * 0.03;
    const n = Math.hypot(rx, rz) || 1; return { ix: rx / n, iz: rz / n };
  };
});

async function step(sec, stopOnLevelUp = false) {
  const info = await page.evaluate(({ s, stop }) => {
    const g = globalThis.__NEON_MOW__;
    const dt = 1 / 60;
    let guard = 0;
    while (g.time < s && guard++ < 60 * 400) {
      g.update(dt);
      if (g.state === 'playing') g.player.hp = Math.min(Math.max(g.player.hp, 55), g.player.maxHp);
      if (g.state === 'levelup') {
        if (stop) break;
        g._pickOffer(0);
      }
      if (g.state === 'dead' || g.state === 'win') break;
    }
    g.hud.update(0.05, g);
    g.render();
    return {
      t: Math.round(g.time), lv: g.level, kills: g.stats.kills, state: g.state,
      hp: Math.round(g.player.hp), alive: g.enemies.list.length,
      boss: g.boss ? Math.round(g.boss.hp) : null,
    };
  }, { s: sec, stop: stopOnLevelUp });
  return info;
}

async function shot(name, info) {
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(out, name) });
  console.log(name, JSON.stringify(info));
}

await shot('02-开局战斗.png', await step(12));
await step(32);
await shot('03-升级三选一.png', await step(40, true));
await shot('04-中期战斗.png', await step(60));
await shot('05-BOSS战.png', await step(77));
await shot('06-后期怪海.png', await step(140));

await browser.close();
console.log('done');
