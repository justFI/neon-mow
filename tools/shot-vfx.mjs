// 技能特效抓图：冻结模拟后逐个技能手动点燃，取"击中瞬间"的帧
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const outDir = path.join(root, 'tools/shots/vfx');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

const cases = [
  { w: 1600, h: 700, tag: 'wide' },
  { w: 390, h: 844, tag: 'portrait' },
];

for (const c of cases) {
  const page = await browser.newPage({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 2, locale: 'zh-CN' });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
  await page.waitForTimeout(700);

  await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    const open = g._openLevelUp.bind(g);
    g._openLevelUp = () => { open(); if (g.offers && g.offers.length) g._pickOffer(0); };
    g._inputDir = () => ({ ix: 0, iz: 0 });
    g._startRun();
    // 满级武器，方便看进化后的特效
    g.player.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8 };
    g.__quiet = (n) => { const t = g.weapons.timers; const save = { ...t }; t.pulse = 1e9; t.nova = 1e9; t.bolt = 1e9; g.__step(n); t.pulse = save.pulse; t.nova = save.nova; t.bolt = save.bolt; };
    g.__step = (n) => {
      for (let i = 0; i < n; i++) {
        g.update(1 / 60);
        if (g.state === 'levelup') g._openLevelUp();
      }
      g.hud.update(1 / 60, g);
      g.render();
    };
  });

  // 先跑 40 秒把怪堆起来（玩家不动，靠环绕刃+新星清场）
  await page.evaluate(() => globalThis.__NEON_MOW__.__step(40 * 60));

  const shots = [
    { tag: 'nova', fn: () => { const g = globalThis.__NEON_MOW__; g.__quiet(40); g.weapons.fireNova(g.player, g.weapons.novaStats(g.player)); g.__step(7); } },
    { tag: 'bolt', fn: () => { const g = globalThis.__NEON_MOW__; g.__quiet(40); g.weapons.fireBolt(g.player, g.weapons.boltStats(g.player)); g.__step(3); } },
    { tag: 'pulse', fn: () => { const g = globalThis.__NEON_MOW__; g.__quiet(40); g.weapons.firePulse(g.player, g.weapons.pulseStats(g.player)); g.__step(10); } },
    { tag: 'live', fn: () => { globalThis.__NEON_MOW__.__step(40); } },
  ];

  for (const s of shots) {
    await page.evaluate(s.fn);
    const file = path.join(outDir, `${c.tag}-${s.tag}.png`);
    await page.screenshot({ path: file });
    console.log('shot', file);
  }
  await page.close();
}
await browser.close();
