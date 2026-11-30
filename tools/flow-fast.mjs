// 状态机回归（不依赖实时帧率）：手动步进 update，验证 开局→战斗→死亡→复活→通关→重开
// 机器负载高时 flow.mjs 的实时等待会飘，这个脚本用固定步长保证确定性。
import { chromium } from 'playwright-core';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERR ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(600);

const steps = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  const out = [];
  const step = (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      g.update(dt);
      if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
    }
  };
  const snap = (tag) => out.push({ tag, state: g.state, t: +g.time.toFixed(1), lv: g.level, kills: g.stats.kills, hp: Math.round(g.player.hp), theme: g.themeIdx, revives: g.reviveLeft, win: g.state === 'win' });

  // 开局
  g.state = 'ready';
  g._startRun();
  snap('start');
  step(1800);            // 30s
  snap('play-30s');

  // 死亡 → 复活
  g.player.hp = 0;
  g._die();
  step(180);             // 3s 死亡演出
  snap('dead');
  // 复活走激励广告回调，headless 下拿不到，这里只验证「死亡→重开」
  if (g.state === 'dead') { g._startRun(); step(60); snap('restart-after-death'); }

  // 通关
  g.time = 299.9;
  g.timeLeft = 0.1;
  step(360);
  snap('win');

  // 重开
  if (g.state === 'win') { g._startRun(); step(120); snap('restart'); }
  return out;
});
console.log(steps.map((s) => JSON.stringify(s)).join('\n'));
console.log('ERRORS:', errs.length ? errs.slice(0, 5) : 'none');
await browser.close();
