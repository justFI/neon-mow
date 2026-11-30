// 主题推进回归：跑到各章节边界，检查地面贴图/雾色/BGM 情绪是否按预期切换
import { chromium } from 'playwright-core';
import path from 'node:path';
const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const shots = path.join(root, 'tools/shots');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('ERR', e.stack || e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERR', m.text()); });
await page.goto('file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html')), { waitUntil: 'load' });
await page.waitForTimeout(700);
const startPos = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  const t = g.hud.taps.find((x) => x.id === 'start');
  const scale = g.renderer.domElement.clientWidth / g.hud.LW;
  return t ? { x: (t.x + t.w / 2) * scale, y: (t.y + t.h / 2) * scale } : null;
});
if (!startPos) throw new Error('start button not found in hud.taps');
await page.mouse.click(startPos.x, startPos.y);
await page.waitForTimeout(120);

await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  globalThis.__bot = () => {
    let rx = 0, rz = 0;
    for (const e of g.enemies.list) {
      if (!e.alive) continue;
      const dx = g.player.x - e.x, dz = g.player.z - e.z, d2 = dx * dx + dz * dz;
      if (d2 < 64) { const d = Math.sqrt(d2) + 0.01; rx += (dx / d) / (d * 0.6 + 0.4); rz += (dz / d) / (d * 0.6 + 0.4); }
    }
    rx += -g.player.z * 0.03; rz += g.player.x * 0.03;
    const n = Math.hypot(rx, rz) || 1; return { ix: rx / n, iz: rz / n };
  };
  g._inputDir = globalThis.__bot;
  const origOpen = g._openLevelUp.bind(g);
  g._openLevelUp = () => {
    origOpen();
    if (g.offers && g.offers.length) g._pickOffer(0);
  };
  // 记录每次主题切换
  globalThis.__THEME_LOG__ = [];
  const orig = g._applyTheme.bind(g);
  g._applyTheme = (i, inst) => { globalThis.__THEME_LOG__.push({ i, inst: !!inst, t: +g.time.toFixed(2) }); orig(i, inst); };
  // 记录 BGM 情绪切换
  globalThis.__MOOD_LOG__ = [];
  const om = g.audio.setMood.bind(g.audio);
  g.audio.setMood = (m) => { globalThis.__MOOD_LOG__.push({ m, t: +g.time.toFixed(2), boss: !!g.boss }); om(m); };
});

async function at(sec) {
  const info = await page.evaluate((s) => {
    const g = globalThis.__NEON_MOW__;
    // 只验证主题推进：给玩家加厚血量，避免中途被 BOSS 打死打断采样
    g.player.maxHp = 1e9;
    while (g.time < s && g.state !== 'dead' && g.state !== 'win') {
      g.player.hp = g.player.maxHp;
      g.update(1 / 60);
      if (g.state === 'levelup') g._pickOffer(0);
    }
    return {
      t: +g.time.toFixed(1), theme: g.themeIdx, label: g.themeIdx >= 0 ? ['翠原', '石廊', '深渊', '深渊核心'][g.themeIdx] : '-',
      tex: g.groundMat && g.groundMat.map ? (g.groundMat.map.image && g.groundMat.map.image.src ? 'inline' : 'tex') : 'none',
      groundColor: g.groundMat ? '#' + g.groundMat.color.getHexString() : '-',
      fog: '#' + g.scene.fog.color.getHexString(), bloom: +g.post.bloom.strength.toFixed(2),
      mood: g.audio.mood, intensity: +g.audio.intensity.toFixed(2),
      bushRatio: +g.scenery.ratio.bush.toFixed(2), rockRatio: +g.scenery.ratio.rock.toFixed(2),
      dust: '#' + g.scenery.dust.material.color.getHexString(),
    };
  }, sec);
  console.log(JSON.stringify(info));
  return info;
}

await at(60);
await at(74);
await at(146);
await at(216);
await page.screenshot({ path: path.join(shots, 'theme-core.png') });
const logs = await page.evaluate(() => ({ themes: globalThis.__THEME_LOG__, moods: globalThis.__MOOD_LOG__ }));
console.log('THEMES', JSON.stringify(logs.themes));
console.log('MOODS', JSON.stringify(logs.moods));
await browser.close();
