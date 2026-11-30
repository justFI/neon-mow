import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const shots = path.join(root, 'tools', 'shots');
fs.mkdirSync(shots, { recursive: true });
const url = 'file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html'));

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const logs = [];
page.on('console', (m) => { if (m.type() !== 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.stack || e.message}`));

await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(1000);

const probe = async (tag) => {
  const s = await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    if (!g) return { err: 'no game' };
    return {
      st: g.state, t: +g.time.toFixed(1), lv: g.level,
      kills: g.stats.kills, enemies: g.enemies.list.length,
      hp: Math.round(g.player.hp), xp: g.xp, need: g.xpNeed,
      fps: g._fps || 0,
    };
  });
  console.log(tag.padEnd(12), JSON.stringify(s));
  return s;
};

const shot = async (n) => page.screenshot({ path: path.join(shots, n) });

// 选卡：点第一张
const pickCard = async () => {
  await page.mouse.click(195, 266);
  await page.waitForTimeout(350);
};

// 自动打一局：机器人会往怪少的方向绕行（近似真实玩家走位）
const play = async (seconds) => {
  const end = Date.now() + seconds * 1000;
  const bx = 115, by = 640;
  await page.mouse.move(bx, by);
  await page.mouse.down();
  while (Date.now() < end) {
    let info;
    try {
      info = await page.evaluate(() => {
        const g = globalThis.__NEON_MOW__;
        if (!g) return { st: 'none' };
        let rx = 0, rz = 0;
        for (let i = 0; i < g.enemies.list.length; i++) {
          const e = g.enemies.list[i];
          if (!e.alive) continue;
          const dx = g.player.x - e.x, dz = g.player.z - e.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 42) { const d = Math.sqrt(d2) + 0.01; rx += (dx / d) / d; rz += (dz / d) / d; }
        }
        rx += -g.player.z * 0.06; rz += g.player.x * 0.06;
        const n = Math.hypot(rx, rz) || 1;
        return { st: g.state, x: rx / n, y: rz / n };
      });
    } catch { break; }
    if (info.st === 'levelup') { await page.mouse.up(); await pickCard(); await page.mouse.move(bx, by); await page.mouse.down(); continue; }
    if (info.st === 'dead' || info.st === 'win' || info.st === 'none') break;
    await page.mouse.move(bx + info.x * 55, by + info.y * 55, { steps: 3 });
    await page.waitForTimeout(130);
  }
  await page.mouse.up();
};

await shot('01-ready.png');
await probe('READY');

await page.mouse.click(195, 690);
await page.waitForTimeout(400);
await probe('START');

// 前 6 秒：验证首爽点
await play(6);
await probe('T+6');
await shot('02-early.png');

// 打到升级
await play(10);
await probe('T+16');
await shot('03-combat.png');

// 继续
await play(10);
await probe('T+26');

// 压力测试：灌入大量敌人看密度与性能
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g.time = 140;
  for (let i = 0; i < 150; i++) g._spawnOne();
});
await page.waitForTimeout(2200);
await probe('SWARM');
await shot('04-swarm.png');

// 死亡
await page.evaluate(() => { const g = globalThis.__NEON_MOW__; g.player.hp = 3; g.player.invuln = 0; });
await page.waitForTimeout(2500);
await probe('DEAD');
await shot('05-dead.png');

// 复活（浏览器内为模拟广告，2.2s）
await page.mouse.click(195, 481);
await page.waitForTimeout(3600);
await probe('REVIVED');
await shot('06-revived.png');

// 通关
await page.evaluate(() => { const g = globalThis.__NEON_MOW__; g.time = 299.2; });
await page.waitForTimeout(2500);
await probe('WIN');
await shot('07-win.png');

console.log('\n--- LOGS ---');
console.log(logs.join('\n') || '(none)');
await browser.close();
