// CrazyGames 提交用实机预览视频自动录制脚本
// 输出：
//   web-dist/submission/videos/preview-landscape-1280x720.mp4  (16:9, 1280x720, 16s, 无声 H.264)
//   web-dist/submission/videos/preview-portrait-720x1280.mp4   (9:16, 720x1280, 16s, 无声 H.264)
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlUrl = 'file://' + encodeURI(path.join(root, 'web-dist/crazygames/index.html'));
const outDir = path.join(root, 'web-dist/submission/videos');
const ffmpegBin = process.env.FFMPEG_BIN || (fs.existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg');
const ffprobeBin = process.env.FFPROBE_BIN || (fs.existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe');

fs.mkdirSync(outDir, { recursive: true });

const FPS = 30;
const TOTAL_FRAMES = 480; // 16.0s @ 30fps
const DT = 1 / FPS;

const JOBS = [
  {
    name: 'landscape',
    width: 1280,
    height: 720,
    hasTouch: false,
    tmpDir: '/tmp/nm-vid-landscape',
    outFile: path.join(outDir, 'preview-landscape-1280x720.mp4'),
  },
  {
    name: 'portrait',
    width: 720,
    height: 1280,
    hasTouch: true,
    tmpDir: '/tmp/nm-vid-portrait',
    outFile: path.join(outDir, 'preview-portrait-720x1280.mp4'),
  },
];

const onlyArg = process.argv[2];
const ACTIVE_JOBS = onlyArg ? JOBS.filter((j) => j.name === onlyArg) : JOBS;
if (!ACTIVE_JOBS.length) {
  console.error(`Unknown job "${onlyArg}". Expected: landscape | portrait`);
  process.exit(1);
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

const errs = [];

for (const job of ACTIVE_JOBS) {
  console.log(`\n=== Recording ${job.name} (${job.width}x${job.height}) ===`);
  fs.rmSync(job.tmpDir, { recursive: true, force: true });
  fs.mkdirSync(job.tmpDir, { recursive: true });

  const page = await browser.newPage({
    viewport: { width: job.width, height: job.height },
    deviceScaleFactor: 1,
    hasTouch: job.hasTouch,
  });

  page.on('pageerror', (e) => {
    const msg = `[${job.name}] PAGEERR: ${e.stack || e.message}`;
    console.error(msg);
    errs.push(msg);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const msg = `[${job.name}] CONSOLE: ${m.text()}`;
      console.error(msg);
      errs.push(msg);
    }
  });

  // 离线/沙箱下拦截外部 CrazyGames SDK 脚本，防止阻塞或报错
  await page.route('https://sdk.crazygames.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );

  // 注入平台标记与 CJK 文本监控
  await page.addInitScript(() => {
    window.__WEB_PLATFORM__ = 'crazygames';
    const re = /[\u3400-\u9fff\uff00-\uffef]/;
    window.__CJK__ = [];
    const wrap = (proto, name) => {
      const orig = proto[name];
      proto[name] = function (text, ...rest) {
        const s = String(text);
        if (re.test(s) && window.__CJK__.length < 30 && !window.__CJK__.includes(s)) {
          window.__CJK__.push(s);
        }
        return orig.call(this, text, ...rest);
      };
    };
    wrap(CanvasRenderingContext2D.prototype, 'fillText');
    wrap(CanvasRenderingContext2D.prototype, 'strokeText');
  });

  await page.goto(htmlUrl, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!globalThis.__NEON_MOW__, { timeout: 30000 });
  await page.waitForTimeout(400);

  // 初始化录制导演脚本
  await page.evaluate(({ isTouch, width, height }) => {
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);

    // 录制期间禁用升级弹窗和死亡，保持纯正高能战斗画面
    g._openLevelUp = () => { g.pendingCards = 0; };
    g._die = () => {};

    // 智能走位方向 + 竖屏虚拟摇杆同步
    let moveAng = 0.25;
    let dashDirOverride = null;

    g._inputDir = () => {
      if (dashDirOverride) return dashDirOverride;
      let rx = 0, rz = 0;
      for (const e of g.enemies.list) {
        if (!e.alive) continue;
        const dx = g.player.x - e.x;
        const dz = g.player.z - e.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 25) {
          const d = Math.sqrt(d2) + 0.05;
          const w = (e.cfg.isBoss ? 3.5 : 1.0) / (d * d);
          rx += (dx / d) * w;
          rz += (dz / d) * w;
        }
      }
      moveAng += 0.022;
      rx += Math.cos(moveAng) * 0.65;
      rz += Math.sin(moveAng) * 0.65;
      if (g.boss && g.boss.alive) {
        const dxB = g.boss.x - g.player.x;
        const maxDx = isTouch ? 1.5 : 3.8;
        if (Math.abs(dxB) > maxDx) rx += Math.sign(dxB) * 1.1;
        const dzB = (g.boss.z + 4.8) - g.player.z;
        if (Math.abs(dzB) > 2.4) rz += Math.sign(dzB) * 0.85;
      }
      const n = Math.hypot(rx, rz) || 1;
      const ix = rx / n;
      const iz = rz / n;
      if (isTouch) {
        g.joy.visible = true;
        g.joy.active = true;
        g.joy.bx = Math.round(width * 0.22);
        g.joy.by = Math.round(height * 0.82);
        g.joy.px = g.joy.bx + ix * 52;
        g.joy.py = g.joy.by + iz * 52;
      }
      return { ix, iz };
    };

    const spawnRingWave = (kinds, count, rMin, rMax, hpScale) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const r = rMin + Math.random() * (rMax - rMin);
        const kind = kinds[i % kinds.length];
        const e = g.enemies.spawn(
          kind,
          g.player.x + Math.cos(a) * r,
          g.player.z + Math.sin(a) * r,
          hpScale
        );
        if (e && kind === 'tank') e.hp *= 1.4;
      }
    };

    const ensureHorde = (minNear, kinds, rMin, rMax, hpScale) => {
      let near = 0;
      for (const e of g.enemies.list) {
        if (!e.alive) continue;
        const dx = e.x - g.player.x;
        const dz = e.z - g.player.z;
        if (dx * dx + dz * dz < 18 * 18) near++;
      }
      if (near < minNear) {
        spawnRingWave(kinds, minNear - near + 6, rMin, rMax, hpScale);
      }
    };

    const setupSeg1 = () => {
      g._startRun();
      g.movedOnce = true;
      g.hud.toasts.length = 0;
      g.time = 46;
      g.timeLeft = 254;
      g.level = 13;
      g.stats.kills = 640;
      g.stats.combo = 48;
      g.stats.maxCombo = 128;
      g.stats.comboTime = 0.75;
      g.nextElite = 999;
      g.nextChest = 999;
      g.nextMagnet = 999;
      g.nextBomb = 999;
      g.bossIdx = 1;
      g.player.wp = { pulse: 5, orbit: 4, nova: 4, bolt: 4, meteor: 4 };
      g.player.passive = { dmg: 2, rate: 2, speed: 1, hp: 1, magnet: 1 };
      g.player.hp = g.player.maxHp;

      spawnRingWave(['chaser', 'chaser', 'runner', 'tank'], 44, 6.5, 13.5, 2.2);
      g.weapons.timers.meteor = 0;
      g.weapons.timers.nova = 0;
      g.weapons.timers.bolt = 0;

      // 预热 32 帧，使陨石火海、环绕刃、弹幕和经验宝石已经在画面中铺开
      for (let i = 0; i < 32; i++) {
        g.player.hp = g.player.maxHp;
        g.update(1 / 30);
      }
      g.hud.toasts.length = 0;
      g.hud.toast('第一章 · 翠原', 1.45);
      g.hud.dirty = true;
      g.hud.update(1 / 30, g);
      g.render();
    };

    const setupSeg2 = () => {
      g.enemies.clear();
      g.hazards.reset();
      g.pickups.reset();
      g.weapons.reset();
      g.fx.clear();
      g.hud.toasts.length = 0;

      g.time = 74;
      g.timeLeft = 226;
      g.level = 17;
      g.bossIdx = 1;
      g.frenzy = 0;
      g.nextElite = 999;
      g.nextChest = 999;
      g.nextMagnet = 999;
      g.nextBomb = 999;
      g._applyTheme(1, true);

      g.player.wp = { pulse: 6, orbit: 5, nova: 5, bolt: 5, meteor: 4 };
      g.player.evolved = { pulse: false, orbit: false, nova: false, bolt: false, meteor: false };
      g.player.passive = { dmg: 3, rate: 2, speed: 2, hp: 2, magnet: 1 };
      g.player.hp = g.player.maxHp;
      g.player.dashCd = 0;

      g._spawnBoss({ at: 70, name: '恶魔领主 · 先锋', hpMul: 1.0, size: 2.1, speedRatio: 0.55 });
      const b = g.boss;
      if (b) {
        b.x = g.player.x + (isTouch ? -0.9 : -2.4);
        b.z = g.player.z - 5.2;
        b.chargeT = 99;
        b.volleyT = 99;
        b.summonT = 99;
      }

      spawnRingWave(['chaser', 'runner', 'tank', 'brute'], 26, 6.0, 12.0, 2.6);
      g.pickups.dropChest(g.player.x + 4.4, g.player.z + 2.2);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.pickups.dropXP(g.player.x + Math.cos(a) * 3.8, g.player.z + Math.sin(a) * 3.8, 12);
      }

      g.hud.toasts.length = 0;
      g.hud.toast('第二章 · 石廊', 1.3);
      g.hud.dirty = true;
    };

    const setupSeg3 = () => {
      g.enemies.clear();
      g.hazards.reset();
      g.pickups.reset();
      g.weapons.reset();
      g.fx.clear();
      g.hud.toasts.length = 0;

      g.time = 152;
      g.timeLeft = 148;
      g.level = 25;
      g.bossIdx = 2;
      g.boss = null;
      g.frenzy = 7.0;
      g.nextElite = 999;
      g.nextChest = 999;
      g.nextMagnet = 999;
      g.nextBomb = 999;
      g._applyTheme(2, true);

      g.player.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8, meteor: 8 };
      g.player.evolved = { pulse: true, orbit: true, nova: true, bolt: true, meteor: true };
      g.player.passive = { dmg: 4, rate: 4, speed: 3, hp: 3, magnet: 2 };
      g.player.hp = g.player.maxHp;
      g.player.dashCd = 0;

      // 在周围摆几根发光深渊紫水晶
      const crystals = g.scenery.props.filter((p) => p.type === 'crystal');
      const spots = [[-4.8, -4.2], [5.0, -3.4], [-4.5, 4.0], [4.8, 4.6], [0.5, -6.5]];
      for (let i = 0; i < spots.length && i < crystals.length; i++) {
        crystals[i].bx = g.player.x + spots[i][0];
        crystals[i].bz = g.player.z + spots[i][1];
        crystals[i].s = 1.65;
        crystals[i].vis = 1;
      }

      spawnRingWave(['chaser', 'runner', 'tank', 'brute', 'shaman'], 68, 5.5, 13.5, 3.2);
      g.weapons.timers.meteor = 0;
      g.weapons.timers.nova = 0;
      g.weapons.timers.bolt = 0;
      g.weapons.timers.pulse = 0;

      // 预热 12 帧让末日流星、超新星、雷暴、星环锯同时爆发
      for (let i = 0; i < 12; i++) {
        g.player.hp = g.player.maxHp;
        g.update(1 / 30);
      }
      g.hud.toasts.length = 0;
      g.hud.toast('第三章 · 深渊', 1.35);
      g.hud.dirty = true;
    };

    window.__REC__ = {
      stepFrame(f) {
        if (f === 0) setupSeg1();
        if (f === 180) setupSeg2();
        if (f === 330) setupSeg3();

        // 段内编排事件
        if (f < 180) {
          ensureHorde(38, ['chaser', 'chaser', 'runner', 'tank'], 7.0, 14.0, 2.2);
          if (f === 52 || f === 148) {
            g.player.dashCd = 0;
            g._doDash();
          }
          if (f === 96) {
            g.weapons.timers.meteor = 0;
          }
        } else if (f < 330) {
          ensureHorde(22, ['chaser', 'runner', 'tank', 'brute'], 6.5, 12.5, 2.5);
          const b = g.boss;
          if (b && b.alive) {
            // 保护 BOSS 血量直到 310 帧再爆杀收尾
            if (f < 214) {
              b.hp = Math.max(b.hp, Math.round(b.maxHp * 0.72));
            } else if (f === 214) {
              b.hp = Math.round(b.maxHp * 0.54);
              b.volleyT = 0.01;
            } else if (f < 258) {
              b.hp = Math.max(b.hp, Math.round(b.maxHp * 0.38));
            } else if (f === 258) {
              b.hp = Math.round(b.maxHp * 0.25);
              b.chargeT = 0.01;
            } else if (f < 308) {
              b.hp = Math.max(b.hp, Math.round(b.maxHp * 0.14));
            } else if (f === 308) {
              g.enemies.damage(b, b.hp + 50, b.x, b.z);
            }
            // 在 BOSS 发出红色冲撞预警后约 0.45s 闪避冲刺
            if (f === 273) {
              const perpAng = (b.chargeAng || 0) + Math.PI / 2;
              dashDirOverride = { ix: Math.cos(perpAng), iz: Math.sin(perpAng) };
              g.player.dashCd = 0;
              g._doDash();
              dashDirOverride = null;
            }
          }
        } else {
          ensureHorde(58, ['chaser', 'runner', 'tank', 'brute', 'shaman'], 6.0, 13.8, 2.8);
          if (f === 388) {
            g.player.dashCd = 0;
            g._doDash();
          }
          if (f === 418) {
            g.stats.combo = 299;
          }
          if (f === 436) {
            g.onPickupMagnet();
          }
          if (f === 448) {
            g.weapons.timers.meteor = 0;
          }
        }

        g.player.hp = Math.max(g.player.hp, g.player.maxHp * 0.86);
        g.stats.comboTime = Math.max(g.stats.comboTime, 0.55);
        g.update(1 / 30);
        g.hud.dirty = true;
        g.hud.update(1 / 30, g);
        g.render();
      },
    };
  }, { isTouch: job.hasTouch, width: job.width, height: job.height });

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    await page.evaluate((idx) => window.__REC__.stepFrame(idx), f);
    const framePath = path.join(job.tmpDir, `frame_${String(f).padStart(4, '0')}.jpg`);
    await page.screenshot({ path: framePath, type: 'jpeg', quality: 92 });
    if ((f + 1) % 120 === 0) {
      console.log(`  captured ${f + 1}/${TOTAL_FRAMES} frames`);
    }
  }

  const cjkList = await page.evaluate(() => window.__CJK__);
  if (cjkList.length > 0) {
    errs.push(`[${job.name}] CJK detected in canvas text: ${JSON.stringify(cjkList)}`);
  }

  await page.close();

  console.log(`  encoding ${job.outFile} ...`);
  execFileSync(ffmpegBin, [
    '-y',
    '-framerate', String(FPS),
    '-i', path.join(job.tmpDir, 'frame_%04d.jpg'),
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-crf', '19',
    '-movflags', '+faststart',
    '-an',
    job.outFile,
  ], { stdio: 'inherit' });

  // 验证视频元数据
  const probe = execFileSync(ffprobeBin, [
    '-v', 'error',
    '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration,size',
    '-of', 'json',
    job.outFile,
  ], { encoding: 'utf8' });
  console.log(`  ffprobe (${job.name}):\n${probe}`);

  // 清理临时帧目录
  fs.rmSync(job.tmpDir, { recursive: true, force: true });
}

await browser.close();

if (errs.length > 0) {
  console.error('ERRORS:', errs);
  process.exitCode = 1;
} else {
  console.log('\nALL RECORDINGS COMPLETED WITH ZERO ERRORS & ZERO CJK.');
}
