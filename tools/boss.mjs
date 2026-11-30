import { chromium } from 'playwright-core';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(900);
await page.mouse.click(195, 690);
await page.waitForTimeout(300);

// 推进到第一个 BOSS 登场（70s）。测试期给玩家厚血，便于稳定观察 BOSS 战画面。
const a = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g.player.maxHp = 99999; g.player.hp = 99999;
  g._inputDir = () => {
    const t = g.time;
    return { ix: Math.cos(t * 0.7), iz: Math.sin(t * 0.7) };
  };
  const dt = 1 / 60;
  for (let i = 0; i < 73 * 60; i++) {
    g.update(dt);
    if (g.state === 'levelup') g._pickOffer(0);
  }
  g.hud.update(0.05, g);
  g.render();
  const b = g.boss;
  return {
    t: +g.time.toFixed(1), lv: g.level, kills: g.stats.kills,
    enemies: g.enemies.list.length, near: g.nearCount,
    boss: b ? { name: b.bossName, hp: Math.round(b.hp), max: b.maxHp, phase: b.bossPhase, size: +b.size.toFixed(2) } : null,
    bullets: g.hazards.list.length,
  };
});
console.log('BOSS-1', JSON.stringify(a));
await page.screenshot({ path: path.join(root, 'tools/shots/boss-1.png') });

// 继续打到二阶段（弹幕）
const b = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  const dt = 1 / 60;
  for (let i = 0; i < 90 * 60; i++) {
    g.update(dt);
    if (g.state === 'levelup') g._pickOffer(0);
    if (g.boss && g.boss.bossPhase >= 2 && g.hazards.list.length > 6) break;
  }
  g.hud.update(0.05, g);
  g.render();
  const bs = g.boss;
  return {
    t: +g.time.toFixed(1), state: g.state,
    boss: bs ? { hp: Math.round(bs.hp), phase: bs.bossPhase } : null,
    bullets: g.hazards.list.length, enemies: g.enemies.list.length, near: g.nearCount,
    playerHp: Math.round(g.player.hp),
  };
});
console.log('BOSS-2', JSON.stringify(b));
await page.screenshot({ path: path.join(root, 'tools/shots/boss-2.png') });

await browser.close();
console.log('boss test done');
