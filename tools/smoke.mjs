import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console:' + m.text()); });
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')) + '?nm_autostart=1', { waitUntil: 'load' });
await page.waitForTimeout(9000);
const s = await page.evaluate(() => { const g = globalThis.__NEON_MOW__; return { t: +g.time.toFixed(1), kills: g.stats.kills, alive: g.enemies.list.length, state: g.state }; });
console.log('state', JSON.stringify(s), 'errors', JSON.stringify(errs));
await browser.close();
