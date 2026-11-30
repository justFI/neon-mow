// 局外成长截图：ready / shop / 死亡结算 / 通关结算，竖屏 390x844 与横屏 1600x700
import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const shots = path.join(root, 'tools/shots');
const VIEWS = [
  { tag: 'p', w: 390, h: 844 },
  { tag: 'l', w: 1600, h: 700 },
];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const url = 'file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html'));
const errs = [];

for (const v of VIEWS) {
  const page = await browser.newPage({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errs.push(`${v.tag} PAGEERR ` + (e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`${v.tag} CONSOLE ` + m.text()); });
  // 预置存档：晶核 260，部分强化已买，便于看价格/当前值/变暗状态
  await page.addInitScript(() => {
    if (!localStorage.getItem('neon_mow_meta_v1')) {
      localStorage.setItem('neon_mow_meta_v1', JSON.stringify({
        cores: 260, up: { hp: 2, dmg: 1, speed: 0, crit: 3, magnet: 5, xp: 0 },
        daily: { date: '', tasks: [] }, totalRuns: 7,
      }));
    }
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  const taps = () => page.evaluate(() => globalThis.__NEON_MOW__.hud.taps.map((t) => t.id).join(','));
  const tapById = async (id) => {
    const info = await page.evaluate(() => { const h = globalThis.__NEON_MOW__.hud; return { taps: h.taps.map((t) => ({ ...t })), LW: h.LW, LH: h.LH }; });
    const t = info.taps.find((a) => a.id === id);
    if (!t) throw new Error(`[${v.tag}] tap "${id}" not found; have: ${info.taps.map((a) => a.id).join(',')}`);
    await page.mouse.click((t.x + t.w / 2) / info.LW * v.w, (t.y + t.h / 2) / info.LH * v.h);
    await page.waitForTimeout(300);
  };

  // 1. 开场（带每日任务，其中一项设为可领取）
  await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    const tk = g.meta.ensureDaily().tasks[0];
    tk.prog = 999; tk.done = true; // 演示"领取"按钮
  });
  await page.waitForTimeout(500);
  console.log(`[${v.tag}] READY taps:`, await taps());
  await page.screenshot({ path: path.join(shots, `meta-ready-${v.tag}.png`) });

  // 2. 强化商店
  await tapById('shop');
  console.log(`[${v.tag}] SHOP taps:`, await taps());
  await page.screenshot({ path: path.join(shots, `meta-shop-${v.tag}.png`) });
  await tapById('back');

  // 3. 死亡结算（模拟一局：击杀 480、存活 190s、完成一项每日任务）
  await tapById('start');
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    g.stats.kills = 900; g.stats.maxCombo = 96; g.time = 190; g.level = 30;
    g.meta.s.daily.tasks.forEach((tk) => { if (!tk.done) tk.prog = tk.goal - 1; });
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const g = globalThis.__NEON_MOW__; g.player.hp = 0; g._die(); });
  for (let i = 0; i < 40; i++) { if ((await page.evaluate(() => globalThis.__NEON_MOW__.state)) === 'dead') break; await page.waitForTimeout(250); }
  console.log(`[${v.tag}] state:`, await page.evaluate(() => globalThis.__NEON_MOW__.state));
  const a = await page.evaluate(() => JSON.stringify(globalThis.__NEON_MOW__.runAward));
  console.log(`[${v.tag}] DEAD award:`, a, 'taps:', await taps());
  await page.screenshot({ path: path.join(shots, `meta-result-dead-${v.tag}.png`) });

  // 4. 通关结算（新一局）
  await tapById('restart');
  await page.waitForTimeout(400);
  await page.evaluate(() => { const g = globalThis.__NEON_MOW__; g.stats.kills = 900; g.stats.time = 300; g.time = 300; g._win(); });
  await page.waitForTimeout(700);
  console.log(`[${v.tag}] WIN award:`, await page.evaluate(() => JSON.stringify(globalThis.__NEON_MOW__.runAward)), 'taps:', await taps());
  await page.screenshot({ path: path.join(shots, `meta-result-win-${v.tag}.png`) });
  await page.close();
}
console.log('ERRORS:', errs.length ? errs : 'none');
await browser.close();
