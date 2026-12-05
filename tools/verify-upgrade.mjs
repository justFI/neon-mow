import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const mainUrl = 'file://' + encodeURI(path.join(root, '霓虹割草_可玩版.html'));
const cgUrl = 'file://' + encodeURI(path.join(root, 'web-dist/crazygames/index.html'));

function findChrome() {
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome binary not found');
}

async function launchChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-mow-cdp-'));
  const bin = findChrome();
  const proc = spawn(bin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let logs = '';
    const timer = setTimeout(() => reject(new Error('Chrome DevTools timeout: ' + logs)), 15000);
    const onData = (chunk) => {
      const s = chunk.toString('utf8');
      logs += s;
      const m = logs.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    proc.stderr.on('data', onData);
    proc.stdout.on('data', onData);
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}): ${logs}`));
    });
  });

  const cleanup = () => {
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  };
  return { wsUrl, cleanup };
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        const list = this.listeners.get(msg.method);
        if (list) for (const fn of list) fn(msg.params, msg.sessionId);
      }
    });
  }
  async open() {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${name}]${detail ? ' - ' + detail : ''}`);
}

const { wsUrl, cleanup } = await launchChrome();
const cdp = new CDPClient(wsUrl);

try {
  await cdp.open();
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params = {}) => cdp.send(method, params, sessionId);

  const pageErrors = [];
  const consoleErrors = [];
  cdp.on('Runtime.exceptionThrown', (params, sid) => {
    if (sid !== sessionId) return;
    const d = params.exceptionDetails;
    const msg = d.exception ? (d.exception.description || d.exception.value) : d.text;
    pageErrors.push(String(msg));
  });
  cdp.on('Runtime.consoleAPICalled', (params, sid) => {
    if (sid !== sessionId || params.type !== 'error') return;
    const text = (params.args || []).map((a) => a.value || a.description || '').join(' ');
    if (text.includes('crazygames-sdk-v3.js') || text.includes('poki-sdk.js')) return;
    consoleErrors.push(text);
  });

  await call('Page.enable');
  await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });

  const evalJs = async (expression) => {
    const res = await call('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  };

  const navigateAndWait = async (url) => {
    await call('Page.navigate', { url });
    for (let i = 0; i < 60; i++) {
      const ready = await evalJs('return !!globalThis.__NEON_MOW__;');
      if (ready) return;
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('Timed out waiting for __NEON_MOW__ on ' + url);
  };

  // ---------------- Test 1: Boot + Ready Hitboxes across 3 viewports ----------------
  await navigateAndWait(mainUrl);
  const readyLayout = await evalJs(`
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    return {
      ok: !!g.renderer && !!g.scene && !!g.hud && !!g.player,
      ctxLost: !!g._ctxLost,
      wpKeys: Object.keys(g.player.wp),
    };
  `);
  record('WebGL boot & 6 weapons initialized', readyLayout.ok && !readyLayout.ctxLost && readyLayout.wpKeys.includes('gaze'), JSON.stringify(readyLayout));

  const viewports = [
    { w: 390, h: 844, mobile: true },
    { w: 1280, h: 720, mobile: false },
    { w: 320, h: 568, mobile: true },
  ];
  const layoutIssues = [];
  for (const vp of viewports) {
    await call('Emulation.setDeviceMetricsOverride', {
      width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.mobile,
    });
    const check = await evalJs(`
      const g = globalThis.__NEON_MOW__;
      g.onResize();
      g.state = 'ready';
      g.best = { time: 185, kills: 1234, byDiff: {}, bossRush: {} };
      const d = g.meta.ensureDaily();
      if (d.tasks[0]) { d.tasks[0].prog = d.tasks[0].goal; d.tasks[0].done = true; d.tasks[0].claimed = false; }
      g.hud.paint(g);
      g.render();
      const LW = g.hud.LW, LH = g.hud.LH;
      const taps = g.hud.taps.slice();
      const ids = taps.map(t => t.id);
      const req = ['start', 'shop', 'start_bossrush', 'diff_normal', 'diff_hard', 'diff_nightmare'];
      const missing = req.filter(k => !ids.includes(k));
      const oob = [];
      for (const tp of taps) {
        if (tp.w <= 0 || tp.h <= 0 || tp.x < -0.5 || tp.y < -0.5 || tp.x + tp.w > LW + 0.5 || tp.y + tp.h > LH + 0.5) {
          oob.push({ id: tp.id, tp, LW, LH });
        }
      }
      const overlaps = [];
      for (let i = 0; i < taps.length; i++) {
        for (let j = i + 1; j < taps.length; j++) {
          const a = taps[i], b = taps[j];
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (ox > 0.5 && oy > 0.5) overlaps.push([a.id, b.id, ox, oy]);
        }
      }
      return { missing, oob, overlaps, count: taps.length };
    `);
    if (check.missing.length || check.oob.length || check.overlaps.length) {
      layoutIssues.push({ vp, ...check });
    }
  }
  record('Ready HUD layout & zero hitbox overlap (390x844, 1280x720, 320x568)', layoutIssues.length === 0, JSON.stringify(layoutIssues));

  // Restore desktop viewport for simulation checks
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  });

  // ---------------- Test 2: Multi-charge Dash & Perfect Dash ----------------
  const dashRes = await evalJs(`
    const g = globalThis.__NEON_MOW__;
    g.onResize();
    const step = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { g.update(dt); g.hud.update(dt, g); } };
    g.setDifficulty('normal');
    g._startRun(false, { mode: 'standard' });
    const p = g.player;
    const initCharges = p.dashCharges;
    const initMax = p.dashMaxCharges;
    g._doDash();
    const afterOne = p.dashCharges;
    step(15, 1 / 60); // let dashDuration (0.22s) expire
    g._doDash();
    const afterTwo = p.dashCharges;
    step(180, 1 / 60); // 3.0s > DASH.cd(2.8s)
    const afterRegen = p.dashCharges;

    // Max Swift Boots -> +1 charge (cap 3)
    while (p.passive.speed < 5) p.applyPassive('speed');
    const maxedCap = p.dashMaxCharges;
    p.addMaxDashCharge();
    const cappedAt3 = p.dashMaxCharges;

    // Perfect Dash grazing chaser
    p.dashCharges = 2; p.dashRegen = 0; p.dashT = 0; p.invuln = 0; p.hp = p.maxHp;
    g.enemies.clear();
    const e = g.enemies.spawn('chaser', p.x + 8.5, p.z, 1);
    e.x = p.x + 0.3; e.z = p.z;
    g._doDash();
    step(2, 1 / 60);
    const perfectUsed = p.dashPerfectUsed;
    const hpSafe = p.hp === p.maxHp;
    const refunded = p.dashRegen > 0 || p.dashCharges === 2;
    const counterBullets = g.weapons.bullets.filter(b => b.active).length;

    return { initCharges, initMax, afterOne, afterTwo, afterRegen, maxedCap, cappedAt3, perfectUsed, hpSafe, refunded, counterBullets };
  `);
  record(
    'Multi-charge Dash + Swift Boots cap + Perfect Dash counter',
    dashRes.initCharges === 2 && dashRes.initMax === 2 && dashRes.afterOne === 1 && dashRes.afterTwo === 0 &&
    dashRes.afterRegen >= 1 && dashRes.maxedCap === 3 && dashRes.cappedAt3 === 3 &&
    dashRes.perfectUsed && dashRes.hpSafe && dashRes.refunded && dashRes.counterBullets >= 6,
    JSON.stringify(dashRes)
  );

  // ---------------- Test 3: All 6 Weapons Lv8 + Evolved Spectacles + Void Gaze ----------------
  const wpRes = await evalJs(`
    const g = globalThis.__NEON_MOW__;
    const step = (n, dt = 1 / 60, autoPick = false) => {
      for (let i = 0; i < n; i++) {
        if (autoPick && g.state === 'levelup') g._pickOffer(0);
        g.update(dt);
        g.hud.update(dt, g);
      }
    };
    g._startRun(false, { mode: 'standard' });
    const p = g.player;
    p.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8, meteor: 8, gaze: 8 };
    p.evolved = { pulse: true, orbit: true, nova: true, bolt: true, meteor: true, gaze: true };
    p.invuln = 20;
    g.enemies.clear();
    const spawned = [];
    for (let i = 0; i < 8; i++) {
      const e = g.enemies.spawn('tank', p.x + 9, p.z + i * 0.5, 500);
      if (e) { e.x = p.x + 2.5 + (i % 3) * 0.8; e.z = p.z + (Math.floor(i / 3) - 1) * 0.8; spawned.push(e); }
    }
    const mb = g.enemies.spawn('boss', p.x + 8.5, p.z, 200, 1.8);
    if (mb) { mb.x = p.x + 3.0; mb.z = p.z; spawned.push(mb); }
    let sawGaze = false;
    let sawVuln = false;
    let sawScorch = false;
    let sawConstellation = false;
    let sawShrineSlash = false;
    for (let f = 0; f < 380; f++) {
      if (mb && mb.alive && g.weapons.shrineT <= 0.25) {
        mb.x = p.x + 2.5;
        mb.z = p.z;
      }
      step(1, 1 / 60, true);
      if (g.weapons.gazeZones.some(z => z.active)) sawGaze = true;
      if (spawned.some(e => e.alive && e.vulnT > 0 && e.vulnMul >= 1.3)) sawVuln = true;
      if (g.fx.scorches.pool.some(s => s.mesh.visible)) sawScorch = true;
      if (g.weapons.constellationRings.some(s => s.mesh.visible)) sawConstellation = true;
      if (g.fx.slashes.pool.some(s => s.mesh.visible)) sawShrineSlash = true;
    }
    const boltCycles = g.weapons.boltCycle;
    return { sawGaze, sawVuln, sawScorch, sawConstellation, sawShrineSlash, boltCycles };
  `);
  record(
    '6 Weapons Lv8 + Evolutions (Constellation, Bolt Sky, Shrine, Gaze, Scorches)',
    wpRes.sawGaze && wpRes.sawVuln && wpRes.sawScorch && wpRes.sawConstellation && wpRes.sawShrineSlash && wpRes.boltCycles >= 3,
    JSON.stringify(wpRes)
  );

  // ---------------- Test 4: 4 Boss Archetypes, Solar Core Parry, Black Hole, Pitch Lock ----------------
  const bossRes = await evalJs(`
    const g = globalThis.__NEON_MOW__;
    const step = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { g.update(dt); g.hud.update(dt, g); } };
    const wantTilt = -Math.atan2(22, 12.5);
    const getPitch = () => {
      g.camera.updateMatrixWorld();
      const e = g.camera.matrixWorld.elements;
      // Forward vector in world space is -Z axis = (-e[8], -e[9], -e[10])
      const fy = -e[9], fz = -e[10];
      return Math.atan2(fy, -fz);
    };

    g._startRun(false, { mode: 'standard' });
    g.player.wp = { pulse: 1, orbit: 0, nova: 0, bolt: 0, meteor: 0, gaze: 0 };
    g.player.invuln = 60;
    const basePitchErr = Math.abs(getPitch() - wantTilt);

    // 1) vanguard -> shockwave (step past _spawnBoss hitstop 0.12s + shockT 0.05s)
    g.enemies.clear(); g.hazards.reset();
    g._spawnBoss({ name: '恶魔领主 · 先锋', hpMul: 1, size: 2.1, speedRatio: 0.55, archetype: 'vanguard', auraColor: 0xff6a3d });
    g.boss.shockT = 0.05;
    step(25, 1 / 60);
    const hasShock = g.hazards.shockwaves.some(w => w.active);

    // 2) fury -> fissureLine
    g.enemies.clear(); g.hazards.reset();
    g._spawnBoss({ name: '恶魔领主 · 狂怒', hpMul: 1.8, size: 2.4, speedRatio: 0.58, archetype: 'fury', auraColor: 0xffb830 });
    g.boss.fissureT = 0.05;
    step(25, 1 / 60);
    const hasFissure = g.hazards.fissures.some(f => f.active);

    // 3) abyss -> black hole + env dim + camera lift + pitch lock
    g.enemies.clear(); g.hazards.reset();
    g._spawnBoss({ name: '恶魔领主 · 深渊', hpMul: 3.0, size: 2.7, speedRatio: 0.60, archetype: 'abyss', auraColor: 0xc860ff });
    g.boss.hp = g.boss.maxHp * 0.20;
    step(25, 1 / 60);
    const hasBH = g.hazards.hasActiveBlackHole();
    const camLiftDuringBH = g._camCurLift;
    const pitchErrBH = Math.abs(getPitch() - wantTilt);
    const groundDimmed = g.groundMat.color.r < g._groundBaseColor.r * 0.92;

    // 4) finale -> Solar Core Dash Parry -> boss hit -> stun + vuln + superCrit
    g.enemies.clear(); g.hazards.reset();
    g._spawnBoss({ name: '恶魔领主 · 终焉', hpMul: 4.6, size: 3.0, speedRatio: 0.62, archetype: 'finale', auraColor: 0xff2d7a });
    const b = g.boss;
    b.hp = b.maxHp * 0.55;
    b.stun = 0;
    b.coreT = 0.02;
    step(25, 1 / 60);
    const cores = g.hazards.getActiveCores();
    const spawnedCore = cores.length > 0;
    let parryReturning = false;
    let stunned = false, vulnApplied = false, superCritFlag = false;
    if (spawnedCore) {
      const c = cores[0];
      const p = g.player;
      p.dashCharges = 2; p.dashT = 0; p.x = c.x - 0.5; p.z = c.z;
      g._doDash();
      step(3, 1 / 60);
      parryReturning = c.state === 'returning';
      for (let i = 0; i < 60; i++) {
        step(1, 1 / 60);
        if (b.stun > 0 && b.vulnT > 0) {
          stunned = b.stun > 0;
          vulnApplied = b.vulnT > 0 && b.vulnMul >= 1.5;
          superCritFlag = !!b._lastSuper;
          break;
        }
      }
    }

    return {
      basePitchErr, hasShock, hasFissure, hasBH, camLiftDuringBH, pitchErrBH, groundDimmed,
      spawnedCore, parryReturning, stunned, vulnApplied, superCritFlag,
    };
  `);
  record(
    'Boss Archetypes, Solar Core Parry, Black Hole, Env Dim & Pitch-Locked Camera',
    bossRes.basePitchErr < 0.002 && bossRes.pitchErrBH < 0.002 &&
    bossRes.hasShock && bossRes.hasFissure && bossRes.hasBH &&
    bossRes.camLiftDuringBH > 1.0 && bossRes.groundDimmed &&
    bossRes.spawnedCore && bossRes.parryReturning &&
    bossRes.stunned && bossRes.vulnApplied && bossRes.superCritFlag,
    JSON.stringify(bossRes)
  );

  // ---------------- Test 5: Destructible Scenery + Pause Modal & Settings ----------------
  const scnPauseRes = await evalJs(`
    const g = globalThis.__NEON_MOW__;
    g._startRun(false, { mode: 'standard' });
    g.scenery.update(0.1, g.player);
    const prop = g.scenery.props.find(pr => pr.type === 'bush' && pr.vis > 0.5);
    prop.bx = g.player.x + 1.0; prop.bz = g.player.z + 1.0; prop.vis = 1; prop.broken = false;
    const hit = g.scenery.damageArea(g.player.x + 1.0, g.player.z + 1.0, 2.5, g.fx, g.pickups, g.player, g.audio);
    const afterBreak = { broken: prop.broken, vis: prop.vis };
    g.player.x += 120;
    g.scenery.update(0.1, g.player);
    const afterWrapBroken = prop.broken;

    // Pause settings
    g.togglePause();
    const pausedState = g.state;
    g.hud.paint(g);
    g.render();
    const tapsLand = g.hud.taps.slice();
    const checkTaps = (taps, LW, LH) => {
      const ids = taps.map(t => t.id);
      const miss = ['opt_shake', 'opt_flash', 'mute', 'resume', 'restart', 'menu'].filter(k => !ids.includes(k));
      const ov = [];
      const oob = taps.filter(tp => tp.x < -0.5 || tp.y < -0.5 || tp.x + tp.w > LW + 0.5 || tp.y + tp.h > LH + 0.5);
      for (let i = 0; i < taps.length; i++) {
        for (let j = i + 1; j < taps.length; j++) {
          const a = taps[i], b = taps[j];
          if (Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) + 0.5 && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y) + 0.5) ov.push([a.id, b.id]);
        }
      }
      return { miss, oob: oob.length, ov };
    };
    const landCheck = checkTaps(tapsLand, g.hud.LW, g.hud.LH);

    // Cycle shake to 0 and verify suppression
    let safety = 0;
    while (g.settings.shake !== 0 && safety++ < 5) g.cycleShake();
    g.fx.shake = 0;
    g.fx.addShake(1.0);
    const shakeWhenZero = g.fx.shake;
    while (g.settings.shake !== 1 && safety++ < 10) g.cycleShake();

    const flashBefore = g.settings.reduceFlash;
    g.toggleReduceFlash();
    const flashAfter = g.settings.reduceFlash;
    g.toggleReduceFlash();

    g.togglePause();
    const resumedState = g.state;
    return { hit, afterBreak, afterWrapBroken, pausedState, landCheck, shakeWhenZero, flashToggled: flashBefore !== flashAfter, resumedState };
  `);
  record(
    'Destructible Scenery + Pause Settings Modal',
    scnPauseRes.hit && scnPauseRes.afterBreak.broken && scnPauseRes.afterBreak.vis === 0 &&
    !scnPauseRes.afterWrapBroken && scnPauseRes.pausedState === 'paused' &&
    scnPauseRes.landCheck.miss.length === 0 && scnPauseRes.landCheck.oob === 0 &&
    scnPauseRes.landCheck.ov.length === 0 && scnPauseRes.shakeWhenZero === 0 &&
    scnPauseRes.flashToggled && scnPauseRes.resumedState === 'playing',
    JSON.stringify(scnPauseRes)
  );

  // ---------------- Test 6: Hard Difficulty + 4-Boss Sequential Boss Rush Clear ----------------
  const rushRes = await evalJs(`
    const g = globalThis.__NEON_MOW__;
    const step = (n, dt = 1 / 60) => {
      for (let i = 0; i < n; i++) {
        if (g.state === 'levelup') g._pickOffer(0);
        g.update(dt);
        g.hud.update(dt, g);
      }
    };
    g.best = { time: 0, kills: 0, byDiff: {}, bossRush: {} };
    g.setDifficulty('hard');
    g._startRun(false, { mode: 'bossrush' });
    const startCheck = {
      mode: g.mode,
      lv: g.level,
      gazeLv: g.player.wp.gaze,
      b1Arch: g.boss && g.boss.archetype,
      b1Hp: g.boss && g.boss.maxHp,
    };

    for (let k = 0; k < 4; k++) {
      for (let w = 0; w < 260 && (!g.boss || !g.boss.alive); w++) {
        step(1, 1 / 60);
      }
      if (!g.boss) throw new Error('Missing boss #' + (k + 1) + ' state=' + g.state);
      g.enemies.damage(g.boss, g.boss.maxHp * 2, g.boss.x, g.boss.z);
      if (g.state === 'levelup') g._pickOffer(0);
    }

    // Verify win & result screen layout on landscape + portrait
    g.hud.paint(g);
    g.render();
    const rTaps = g.hud.taps.slice();
    const rOob = rTaps.filter(tp => tp.x < -0.5 || tp.y < -0.5 || tp.x + tp.w > g.hud.LW + 0.5 || tp.y + tp.h > g.hud.LH + 0.5);
    const rOv = [];
    for (let i = 0; i < rTaps.length; i++) {
      for (let j = i + 1; j < rTaps.length; j++) {
        const a = rTaps[i], b = rTaps[j];
        if (Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) + 0.5 && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y) + 0.5) rOv.push([a.id, b.id]);
      }
    }

    const resIds = rTaps.filter(tp => !['pause', 'mute', 'dash'].includes(tp.id)).map(tp => tp.id);
    const hasDupIds = resIds.length !== new Set(resIds).size;

    return {
      startCheck,
      state: g.state,
      runBosses: g.runBosses,
      mul: g.runAward && g.runAward.parts && g.runAward.parts.mul,
      bestRushHard: g.best && g.best.bossRush && g.best.bossRush.hard,
      newRecord: g.newRecord,
      resultIds: resIds,
      hasDupIds,
      rOob: rOob.length,
      rOv,
    };
  `);
  record(
    'Hard Difficulty Scaling & 4-Boss Rush Clear',
    rushRes.startCheck.mode === 'bossrush' && rushRes.startCheck.lv === 16 &&
    rushRes.startCheck.gazeLv === 4 && rushRes.startCheck.b1Arch === 'vanguard' &&
    rushRes.startCheck.b1Hp >= 15000 &&
    rushRes.state === 'win' && rushRes.runBosses === 4 && rushRes.mul === 1.4 &&
    rushRes.bestRushHard > 0 && rushRes.newRecord && !rushRes.hasDupIds &&
    rushRes.rOob === 0 && rushRes.rOv.length === 0 &&
    rushRes.resultIds.includes('start_standard') && rushRes.resultIds.includes('diff_cycle'),
    JSON.stringify(rushRes)
  );

  // Check Pause & Result layouts at portrait 390x844 and 320x568
  const portModalIssues = [];
  for (const vp of [{ w: 390, h: 844 }, { w: 320, h: 568 }]) {
    await call('Emulation.setDeviceMetricsOverride', {
      width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: true,
    });
    const pm = await evalJs(`
      const g = globalThis.__NEON_MOW__;
      g.onResize();
      const chk = () => {
        g.hud.paint(g);
        const taps = g.hud.taps.slice();
        const oob = taps.filter(tp => tp.x < -0.5 || tp.y < -0.5 || tp.x + tp.w > g.hud.LW + 0.5 || tp.y + tp.h > g.hud.LH + 0.5).length;
        const ov = [];
        for (let i = 0; i < taps.length; i++) {
          for (let j = i + 1; j < taps.length; j++) {
            const a = taps[i], b = taps[j];
            if (Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) + 0.5 && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y) + 0.5) ov.push([a.id, b.id]);
          }
        }
        return { oob, ov };
      };
      g.state = 'win';
      const resWin = chk();
      g.state = 'paused';
      const resPaused = chk();
      return { resWin, resPaused };
    `);
    if (pm.resWin.oob || pm.resWin.ov.length || pm.resPaused.oob || pm.resPaused.ov.length) {
      portModalIssues.push({ vp, ...pm });
    }
  }
  record(
    'Portrait Result & Pause Modal Zero Overlap (390x844, 320x568)',
    portModalIssues.length === 0,
    JSON.stringify(portModalIssues)
  );

  // ---------------- Test 7: CrazyGames EN Zero CJK Leakage (Portrait & Landscape) ----------------
  await call('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: true,
  });
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      (() => {
        const re = /[\\u3400-\\u9fff\\uff00-\\uffef]/;
        window.__CJK__ = new Set();
        const wrap = (proto, name) => {
          const orig = proto[name];
          proto[name] = function (text, ...rest) {
            const s = String(text);
            if (re.test(s)) window.__CJK__.add(s);
            return orig.call(this, text, ...rest);
          };
        };
        wrap(CanvasRenderingContext2D.prototype, 'fillText');
        wrap(CanvasRenderingContext2D.prototype, 'strokeText');
      })();
    `,
  });
  await navigateAndWait(cgUrl);
  const paintCgStatesExpr = `
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    g.onResize();
    const paintState = () => { g.hud.dirty = true; g.hud.paint(g); g.render(); };

    // Ready
    g.state = 'ready';
    g.best = { time: 185, kills: 1234, byDiff: {}, bossRush: { normal: 95, hard: 88 } };
    const daily = g.meta.ensureDaily();
    if (daily.tasks[0]) { daily.tasks[0].prog = daily.tasks[0].goal; daily.tasks[0].done = true; daily.tasks[0].claimed = false; }
    paintState();

    // Shop
    g.state = 'shop';
    g.meta.s.cores = 500;
    paintState();

    // Playing + Boss + Vuln + All new toasts
    g._startRun(false, { mode: 'bossrush' });
    g.player.wp = { pulse: 8, orbit: 8, nova: 8, bolt: 8, meteor: 8, gaze: 8 };
    g.player.evolved = { pulse: true, orbit: true, nova: true, bolt: true, meteor: true, gaze: true };
    if (g.boss) g.boss.vulnT = 3;
    const toasts = [
      'BOSS 挑战开始 · 连破四王！',
      '疾行靴满级 · 闪现上限 +1！',
      '四王尽斩 · BOSS 挑战通关！',
      '秘法斩断！魔核反击！',
      '魔核击破！反制 BOSS！',
      'BOSS 破防！伤害 ×1.5',
      'BOSS 震地冲击波！',
      'BOSS 释放裂地冲击！',
      'BOSS 召唤烈焰魔核！闪现可斩断',
      'BOSS 释放引力黑洞！',
    ];
    for (const msg of toasts) { g.hud.toast(msg, 1.5); paintState(); }

    // Paused
    g.state = 'paused';
    paintState();

    // Levelup (include gaze new/lv/evo + passive speed)
    g.player.wp.gaze = 0; g.player.evolved.gaze = false;
    g.offers = [
      g._offerView({ type: 'new', id: 'gaze' }),
      g._offerView({ type: 'evo', id: 'gaze' }),
      g._offerView({ type: 'passive', id: 'speed' }),
    ];
    g.state = 'levelup';
    paintState();

    // Win & Dead in both modes
    g.mode = 'bossrush'; g.runBosses = 4; g.newRecord = true; g._settleRun(true);
    g.state = 'win'; paintState();
    const winIds = g.hud.taps.map(tp => tp.id);
    g.state = 'dead'; paintState();
    g.mode = 'standard'; g._settleRun(false); g.reviveLeft = 1;
    g.state = 'dead'; paintState();
    const deadIds = g.hud.taps.map(tp => tp.id);
    g.reviveLeft = 0;
    g.state = 'dead'; paintState();
    g.state = 'win'; paintState();
  `;
  await evalJs(paintCgStatesExpr);
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  });
  const enCheck = await evalJs(`
    ${paintCgStatesExpr}
    return {
      platform: window.__WEB_PLATFORM__,
      disableAds: !!window.__DISABLE_ADS__,
      noAdBtnsOnDead: !deadIds.includes('revive') && !deadIds.includes('double'),
      noAdBtnsOnWin: !winIds.includes('double'),
      cjk: Array.from(window.__CJK__),
    };
  `);
  record(
    'CrazyGames EN i18n Zero CJK & Basic Launch Ads Hidden (Portrait + Landscape)',
    enCheck.platform === 'crazygames' && enCheck.disableAds && enCheck.noAdBtnsOnDead && enCheck.noAdBtnsOnWin && enCheck.cjk.length === 0,
    JSON.stringify(enCheck)
  );

  record('Zero Page/Console Errors', pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify({ pageErrors, consoleErrors }));
} finally {
  cdp.close();
  cleanup();
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
