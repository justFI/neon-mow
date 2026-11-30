import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const html = 'file://' + encodeURI(path.join(root, process.env.NM_HTML || '霓虹割草_可玩版.html'));
const outDir = path.join(root, 'tools/shots', process.env.NM_OUT || 'ready');
fs.mkdirSync(outDir, { recursive: true });

const SIZES = (process.env.NM_SIZES ? JSON.parse(process.env.NM_SIZES) : [
  [320, 568, 2],   // iPhone SE1
  [360, 640, 2],   // 小屏安卓
  [375, 812, 2],   // iPhone X
  [390, 844, 2],   // iPhone 14
  [430, 932, 2],   // iPhone 14 Pro Max
  [768, 1024, 1],  // iPad 竖屏
  [1024, 640, 1],  // 横屏（矮）
  [1280, 720, 1],  // 桌面 16:9
  [1600, 1000, 1], // 桌面 16:10
  [1920, 1080, 1], // 桌面全高清
]);

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

for (const [w, h, dsf] of SIZES) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
  const errs = [];
  page.on('pageerror', e => errs.push('ERR ' + (e.stack || e.message)));
  page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await page.goto(html, { waitUntil: 'load' });
  await page.waitForTimeout(1600);
  const info = await page.evaluate(() => {
    const g = globalThis.__NEON_MOW__;
    if (!g) return { missing: true };
    const hud = g.hud;
    return {
      platform: [g.platformW || 0, g.platformH || 0],
      canvas: [hud.LW, hud.LH],
      k: +hud.k.toFixed(3),
      land: hud.land,
      state: g.state,
      taps: hud.taps.map(t => ({ id: t.id, x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) })),
    };
  }).catch(e => ({ evalErr: String(e) }));
  console.log(`${w}x${h}@${dsf}`, JSON.stringify(info), errs.length ? errs.join(' | ') : '');
  await page.screenshot({ path: path.join(outDir, `ready-${w}x${h}.png`) });
  await page.close();
}

await browser.close();
