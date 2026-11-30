// 迭代专项验收脚本（Wave 3）：7 项功能断言 + 6 张高清视觉验收截图
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const shotDir = path.join(root, 'tools/shots/iter');
fs.mkdirSync(shotDir, { recursive: true });
const htmlUrl = 'file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html'));

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

const errs = [];
const results = [];
const record = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${name}]${detail ? ' - ' + detail : ''}`);
};

const attachListeners = (page, tag) => {
  page.on('pageerror', (e) => errs.push(`[${tag}] PAGEERR: ${e.stack || e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(`[${tag}] CONSOLE: ${m.text()}`);
  });
};

// ================= 1) 竖屏页面：7 项核心断言 + 5 张竖屏高清截图 =================
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
attachListeners(page, 'portrait');
await page.goto(htmlUrl, { waitUntil: 'load', timeout: 90000 });
await page.waitForTimeout(700);

const assertions = await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);

  const step = (n, dt = 1 / 60, autoPick = false) => {
    for (let i = 0; i < n; i++) {
      g.update(dt);
      if (autoPick && g.state === 'levelup' && g.offers.length) g._pickOffer(0);
    }
  };

  const out = {};

  // 断言 2：脉冲枪进化 Bug 修复
  {
    g._startRun();
    g.player.wp.pulse = 8;
    g.player.evolved.pulse = true;
    const target = g.enemies.spawn('tank', g.player.x + 8, g.player.z, 100);
    if (target) target.hp = 5000;
    g.weapons.timers.pulse = 0;
    step(4);
    const hitBullets = g.weapons.bullets.filter((b) => b.active && b.evolved === true && b.scale === 1.45);
    out.pulseEvo = {
      ok: hitBullets.length > 0,
      detail: `active evolved bullets=${hitBullets.length}, totalActive=${g.weapons.bullets.filter((b) => b.active).length}`,
    };
  }

  // 断言 3：第 5 武器「秘法陨石」生效
  {
    g._startRun();
    g.player.wp.pulse = 0;
    g.player.wp.meteor = 4;
    const e = g.enemies.spawn('tank', g.player.x + 8, g.player.z, 100);
    e.hp = 5000;
    e.maxHp = 5000;
    e.spdRatio = 0;
    e.speed = 0;
    const hp0 = e.hp;
    g.weapons.timers.meteor = 0;
    step(2);
    const launched = g.weapons.meteors.filter((m) => m.active).length;
    step(45); // 陨石下落 dur=0.42s → 命中并生成火海
    const zones = g.weapons.burnZones.filter((z) => z.active).length;
    const hpAfterImpact = e.hp;
    step(35); // 火海持续灼烧 tick=0.45s
    const hpAfterBurn = e.hp;
    out.meteor = {
      ok: launched > 0 && zones > 0 && hpAfterImpact < hp0 && hpAfterBurn < hpAfterImpact,
      detail: `launched=${launched}, burnZones=${zones}, hp=${hp0}->${Math.round(hpAfterImpact)}->${Math.round(hpAfterBurn)}`,
    };
  }

  // 断言 4：主动闪避 Dash 生效
  {
    g._startRun();
    g.keys['d'] = true;
    const x0 = g.player.x;
    const z0 = g.player.z;
    g._doDash();
    const immediateOk = g.player.dashT > 0 && g.player.dashCd > 0 && g.player.invuln >= 0.3;
    const dashT0 = g.player.dashT;
    const dashCd0 = g.player.dashCd;
    const invuln0 = g.player.invuln;
    const normalDist = g.player.speed * (12 / 60);
    step(12);
    g.keys['d'] = false;
    const dist = Math.hypot(g.player.x - x0, g.player.z - z0);
    out.dash = {
      ok: immediateOk && dist > normalDist * 1.8,
      detail: `dashT=${dashT0.toFixed(2)}, dashCd=${dashCd0.toFixed(2)}, invuln=${invuln0.toFixed(2)}, dist=${dist.toFixed(2)} vs normal=${normalDist.toFixed(2)}`,
    };
  }

  // 断言 5：BOSS 火球致死 Bug 修复
  {
    g._startRun();
    g.player.hp = 5;
    g.player.invuln = 0;
    g.player.dead = false;
    g.hazards.list.push({ x: g.player.x, z: g.player.z, vx: 0, vz: 0, life: 3, dmg: 12, r: 0.32 });
    step(1);
    const stDying = g.state;
    step(90);
    const stDead = g.state;
    out.bossFireballKill = {
      ok: stDying === 'dying' && stDead === 'dead',
      detail: `afterHit=${stDying}, after90Frames=${stDead}`,
    };
  }

  // 断言 6：全屏磁铁 / 秘法核爆 / 屏外追踪生效
  {
    g._startRun();
    g.pickups.dropChest(g.player.x + 24, g.player.z);
    g.pickups.dropMagnet(g.player.x - 24, g.player.z);
    g.pickups.dropBomb(g.player.x, g.player.z + 24);
    const trackCnt = g.pickups.getTrackables().length;

    g.pickups.dropXP(g.player.x + 12, g.player.z, 12);
    g.pickups.dropXP(g.player.x - 12, g.player.z, 12);
    g.onPickupMagnet();
    const activeOrbs = g.pickups.orbs.filter((o) => o.active);
    const allForced = activeOrbs.length >= 2 && activeOrbs.every((o) => o.forced === true);

    for (let i = 0; i < 6; i++) {
      g.enemies.spawn('chaser', g.player.x + 8 + (i % 3), g.player.z + Math.floor(i / 3) * 2, 1);
    }
    const nearBefore = g.enemies.list.filter((e) => e.alive && !e.cfg.isBoss && Math.hypot(e.x - g.player.x, e.z - g.player.z) <= 24).length;
    g.onPickupBomb();
    const nearAfter = g.enemies.list.filter((e) => e.alive && !e.cfg.isBoss && Math.hypot(e.x - g.player.x, e.z - g.player.z) <= 24).length;

    out.powerupsTrack = {
      ok: trackCnt >= 3 && allForced && nearBefore >= 6 && nearAfter === 0,
      detail: `trackables=${trackCnt}, orbsForced=${allForced}(${activeOrbs.length}), bombNear=${nearBefore}->${nearAfter}`,
    };
  }

  // 断言 7：升级重随生效
  {
    g._startRun();
    g.addXp(g.xpNeed + 1);
    const st1 = g.state;
    const len1 = g.offers.length;
    const rr1 = g.rerollLeft;
    g._rerollOffers();
    const rr2 = g.rerollLeft;
    const len2 = g.offers.length;
    out.reroll = {
      ok: st1 === 'levelup' && len1 === 3 && rr1 === 2 && rr2 === 1 && len2 === 3,
      detail: `state=${st1}, offers=${len1}->${len2}, rerollLeft=${rr1}->${rr2}`,
    };
  }

  return out;
});

record('脉冲枪进化 Bug 修复', assertions.pulseEvo.ok, assertions.pulseEvo.detail);
record('第 5 武器「秘法陨石」生效', assertions.meteor.ok, assertions.meteor.detail);
record('主动闪避 Dash 生效', assertions.dash.ok, assertions.dash.detail);
record('BOSS 火球致死 Bug 修复', assertions.bossFireballKill.ok, assertions.bossFireballKill.detail);
record('全屏磁铁 / 秘法核爆 / 屏外追踪生效', assertions.powerupsTrack.ok, assertions.powerupsTrack.detail);
record('升级重随生效', assertions.reroll.ok, assertions.reroll.detail);

// ---------------- 截图 1: 01-meadow-combat.png ----------------
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._startRun();
  g._inputDir = () => {
    let rx = 0, rz = 0;
    for (const e of g.enemies.list) {
      if (!e.alive) continue;
      const dx = g.player.x - e.x, dz = g.player.z - e.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 36) {
        const d = Math.sqrt(d2) + 0.01;
        rx += (dx / d) / (d + 0.4);
        rz += (dz / d) / (d + 0.4);
      }
    }
    rx += Math.cos(g.time * 0.6) * 0.4;
    rz += Math.sin(g.time * 0.6) * 0.4;
    const n = Math.hypot(rx, rz) || 1;
    return { ix: rx / n, iz: rz / n };
  };
  for (let i = 0; i < 900; i++) {
    g.player.hp = Math.max(g.player.hp, 78);
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  // 确保镜头里有若干敌怪与菱钻经验球
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.pickups.dropXP(g.player.x + Math.cos(a) * 3.8, g.player.z + Math.sin(a) * 3.8, i % 2 === 0 ? 12 : 2);
  }
  g.hud.dirty = true;
  g.hud.update(1 / 60, g);
  g.render();
});
await page.waitForTimeout(80);
await page.screenshot({ path: path.join(shotDir, '01-meadow-combat.png') });

// ---------------- 截图 2: 02-meteor-combat.png ----------------
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._startRun();
  g._inputDir = () => ({ ix: 0.4, iz: -0.2 });
  g.player.wp = { pulse: 5, orbit: 4, nova: 4, bolt: 4, meteor: 5 };
  g.player.passive = { dmg: 2, rate: 1, speed: 1, hp: 0, magnet: 0 };
  g.time = 45;
  g.timeLeft = 255;
  g.level = 12;
  // 刷一批近景敌人方便 5 武器同时命中与陨石锁定
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = 6 + (i % 4) * 1.4;
    const e = g.enemies.spawn(i % 5 === 0 ? 'tank' : 'chaser', g.player.x + Math.cos(a) * r, g.player.z + Math.sin(a) * r, 3.0);
    if (e) e.hp *= 2;
  }
  // 先步进让火海落地，再触发新一轮陨石、新星与链电
  g.weapons.timers.meteor = 0;
  for (let i = 0; i < 45; i++) {
    g.player.hp = g.player.maxHp;
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  g.weapons.timers.meteor = 0;
  g.weapons.timers.nova = 0;
  g.weapons.timers.bolt = 0;
  g.weapons.timers.pulse = 0;
  for (let i = 0; i < 12; i++) {
    g.player.hp = g.player.maxHp;
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  // 在镜头范围内放置宝箱 / 磁铁 / 炸弹 / 红心（距离约 4.6~5.2，位于视野四象限）
  const p = g.player;
  g.pickups.dropChest(p.x - 3.6, p.z - 2.6);
  g.pickups.dropMagnet(p.x + 3.6, p.z - 2.6);
  g.pickups.dropBomb(p.x - 3.6, p.z + 2.8);
  g.pickups.dropHeart(p.x + 3.6, p.z + 2.8);
  g.pickups.update(1 / 60, g.player, g);
  g.hud.dirty = true;
  g.hud.update(1 / 60, g);
  g.render();
});
await page.waitForTimeout(80);
await page.screenshot({ path: path.join(shotDir, '02-meteor-combat.png') });

// ---------------- 截图 3: 03-levelup-icons.png ----------------
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._startRun();
  g.player.wp = { pulse: 8, orbit: 3, nova: 0, bolt: 0, meteor: 2 };
  g.player.passive = { dmg: 1, rate: 0, speed: 0, hp: 0, magnet: 0 };
  g.rerollLeft = 2;
  g.addXp(g.xpNeed + 1);
  // 保证至少含 1 张进化/武器卡 + 1 张被动卡以展示丰富霓虹矢量图标
  for (let k = 0; k < 25; k++) {
    const hasWpOrEvo = g.offers.some((o) => o.kind === 'evo' || o.kind === 'new' || o.kind === 'lv');
    const hasPassive = g.offers.some((o) => o.kind === 'passive');
    const hasEvo = g.offers.some((o) => o.kind === 'evo');
    if (hasWpOrEvo && hasPassive && hasEvo) break;
    g.offers = g._buildOffers();
  }
  g.hud.dirty = true;
  g.hud.update(1 / 60, g);
  g.render();
});
await page.waitForTimeout(80);
await page.screenshot({ path: path.join(shotDir, '03-levelup-icons.png') });

// ---------------- 截图 4: 04-boss-telegraph.png ----------------
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._startRun();
  g._inputDir = () => ({ ix: 0, iz: 0 });
  g.time = 72;
  g.timeLeft = 228;
  g.bossIdx = 1; // 避免 director 在 t>=70 重复刷出第二只 BOSS
  g.nextElite = 999;
  g.nextChest = 999;
  g.nextMagnet = 999;
  g.nextBomb = 999;
  g._applyTheme(1, true);
  g.player.wp = { pulse: 4, orbit: 3, nova: 0, bolt: 2, meteor: 0 };
  // 生成第 2 章 BOSS（三阶段 + 冲撞预警 + 分散开的双层火球弹幕）
  g._spawnBoss({ at: 70, name: '恶魔领主 · 先锋', hpMul: 1.0, size: 2.1, speedRatio: 0.55 });
  const b = g.boss;
  b.x = g.player.x + 2.6;
  b.z = g.player.z - 5.4;
  b.hp = Math.round(b.maxHp * 0.22);
  b.bossPhase = 3;
  b.chargeT = 99;
  b.volleyT = 99;
  b.summonT = 99;
  // 先发射环形+扇形双层火球，并推进 0.48s 让弹幕散开、BOSS 本体清晰可见
  g.hazards.ring(b.x, b.z, 12, 6.4, 12, 0.2);
  g.hazards.fan(b.x, b.z, g.player.x, g.player.z, 5, 0.85, 7.2, 12);
  g.hazards.update(0.48, g.player, null);
  // 再触发三阶段红色冲撞预警通道
  b.chargeAng = Math.atan2(g.player.z - b.z, g.player.x - b.x);
  b.chargeWarn = 0.50;
  b.chargePending = true;
  g.hazards.warnLine(b.x, b.z, b.chargeAng, 16, b.radius * 2.2, 0.65);
  g.hazards.update(0.14, g.player, null);
  // 更新 2 帧使模型矩阵与玩家/武器同步，同时避免冲撞提前结束
  for (let i = 0; i < 2; i++) {
    g.player.hp = Math.max(g.player.hp, 78);
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  g.pickups.dropChest(g.player.x + 22, g.player.z - 10);
  g.hud.dirty = true;
  g.hud.update(1 / 60, g);
  g.render();
});
await page.waitForTimeout(80);
await page.screenshot({ path: path.join(shotDir, '04-boss-telegraph.png') });

// ---------------- 截图 5: 05-abyss-crystals.png ----------------
await page.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  g._startRun();
  g._inputDir = () => ({ ix: 0.3, iz: -0.3 });
  g.time = 150;
  g.timeLeft = 150;
  g.level = 22;
  g._applyTheme(2, true);
  g.player.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8, meteor: 8 };
  g.player.evolved = { pulse: true, orbit: true, nova: true, bolt: true, meteor: true };
  // 确保视野里有数根暗紫荧光水晶柱
  const crystals = g.scenery.props.filter((p) => p.type === 'crystal');
  const spots = [
    [-4.2, -3.8],
    [4.4, -2.5],
    [-3.8, 3.6],
    [4.2, 4.2],
  ];
  for (let i = 0; i < spots.length && i < crystals.length; i++) {
    crystals[i].bx = g.player.x + spots[i][0];
    crystals[i].bz = g.player.z + spots[i][1];
    crystals[i].s = 1.65;
    crystals[i].vis = 1;
  }
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const r = 7 + (i % 4) * 1.3;
    const kind = i % 6 === 0 ? 'shaman' : i % 4 === 0 ? 'brute' : 'chaser';
    const e = g.enemies.spawn(kind, g.player.x + Math.cos(a) * r, g.player.z + Math.sin(a) * r, 4.5);
    if (e) e.hp *= 2.5;
  }
  g.weapons.timers.meteor = 0;
  for (let i = 0; i < 42; i++) {
    g.player.hp = g.player.maxHp;
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  g.weapons.timers.pulse = 0;
  g.weapons.timers.nova = 0;
  g.weapons.timers.bolt = 0;
  for (let i = 0; i < 8; i++) {
    g.player.hp = g.player.maxHp;
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  g.hud.dirty = true;
  g.hud.update(1 / 60, g);
  g.render();
});
await page.waitForTimeout(80);
await page.screenshot({ path: path.join(shotDir, '05-abyss-crystals.png') });
await page.close();

// ================= 2) 桌面横屏页面 (1280x720, DPR 2)：截图 6 =================
const deskPage = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
attachListeners(deskPage, 'desktop');
await deskPage.goto(htmlUrl, { waitUntil: 'load', timeout: 90000 });
await deskPage.waitForTimeout(700);

await deskPage.evaluate(() => {
  const g = globalThis.__NEON_MOW__;
  cancelAnimationFrame(g._raf);
  g._startRun();
  g._inputDir = () => ({ ix: 0.7, iz: -0.25 });
  g.player.wp = { pulse: 6, orbit: 5, nova: 4, bolt: 4, meteor: 3 };
  g.player.passive = { dmg: 2, rate: 2, speed: 1, hp: 1, magnet: 0 };
  g.time = 52;
  g.timeLeft = 248;
  g.level = 14;
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const r = 7 + (i % 5) * 1.6;
    const e = g.enemies.spawn(i % 5 === 0 ? 'tank' : i % 3 === 0 ? 'runner' : 'chaser', g.player.x + Math.cos(a) * r, g.player.z + Math.sin(a) * r, 2.5);
    if (e) e.hp *= 2;
  }
  g.weapons.timers.meteor = 0;
  for (let i = 0; i < 50; i++) {
    g.player.hp = g.player.maxHp;
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  g.weapons.timers.pulse = 0;
  g.weapons.timers.nova = 0;
  g.weapons.timers.bolt = 0;
  for (let i = 0; i < 6; i++) {
    g.player.hp = g.player.maxHp;
    g.update(1 / 60);
    if (g.state === 'levelup' && g.offers.length) g._pickOffer(0);
  }
  g.hud.dirty = true;
  g.hud.update(1 / 60, g);
  g.render();
});
await deskPage.waitForTimeout(80);
await deskPage.screenshot({ path: path.join(shotDir, '06-desktop-hd.png') });
await deskPage.close();

await browser.close();

// 断言 1：无脚本错误
record('无脚本错误', errs.length === 0, errs.length ? errs.slice(0, 5).join(' | ') : 'pageerror=0, console.error=0');

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} PASS`);
if (failed.length > 0) {
  process.exitCode = 1;
}
