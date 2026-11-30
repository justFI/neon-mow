// 开始页交互回归：开始 / 商店 / 返回 / 每日任务领取，竖屏与横屏各跑一遍
import { chromium } from 'playwright-core';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const html = 'file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });

let fails = 0;
const check = (cond, msg) => { if (!cond) { fails++; console.log('  FAIL', msg); } else console.log('  ok', msg); };

for (const [w, h] of [[390, 844], [1280, 720], [320, 568]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(html, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  console.log(`\n[${w}x${h}]`);

  const geom = await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    return { taps: g.hud.taps.map((t) => ({ id: t.id, x: t.x, y: t.y, w: t.w, h: t.h })), pw: g.hud.constructor.name, W: g.hud.LW, cssW: g.renderer.domElement.clientWidth };
  });
  const scale = geom.cssW / geom.W;
  const tapAt = async (id) => {
    const t = geom.taps.find((x) => x.id === id);
    if (!t) return false;
    await page.mouse.click((t.x + t.w / 2) * scale, (t.y + t.h / 2) * scale);
    await page.waitForTimeout(400);
    return true;
  };

  // 开始按钮
  check(await tapAt('start'), '找到并点击开始按钮');
  let st = await page.evaluate(() => globalThis.__NEON_MOW__.state);
  check(st === 'playing', '点击后进入 playing（实际 ' + st + '）');

  // 回开始页：重载页面，拿一个干净的 ready 状态再测商店
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1200);
  check(await tapAt('shop'), '点击强化按钮');
  st = await page.evaluate(() => globalThis.__NEON_MOW__.state);
  check(st === 'shop', '进入 shop（实际 ' + st + '）');

  // 商店里返回
  const back = await page.evaluate(() => globalThis.__NEON_MOW__.hud.taps.find((t) => t.id === 'back'));
  check(!!back, '商店有返回按钮');
  if (back) await page.mouse.click((back.x + back.w / 2) * scale, (back.y + back.h / 2) * scale);
  await page.waitForTimeout(400);
  st = await page.evaluate(() => globalThis.__NEON_MOW__.state);
  check(st === 'ready', '返回后回到 ready（实际 ' + st + '）');

  // 每日任务领取：把第一个任务置为完成，重绘后点领取
  const claimInfo = await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    const d = g.meta.ensureDaily();
    const tk = d.tasks[0];
    tk.prog = tk.goal; tk.done = true;
    g.hud.dirty = true;
    return { id: tk.id, cores: g.meta.cores };
  });
  await page.waitForTimeout(500);
  const claimTap = await page.evaluate(() => {
    const t = globalThis.__NEON_MOW__.hud.taps.find((x) => x.id === 'claim0');
    return t ? { x: t.x, y: t.y, w: t.w, h: t.h } : null;
  });
  check(!!claimTap, '完成后出现领取按钮（任务 ' + claimInfo.id + '）');
  if (claimTap) {
    await page.mouse.click((claimTap.x + claimTap.w / 2) * scale, (claimTap.y + claimTap.h / 2) * scale);
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ cores: globalThis.__NEON_MOW__.meta.cores, claimed: globalThis.__NEON_MOW__.meta.ensureDaily().tasks[0].claimed }));
    check(after.claimed === true && after.cores > claimInfo.cores, `领取生效（晶核 ${claimInfo.cores} → ${after.cores}）`);
  }

  check(errs.length === 0, '无脚本错误' + (errs.length ? '：' + errs.join(' | ') : ''));
  await page.close();
}

await browser.close();
console.log('\nRESULT:', fails === 0 ? 'ALL PASS' : fails + ' FAILED');
process.exitCode = fails ? 1 : 0;
