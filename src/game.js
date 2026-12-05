import * as THREE from '../vendor/three.min.js';
import { Platform } from './platform.js';
import { Player } from './player.js';
import { EnemyManager } from './enemies.js';
import { WeaponSystem } from './weapons.js';
import { Pickups } from './pickups.js';
import { FX } from './fx.js';
import { HUD } from './hud.js';
import { Audio } from './audio.js';
import { t } from './i18n.js';
import { getTex } from './sprites.js';
import { Hazards } from './hazards.js';
import { createPostFX } from './postfx.js';
import { Scenery } from './scenery.js';
import { Meta, META_KEY } from './meta.js';
import {
  CAMERA, RUN, PLAYER, DIRECTOR, LEVEL, ADS, SHARE, BOSS, THEMES, CRIT,
  ENEMY_TYPES, WEAPON_INFO, PASSIVES, POWERUPS, DASH,
  WEAPON_PULSE, WEAPON_ORBIT, WEAPON_NOVA, WEAPON_BOLT, WEAPON_METEOR, WEAPON_GAZE,
  DIFFICULTIES, DIFF_ORDER, BOSS_RUSH,
} from './config.js';
import { clamp, rand, randInt, shuffle, fmtNum, TAU } from './util.js';

const SAVE_KEY = 'neon_mow_best_v1';
const SETTINGS_KEY = 'neon_mow_settings_v1';
const RING_N = 48;
const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
// 出怪圈采样精度（48 个方向足够平滑）
const UP_ORDER = ['hp', 'dmg', 'speed', 'crit', 'magnet', 'xp'];

export class Game {
  constructor() {
    Platform.init();
    Platform.setAdUnitId(ADS.rewardedUnitId);
    Platform.setShareCfg(SHARE);

    const mobileWeb = !Platform.isMini && Platform.isTouch;
    this.renderer = new THREE.WebGLRenderer({
      canvas: Platform.canvas,
      antialias: !mobileWeb,
      alpha: false,
      powerPreference: mobileWeb ? 'default' : 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Platform.dpr);
    this.renderer.setSize(Platform.w, Platform.h, false);
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x0e1a13, 1);

    this._ctxLost = false;
    if (!Platform.isMini && Platform.canvas && Platform.canvas.addEventListener) {
      Platform.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this._ctxLost = true;
      }, false);
      Platform.canvas.addEventListener('webglcontextrestored', () => {
        this._ctxLost = false;
        if (this.hud) this.hud.dirty = true;
      }, false);
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0e1a13);
    this.scene.fog = new THREE.FogExp2(0x16241c, 0.028);

    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, Platform.w / Math.max(1, Platform.h), 0.1, 260);
    this.camera.position.set(0, CAMERA.height, CAMERA.back);
    this.camera.lookAt(0, 0, 0);

    this._buildWorld();

    // 泛光后期：只让技能/特效发光，卡通立绘不参与（threshold 调高）
    // 移动端 Web 默认直渲（跳过多通道浮点 FBO，避免低端机首分钟卡顿/WebGL 崩溃）
    this.post = null;
    if (!mobileWeb) {
      try {
        this.post = createPostFX(
          this.renderer, this.scene, this.camera, Platform.w, Platform.h, Platform.dpr,
          Platform.isMini
            ? { exposure: 1.1, strength: 0.75, threshold: 0.72, radius: 0.5 }
            : { exposure: 1.05, strength: 0.6, threshold: 0.72, radius: 0.5 }
        );
      } catch (e) {
        this.post = null;
      }
    }
    this.scenery = new Scenery(this.scene);

    this.audio = new Audio();
    this.audio.init();

    this.fx = new FX(this.scene);
    this.player = new Player(this.scene);
    this.enemies = new EnemyManager(this);
    this.weapons = new WeaponSystem(this);
    this.pickups = new Pickups(this.scene);
    this.hazards = new Hazards(this.scene);
    this.hud = new HUD(this);

    this.state = 'ready';
    this.time = 0;
    this.timeLeft = RUN.duration;
    this.endless = false;
    this.nextEndlessBoss = 0;
    this.endlessBossCount = 0;
    this.level = 1;
    this.xp = 0;
    this.xpNeed = LEVEL.xpNeed(1);
    this.offers = [];
    this.frenzy = 0;
    this.dmgCd = 0;
    this.hitFlash = 0;
    this.rerollLeft = 2;
    this.nextMagnet = POWERUPS.magnetEvery;
    this.nextBomb = POWERUPS.bombEvery;
    this.dyingT = 0;
    this.tick = 0;

    const rawSav = Platform.loadSave(SAVE_KEY);
    this.best = (rawSav && typeof rawSav === 'object')
      ? { time: +rawSav.time || 0, kills: +rawSav.kills || 0, byDiff: rawSav.byDiff || {}, bossRush: rawSav.bossRush || {} }
      : { time: 0, kills: 0, byDiff: {}, bossRush: {} };

    const rawSet = Platform.loadSave(SETTINGS_KEY);
    this.settings = (rawSet && typeof rawSet === 'object')
      ? {
          shake: rawSet.shake === 0 ? 0 : rawSet.shake === 0.4 ? 0.4 : 1,
          reduceFlash: !!rawSet.reduceFlash,
          difficulty: DIFFICULTIES[rawSet.difficulty] ? rawSet.difficulty : 'normal',
        }
      : { shake: 1, reduceFlash: false, difficulty: 'normal' };
    this.fx.setSettings({ shakeScale: this.settings.shake, reduceFlash: this.settings.reduceFlash });

    this.mode = 'standard';
    this.difficulty = this.settings.difficulty;
    this.bossRushIdx = 0;
    this.bossRushWait = 0;
    this.newRecord = false;

    this.stats = { kills: 0, spawned: 0, combo: 0, maxCombo: 0, comboTime: 0, time: 0 };
    this.reviveLeft = 1;
    this.bossIdx = 0;
    this.boss = null;
    this.shamanT = 6;
    this.pendingCards = 0;
    // 局外成长：晶核/强化/每日任务（存档 neon_mow_meta_v1）
    this.meta = new Meta();
    this.xpMul = 1;
    this.runBosses = 0;
    this.runSnap = null; this.runDoubledAmt = 0;
    this.runAward = null;
    this.runDoubled = false;

    // 异步合并 CrazyGames 云存档（避免浏览器清本地缓存导致隔天丢档）
    Platform.onCloudReady(() => {
      const cMeta = Platform.loadCloudSave(META_KEY);
      const changed = cMeta && this.meta.mergeCloud(cMeta);
      const cBest = Platform.loadCloudSave(SAVE_KEY);
      if (cBest && typeof cBest === 'object') {
        const b = this.best || { time: 0, kills: 0, byDiff: {}, bossRush: {} };
        const nt = Math.max(b.time || 0, +cBest.time || 0);
        const nk = Math.max(b.kills || 0, +cBest.kills || 0);
        let dirty = nt !== b.time || nk !== b.kills;
        const byDiff = Object.assign({}, b.byDiff || {});
        if (cBest.byDiff && typeof cBest.byDiff === 'object') {
          for (const k in cBest.byDiff) {
            const cb = cBest.byDiff[k];
            const lb = byDiff[k];
            if (cb && (!lb || (+cb.time || 0) > (+lb.time || 0) || (+cb.kills || 0) > (+lb.kills || 0))) {
              byDiff[k] = {
                time: Math.max(+cb.time || 0, lb ? +lb.time || 0 : 0),
                kills: Math.max(+cb.kills || 0, lb ? +lb.kills || 0 : 0),
              };
              dirty = true;
            }
          }
        }
        const bossRush = Object.assign({}, b.bossRush || {});
        if (cBest.bossRush && typeof cBest.bossRush === 'object') {
          for (const k in cBest.bossRush) {
            const ct = +cBest.bossRush[k] || 0;
            const lt = +bossRush[k] || 0;
            if (ct > 0 && (lt <= 0 || ct < lt)) {
              bossRush[k] = ct;
              dirty = true;
            }
          }
        }
        if (dirty) {
          this.best = { time: nt, kills: nk, byDiff, bossRush };
          Platform.save(SAVE_KEY, this.best);
        }
      }
      if (changed && this.hud) this.hud.dirty = true;
    });
    Platform.onAdsChange(() => { if (this.hud) this.hud.dirty = true; });

    this.joy = { visible: Platform.isTouch, active: false, id: null, bx: 0, by: 0, px: 0, py: 0 };
    this.keys = {};
    this._bindInput();

    this._last = 0;
    this._raf = 0;
    this._camShake = { x: 0, y: 0 };
    this._fogTarget = new THREE.Color(0x16241c);
    this._fogFrenzy = new THREE.Color(0x1c0812);
    this._groundBaseColor = new THREE.Color(0xd8f0e4);
    this._envDim = 0;
    this._envTint = new THREE.Color(0x16241c);
    this._tmpFog = new THREE.Color();
    this._envTintAmt = 0;
    this._envDur = 0;
    this._envBloomBoost = 0;
    this._camCurLift = 0;
    this._lastRingLift = 0;
    this.themeIdx = -1;
    this.bloomBase = 0.85;
    this._lastCritHaptic = 0;
    this._lastIntensity = -1;

    // 出怪圈：每个方向"刚好出画"的距离，开局/改窗口时刷新
    this.spawnRing = new Float32Array(RING_N);
    this._ringVec = new THREE.Vector3();
    this._ringT = 0;
    this._recalcSpawnRing();
  }

  // ---------------- 出怪圈：保证怪物从屏幕外走进来 ----------------
  // 相机是俯视斜角，地面在屏幕上是一块梯形：正前方最远、左右最宽、身后最近。
  // 把所有方向"刚好出画"的距离预计算成一张表，出怪点放在表外再留一点余量，
  // 这样怪物永远是走进画面的，不会在视野中间凭空冒出来。
  _recalcSpawnRing() {
    const cam = this.camera;
    const p = this.player;
    const N = this.spawnRing.length;
    const v = this._ringVec;
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      let d = 6;
      for (; d <= 78; d += 1.2) {
        v.set(p.x + ca * d, 0, p.z + sa * d).project(cam);
        // v.z > 1 表示点跑到相机背后/远裁剪面外，同样算出画
        if (v.z > 1 || Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98) break;
      }
      this.spawnRing[i] = Math.min(62, d + DIRECTOR.spawnMargin);
    }
    // 画面可见地面面积（极坐标多边形近似）：宽窗口能看到的空地多，
    // 同屏怪量要按面积放大，否则宽屏看起来就是"空草地"。
    let area = 0;
    for (let i = 0; i < N; i++) {
      area += 0.5 * this.spawnRing[i] * this.spawnRing[(i + 1) % N] * Math.sin(TAU / N);
    }
    this.viewArea = area;
    // 竖屏（手机）约 0.97、宽窗口顶到 1.9：手机端同屏量维持在原来的水位，宽屏才加量
    this.areaMul = clamp(area / 800, 0.9, 1.9);
  }

  _buildWorld() {
    const lift = Platform.isMini ? 1.35 : 1;
    if (Platform.isMini) this.scene.fog.density = 0.024;
    const hemi = new THREE.HemisphereLight(0xa8ccff, 0x120820, 1.15 * lift);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.75 * lift);
    dir.position.set(8, 20, 10);
    this.scene.add(dir);
    const dir2 = new THREE.DirectionalLight(0x66ccff, 0.35 * lift);
    dir2.position.set(-10, 8, -12);
    this.scene.add(dir2);

    // 无限地面：地面跟随玩家移动（按格子尺寸吸附，避免纹理抖动），
    // 因此没有边界墙，也不会出现"跑到边缘卡住"的问题
    this.groundGroup = new THREE.Group();
    this.scene.add(this.groundGroup);
    // 草地：three.js 程序化生成的可平铺贴图（tools/studio/gen-tiles）
    // groundGroup 按"一个纹理周期"吸附跟随，因此地面看起来无限延伸且不滑动
    // 三张主题地块共用同一套 repeat 标定，换章节只换 map + color，不重建网格
    this.gridCell = 120 / 32;
    this.groundTexs = {};
    for (const th of THEMES) {
      const tex = getTex(th.tile);
      if (!tex) continue;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(32, 32);
      this.groundTexs[th.tile] = tex;
    }
    const grass = getTex('tile-grass');
    this.groundMat = grass
      ? new THREE.MeshBasicMaterial({ map: grass, color: 0xbad39c, fog: true })
      : new THREE.MeshBasicMaterial({ color: 0x24402c, fog: true });
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = 0;
    this.groundGroup.add(this.ground);
  }

  /**
   * 切换场景主题（地面贴图 + 雾色 + 氛围层 + 泛光基准）。
   * instant = true：开局/重开时立刻生效；否则配一次裂地闪光与震屏，盖住换图瞬间。
   */
  _applyTheme(i, instant = false) {
    const th = THEMES[i];
    if (!th) return;
    this.themeIdx = i;
    const tex = this.groundTexs[th.tile] || getTex(th.tile);
    if (this.groundMat && tex) {
      this.groundMat.map = tex;
      this.groundMat.needsUpdate = true;
    }
    this._groundBaseColor.setHex(th.tint);
    if (this.groundMat) this.groundMat.color.copy(this._groundBaseColor);
    this._fogTarget.setHex(th.fog);
    this.bloomBase = th.bloom;
    this.scenery.setTheme(th, instant);
    if (instant) {
      this._envDim = 0;
      this._envTintAmt = 0;
      this._envDur = 0;
      this._envBloomBoost = 0;
      this.scene.fog.color.copy(this._fogTarget);
      this.scene.background.copy(this._fogTarget);
      this.renderer.setClearColor(this._fogTarget, 1);
      if (this.post) this.post.bloom.strength = th.bloom;
      return;
    }
    // 章节转换的表现：地面一圈裂开的光 + 震屏 + 短顿帧 + 重震动
    const p = this.player;
    this.fx.ring(p.x, 0.15, p.z, 0xb98cff, 0.8, 26, 0.8);
    this.fx.burst(p.x, 0.5, p.z, 0xc0a0ff, 46, 14, 4);
    this.fx.flash(p.x, 1.2, p.z, 0xffffff, 14, 0.34);
    this.fx.addShake(0.75);
    this.fx.addHitstop(0.09);
    Platform.vibrate(90, true);
    this.audio.duck(0.45, 0.9);
  }

  /** 全局光影压暗与色温联动（BOSS 蓄力/大招/进化/黑洞时反差拉满） */
  pulseEnv(dimAmt = 0.35, tintHex = 0x1e0628, dur = 0.65, bloomBoost = 0.45) {
    const k = this.settings && this.settings.reduceFlash ? 0.55 : 1;
    this._envDim = Math.max(this._envDim, clamp(dimAmt * k, 0, 0.72));
    this._envTint.setHex(tintHex);
    this._envTintAmt = Math.max(this._envTintAmt, clamp(0.72 * k, 0, 0.9));
    this._envDur = Math.max(this._envDur, dur);
    this._envBloomBoost = Math.max(this._envBloomBoost, bloomBoost * k);
  }

  _saveSettings() {
    Platform.save(SETTINGS_KEY, this.settings);
    this.fx.setSettings({ shakeScale: this.settings.shake, reduceFlash: this.settings.reduceFlash });
  }

  setDifficulty(key) {
    if (!DIFFICULTIES[key]) return;
    this.difficulty = key;
    this.settings.difficulty = key;
    this._saveSettings();
    this.audio.play('click');
    this.hud.dirty = true;
  }

  cycleDifficulty() {
    const idx = DIFF_ORDER.indexOf(this.difficulty);
    const next = DIFF_ORDER[(idx + 1) % DIFF_ORDER.length];
    this.setDifficulty(next);
  }

  cycleShake() {
    const cur = this.settings.shake;
    this.settings.shake = cur === 1 ? 0.4 : cur === 0.4 ? 0 : 1;
    this._saveSettings();
    this.audio.play('click');
    this.hud.dirty = true;
  }

  toggleReduceFlash() {
    this.settings.reduceFlash = !this.settings.reduceFlash;
    this._saveSettings();
    this.audio.play('click');
    this.hud.dirty = true;
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.joy.active = false;
      Platform.gameplayStop();
      this.audio.play('click');
      this.hud.dirty = true;
    } else if (this.state === 'paused') {
      this.state = 'playing';
      Platform.gameplayStart();
      this.audio.play('click');
      this.hud.dirty = true;
    }
  }

  // ---------------- 输入 --------------
  _bindInput() {
    Platform.onDown((x, y) => this._onDown(x, y));
    Platform.onMove((x, y) => this._onMove(x, y));
    Platform.onUp(() => this._onUp());

    if (!Platform.isMini) {
      window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        this.keys[k] = true;
        if (this.state === 'playing') {
          this.audio.resume();
          if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
        } else if (e.key === ' ') {
          e.preventDefault();
        }
        if ((e.key === ' ' || k === 'shift') && !e.repeat && this.state === 'playing') {
          this._doDash();
        }
        if ((e.key === 'Escape' || k === 'p') && !e.repeat && (this.state === 'playing' || this.state === 'paused')) {
          this.togglePause();
        }
      });
      window.addEventListener('keyup', (e) => { this.keys[e.key.toLowerCase()] = false; });
    }
  }

  _onDown(x, y) {
    this.audio.resume();
    if (this.state === 'ready') {
      const t = this.hud.hitTest(x, y);
      if (t === 'start') this._startRun(false, { mode: 'standard' });
      else if (t === 'start_bossrush') this._startRun(false, { mode: 'bossrush' });
      else if (t && t.startsWith('diff_')) this.setDifficulty(t.slice(5));
      else if (t === 'shop') { this.audio.play('click'); this._shopReturn = 'ready'; this.state = 'shop'; this.hud.dirty = true; }
      else if (t && t.startsWith('claim')) this._claimDaily(parseInt(t.slice(5), 10));
      return;
    }
    if (this.state === 'paused') {
      const t = this.hud.hitTest(x, y);
      if (t === 'resume') this.togglePause();
      else if (t === 'restart') { this.audio.play('click'); this._startRun(false, { mode: this.mode }); }
      else if (t === 'menu') {
        this.audio.play('click');
        this.audio.stopBGM();
        Platform.gameplayStop();
        this.boss = null;
        this.hazards.reset();
        this.enemies.clear();
        this.weapons.reset();
        this.state = 'ready';
        this.hud.dirty = true;
      }
      else if (t === 'opt_shake') this.cycleShake();
      else if (t === 'opt_flash') this.toggleReduceFlash();
      else if (t === 'mute') { const m = this.audio.toggleMute(); this.hud.toast(m ? '已静音' : '声音开启'); this.hud.dirty = true; }
      return;
    }
    if (this.state === 'shop') {
      const t = this.hud.hitTest(x, y);
      if (t === 'back') { this.audio.play('click'); this.state = this._shopReturn || 'ready'; this.hud.dirty = true; }
      else if (t === 'restart') { this.audio.play('click'); this._startRun(false, { mode: this.mode }); }
      else if (t && t.startsWith('buy')) this._buyUpgrade(UP_ORDER[parseInt(t.slice(3), 10)]);
      else if (t && t.startsWith('claim')) this._claimDaily(parseInt(t.slice(5), 10));
      return;
    }
    if (this.state === 'levelup') {
      const t = this.hud.hitTest(x, y);
      if (t && t.startsWith('card')) {
        const idx = parseInt(t.slice(4), 10);
        this._pickOffer(idx);
      } else if (t === 'reroll') {
        this._rerollOffers();
      }
      return;
    }
    if (this.state === 'dead' || this.state === 'win') {
      const t = this.hud.hitTest(x, y);
      if (!t) return;
      if (t === 'restart') { this.audio.play('click'); this._startRun(false, { mode: this.mode }); }
      else if (t === 'start_bossrush') { this.audio.play('click'); this._startRun(false, { mode: 'bossrush' }); }
      else if (t === 'start_standard') { this.audio.play('click'); this._startRun(false, { mode: 'standard' }); }
      else if (t === 'diff_cycle') this.cycleDifficulty();
      else if (t === 'endless' && this.state === 'win') { this.audio.play('click'); this._continueEndless(); }
      else if (t === 'shop') { this.audio.play('click'); this._shopReturn = this.state; this.state = 'shop'; this.hud.dirty = true; }
      else if (t && t.startsWith('claim')) this._claimDaily(parseInt(t.slice(5), 10));
      else if (t === 'revive') this._tryRevive();
      else if (t === 'double') this._tryDouble();
      else if (t === 'share') { this.audio.play('click'); Platform.share(this.stats.kills); }
      else if (t === 'mute') { const m = this.audio.toggleMute(); this.hud.toast(m ? '已静音' : '声音开启'); }
      return;
    }
    if (this.state === 'playing') {
      const t = this.hud.hitTest(x, y);
      if (t === 'pause') {
        this.togglePause();
        return;
      }
      if (t === 'mute') {
        const m = this.audio.toggleMute();
        this.hud.toast(m ? '已静音' : '声音开启');
        this.hud.dirty = true;
        return;
      }
      if (t === 'dash') {
        this._doDash();
        return;
      }
      if (x < Platform.w * 0.82) {
        this.joy.active = true;
        this.joy.bx = x;
        this.joy.by = y;
        this.joy.px = x;
        this.joy.py = y;
      }
    }
  }

  _onMove(x, y) {
    if (this.joy.active) {
      this.joy.px = x;
      this.joy.py = y;
    }
  }

  _onUp() {
    this.joy.active = false;
  }

  _inputDir() {
    let ix = 0, iz = 0;
    if (this.joy.active) {
      const dx = this.joy.px - this.joy.bx;
      const dy = this.joy.py - this.joy.by;
      const d = Math.hypot(dx, dy);
      const dead = 8;
      if (d > dead) {
        const k = Math.min(1, (d - dead) / 62);
        ix = (dx / d) * k;
        iz = (dy / d) * k;
      }
    } else if (!Platform.isMini) {
      if (this.keys['a'] || this.keys['arrowleft']) ix -= 1;
      if (this.keys['d'] || this.keys['arrowright']) ix += 1;
      if (this.keys['w'] || this.keys['arrowup']) iz -= 1;
      if (this.keys['s'] || this.keys['arrowdown']) iz += 1;
    }
    if (ix !== 0 || iz !== 0) this.movedOnce = true;
    return { ix, iz };
  }

  // ---------------- 流程 --------------
  _startRun(autoBoot = false, opts = {}) {
    if (!autoBoot) this.audio.resume();
    const mode = (opts && opts.mode) || 'standard';
    this.mode = mode;
    if (!DIFFICULTIES[this.difficulty]) this.difficulty = 'normal';
    this.player.reset();
    this.xpMul = this.meta.applyToPlayer(this.player);
    this.runBosses = 0;
    this.runSnap = null; this.runDoubledAmt = 0;
    this.runAward = null;
    this.runDoubled = false;
    this.newRecord = false;
    this.player.wp.pulse = 1;
    this.enemies.clear();
    this.hazards.reset();
    this.scenery.reset();
    this.bossIdx = 0;
    this.boss = null;
    this.bossRushIdx = 0;
    this.bossRushWait = 0;
    this.shamanT = 6;
    this.pickups.reset();
    this.weapons.reset();
    this.fx.clear();
    this.hud.toasts.length = 0;

    this.level = 1;
    this.xp = 0;
    this.xpNeed = LEVEL.xpNeed(1);
    this.time = 0;
    this.timeLeft = mode === 'bossrush' ? 0 : RUN.duration;
    this.endless = false;
    this.nextEndlessBoss = 0;
    this.endlessBossCount = 0;
    this.stats = { kills: 0, spawned: 0, combo: 0, maxCombo: 0, comboTime: 0, time: 0 };
    this.frenzy = 0;
    this.hitFlash = 0;
    this.rerollLeft = 2;
    this.nextElite = DIRECTOR.eliteWaveEvery;
    this.nextChest = DIRECTOR.chestEvery;
    this.nextMagnet = POWERUPS.magnetEvery;
    this.nextBomb = POWERUPS.bombEvery;
    this.frenzyIdx = 0;
    this.spawnAcc = 0;
    this._ringT = 0;
    this._camCurLift = 0;
    this._lastRingLift = 0;
    this._recalcSpawnRing();
    this.reviveLeft = 1;
    this.dyingT = 0;
    this.offers = [];
    this.pendingCards = 0;
    this.state = 'playing';
    Platform.gameplayStart();
    // 场景回到第一章；音乐回 calm 并清空强度
    this._applyTheme(0, true);
    this.audio.setMood('calm');
    this.audio.setIntensity(0);
    this._lastIntensity = 0;
    this.audio.startBGM();
    this.joy.active = false;
    this.movedOnce = false;
    this.hud.dirty = true;

    if (mode === 'bossrush') {
      this.player.wp = { pulse: 6, orbit: 5, nova: 4, bolt: 5, meteor: 4, gaze: 4 };
      for (const pk of ['dmg', 'dmg', 'rate', 'rate', 'speed', 'hp', 'magnet']) {
        this.player.applyPassive(pk);
      }
      this.level = BOSS_RUSH.startLevel;
      this.xp = 0;
      this.xpNeed = LEVEL.xpNeed(this.level);
      this.pendingCards = 0;
      this.pickups.dropChest(2.4, 0);
      this._spawnBoss(BOSS_RUSH.waves[0]);
      this.bossRushIdx = 1;
      this.hud.toast('BOSS 挑战开始 · 连破四王！');
    } else {
      this.hud.toast('自动攻击已开启');
    }
  }

  addXp(v) {
    v *= this.xpMul;
    this.xp += v;
    let gained = 0;
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.level++;
      gained++;
      this.xpNeed = LEVEL.xpNeed(this.level);
    }
    this.pendingCards += gained;
    if (this.pendingCards > 0 && this.state === 'playing') this._openLevelUp();
  }

  _openLevelUp() {
    if (this.pendingCards <= 0) return;
    this.pendingCards--;
    this.offers = this._buildOffers();
    this.state = 'levelup';
    Platform.gameplayStop();
    this.joy.active = false;
    this.audio.play('levelup');
    this.audio.duck(0.4, 1.0);
    Platform.vibrate(30);
    this.hud.dirty = true;
  }

  openChest() {
    this.audio.play('chest');
    this.hud.toast('宝箱：额外强化');
    this.addXp(this.xpNeed + 1);
  }

  _pickOffer(idx) {
    const o = this.offers[idx];
    if (!o) return;
    if (o.kind === 'evo') {
      this.player.evolved[o.id] = true;
      this.pulseEnv(0.35, 0x261a04, 0.55, 0.65);
    } else if (o.kind === 'new') {
      this.player.wp[o.id] = 1;
    } else if (o.kind === 'lv') {
      this.player.wp[o.id] = Math.min(WEAPON_INFO[o.id].max, this.player.wp[o.id] + 1);
    } else if (o.kind === 'passive') {
      const res = this.player.applyPassive(o.id);
      if (res === 'dash_cap') this.hud.toast('疾行靴满级 · 闪现上限 +1！');
    } else if (o.kind === 'heal') {
      this.player.heal(this.player.maxHp * 0.35);
    }
    this.audio.play('click');
    // 选卡落地也来一下"充能爆开"，让变强这件事有画面
    this.fx.ring(this.player.x, 0.2, this.player.z, 0x7cf0ff, 0.5, 3.4, 0.4);
    this.fx.burst(this.player.x, 1.0, this.player.z, 0x9ff2ff, 18, 8, 5);
    this.fx.addShake(0.18);
    Platform.vibrate(35);
    this.offers = [];
    if (this.pendingCards > 0) {
      this._openLevelUp();
    } else {
      this.state = 'playing';
      Platform.gameplayStart();
      this.hud.dirty = true;
    }
  }

  _doDash() {
    const p = this.player;
    const { ix, iz } = this._inputDir();
    if (p.tryDash(ix, iz)) {
      this.audio.play('dash');
      Platform.vibrate(22);
      this.fx.ring(p.x, 0.25, p.z, 0x4de2ff, 0.4, 2.2, 0.26);
      this.fx.burst(p.x, 0.8, p.z, 0x4de2ff, 12, 6, 4);
      this.hud.dirty = true;
    }
  }

  _rerollOffers() {
    if (this.rerollLeft <= 0) return;
    this.rerollLeft--;
    const prev = this.offers.map((o) => `${o.kind}:${o.id}`).join('|');
    let next = this._buildOffers();
    for (let attempt = 0; attempt < 4; attempt++) {
      const sig = next.map((o) => `${o.kind}:${o.id}`).join('|');
      if (sig !== prev) break;
      next = this._buildOffers();
    }
    this.offers = next;
    this.audio.play('click');
    this.hud.dirty = true;
  }

  _onPlayerHit() {
    this.hitFlash = 1;
    this.fx.addShake(0.28);
    this.fx.burst(this.player.x, 1, this.player.z, 0xff4466, 8, 5, 6);
    this.audio.play('hurt');
    Platform.vibrate(30);
    this.hud.dirty = true;
    if (this.player.dead) this._die();
  }

  // ---------------- 升级卡生成 --------------
  _buildOffers() {
    const p = this.player;
    const pool = [];

    for (const id in WEAPON_INFO) {
      const info = WEAPON_INFO[id];
      const lv = p.wp[id];
      if (lv === 0) {
        if (p.weaponCount() < 6) pool.push({ type: 'new', id, w: 1.0 });
      } else if (lv < info.max) {
        pool.push({ type: 'lv', id, w: 1.5 });
      } else if (!p.evolved[id]) {
        pool.push({ type: 'evo', id, w: 2.4 });
      }
    }
    for (const id in PASSIVES) {
      if (p.passive[id] < PASSIVES[id].max) pool.push({ type: 'passive', id, w: 1.2 });
    }

    const chosen = [];
    const used = new Set();
    const work = pool.slice();
    while (chosen.length < 3 && work.length > 0) {
      let total = 0;
      for (const c of work) total += c.w;
      let r = Math.random() * total;
      let idx = 0;
      for (let i = 0; i < work.length; i++) {
        r -= work[i].w;
        if (r <= 0) { idx = i; break; }
      }
      const c = work.splice(idx, 1)[0];
      if (used.has(c.id)) continue;
      used.add(c.id);
      chosen.push(c);
    }

    // 兜底：全部满级时给回血/通用强化
    let fill = 0;
    while (chosen.length < 3) {
      chosen.push({ type: 'heal', id: 'heal', w: 1, tag: fill++ });
    }

    return chosen.map((c) => this._offerView(c));
  }

  _offerView(c) {
    const p = this.player;
    if (c.type === 'new') {
      const info = WEAPON_INFO[c.id];
      return {
        kind: 'new', id: c.id, title: t('解锁 · ') + t(info.name),
        desc: info.desc, color: '#' + info.color.toString(16).padStart(6, '0'),
        tag: 'NEW',
      };
    }
    if (c.type === 'lv') {
      const info = WEAPON_INFO[c.id];
      const from = p.wp[c.id];
      const to = from + 1;
      return {
        kind: 'lv', id: c.id, title: `${t(info.name)}  Lv${from}→${to}`,
        desc: this._diffText(c.id, from, to),
        color: '#' + info.color.toString(16).padStart(6, '0'),
        tag: '升级',
        dots: info.max, dotFill: to,
      };
    }
    if (c.type === 'evo') {
      const info = WEAPON_INFO[c.id];
      return {
        kind: 'evo', id: c.id, title: t('进化 · ') + t(info.evo),
        desc: info.evoDesc, color: '#FFD24A', tag: '满级进化',
        dots: info.max, dotFill: info.max,
      };
    }
    if (c.type === 'passive') {
      const ps = PASSIVES[c.id];
      const colors = { dmg: '#FF7A7A', rate: '#FFD24A', speed: '#7CFFB2', hp: '#7CC8FF', magnet: '#B98CFF' };
      return {
        kind: 'passive', id: c.id, title: t(ps.name),
        desc: `${t(ps.desc)} (Lv${p.passive[c.id] + 1})`,
        color: colors[c.id] || '#4DE2FF', tag: '强化',
        dots: ps.max, dotFill: p.passive[c.id] + 1,
      };
    }
    return {
      kind: 'heal', id: 'heal', title: '紧急维修',
      desc: '立即回复 35% 生命', color: '#7CFFB2', tag: '补给',
    };
  }

  _diffText(id, from, to) {
    const T = { pulse: WEAPON_PULSE, orbit: WEAPON_ORBIT, nova: WEAPON_NOVA, bolt: WEAPON_BOLT, meteor: WEAPON_METEOR, gaze: WEAPON_GAZE };
    const tbl = T[id];
    if (!tbl) return '';
    const a = tbl[from - 1];
    const b = tbl[to - 1];
    const parts = [];
    if (a.dmg !== b.dmg) parts.push(`${t('伤害 ')}${a.dmg}→${b.dmg}`);
    if (id === 'pulse') {
      if (a.n !== b.n) parts.push(`${t('弹数 ')}${a.n}→${b.n}`);
      if (a.pierce !== b.pierce) parts.push(`${t('穿甲 ')}${a.pierce}→${b.pierce}`);
    } else if (id === 'orbit') {
      if (a.n !== b.n) parts.push(`${t('刃数 ')}${a.n}→${b.n}`);
      if (a.r !== b.r) parts.push(`${t('范围 ')}${a.r}→${b.r}`);
    } else if (id === 'nova' || id === 'gaze') {
      if (a.r !== b.r) parts.push(`${t('范围 ')}${a.r}→${b.r}`);
    } else if (id === 'bolt') {
      if (a.chains !== b.chains) parts.push(`${t('跳跃 ')}${a.chains}→${b.chains}`);
    } else if (id === 'meteor') {
      if (a.n !== b.n) parts.push(`${t('颗数 ')}${a.n}→${b.n}`);
      if (a.r !== b.r) parts.push(`${t('范围 ')}${a.r}→${b.r}`);
    }
    return parts.join(' · ');
  }

  // ---------------- 回调 --------------
  onEnemyKilled(e) {
    this.stats.kills++;
    this.stats.combo++;
    this.stats.comboTime = 0.75;
    if (this.stats.combo > this.stats.maxCombo) this.stats.maxCombo = this.stats.combo;
    // 连击数字/击杀数字弹跳
    this.hud.pop(1);

    // 经验球合并投放：约 55% 的击杀掉球，但每颗球携带 1.8 倍经验。
    // 目的不是减少经验，而是把屏幕上的球数量砍半，别糊住战斗画面
    if (Math.random() < 0.55) this.pickups.dropXP(e.x, e.z, e.xp * 3.2);
    // 连击里程碑：每 100 连击一次"爆彩"，给割草的节奏感加磅
    if (this.stats.combo > 0 && this.stats.combo % 100 === 0) {
      this.hud.toast(this.stats.combo + t(' 连击 · 杀疯了'), 0.7);
      this.fx.burst(this.player.x, 1.2, this.player.z, 0xfff0a0, 24, 9, 6);
      this.fx.ring(this.player.x, 0.2, this.player.z, 0xffe97a, 0.6, 4.2, 0.34);
      this.fx.addShake(0.35);
      this.audio.play('crit');
      Platform.vibrate(60, true);
      this.hud.dirty = true;
    }
    if (e.cfg.isBoss) {
      this.boss = null;
      this.runBosses++;
      this.hazards.reset();
      this.pickups.dropXP(e.x, e.z, BOSS.rewardXp);
      this.pickups.dropChest(e.x, e.z);
      this.pickups.dropHeart(e.x, e.z);
      this.fx.burst(e.x, 1.5, e.z, 0xffb03a, 60, 18, 16);
      this.fx.scorch(e.x, e.z, 6.2, 6.0);
      this.fx.addShake(1.1);
      this.fx.addHitstop(0.22);
      this.audio.play('nova');
      // 音乐落回普通/暴走层
      this.audio.setMood(this.frenzy > 0 ? 'frenzy' : 'calm');
      this.audio.duck(0.35, 1.0);
      Platform.vibrate(160, true);
      this.hud.dirty = true;

      if (this.mode === 'bossrush') {
        if (this.bossRushIdx >= BOSS_RUSH.waves.length) {
          this.hud.toast('四王尽斩 · BOSS 挑战通关！');
          this._win();
          return;
        }
        this.bossRushWait = BOSS_RUSH.betweenSec;
        this.player.heal(this.player.maxHp * 0.35);
        this.pendingCards++;
        this.hud.toast(t('第 ') + this.runBosses + t(' 王击破 · 生命回复！'));
        if (this.state === 'playing' && this.pendingCards > 0) this._openLevelUp();
      } else {
        this.hud.toast('BOSS 击破！大量经验 + 宝箱');
      }
    } else if (e.cfg.isElite) {
      this.pickups.dropXP(e.x, e.z, 6);
      this.pickups.dropChest(e.x, e.z);
      this.pickups.dropHeart(e.x, e.z);
      if (Math.random() < POWERUPS.eliteMagnetChance) {
        this.pickups.dropMagnet(e.x + rand(-0.8, 0.8), e.z + rand(-0.8, 0.8));
      }
      if (Math.random() < POWERUPS.eliteBombChance) {
        this.pickups.dropBomb(e.x + rand(-0.8, 0.8), e.z + rand(-0.8, 0.8));
      }
      this.fx.addShake(0.4);
      this.fx.addHitstop(0.09);
    } else {
      this.fx.addShake(0.05);
      this.fx.addHitstop(0.03);
    }
    this.audio.play('kill');
  }

  showDamage(x, y, z, amount, color, scale, crit, e) {
    let superCrit = false;
    if (e) {
      if (e._lastDmg != null) amount = e._lastDmg;
      crit = !!e._lastCrit;
      superCrit = !!e._lastSuper;
      if (crit) {
        this.audio.play('crit');
        // 暴击震动：连击高时一秒好几次，节流到 0.35 秒一次，避免手麻
        const now = nowMs();
        if (now - this._lastCritHaptic > 350) {
          this._lastCritHaptic = now;
          Platform.vibrate(18);
        }
        this._dn(x, y, z, amount, color, scale, true, superCrit);
        return;
      }
      e._dAcc = (e._dAcc || 0) + amount;
      if (e._dT > 0) return; // 窗口内累加，不刷屏
      e._dT = 0.22;
      amount = e._dAcc;
      e._dAcc = 0;
    }
    this._dn(x, y, z, amount, color, scale, !!crit, superCrit);
  }

  _dn(x, y, z, amount, color, scale, crit, superCrit = false) {
    const v = amount >= 1000 ? `${(amount / 1000).toFixed(1)}k` : String(Math.round(amount));
    let s = scale || 1;
    if (!crit) {
      if (amount >= 300) s *= 1.5;
      else if (amount >= 100) s *= 1.25;
      else if (amount >= 40) s *= 1.05;
      else s *= 0.9;
    }
    const col = crit ? '#ffffff' : (amount >= 100 ? '#ffd76a' : (color || '#ffffff'));
    this.fx.number(x, y, z, v, col, s, crit, superCrit);
  }

  _onCoreBroken(core, method) {
    this.fx.addHitstop(0.16);
    this.fx.addShake(0.55);
    this.pulseEnv(0.45, 0x241604, 0.45, 0.75);
    this.audio.play('parry');
    this.audio.duck(0.55, 0.7);
    Platform.vibrate(75, true);
    if (method === 'parry') {
      this.player.refundDash(1.0);
      this.hud.toast('秘法斩断！魔核反击！', 1.2);
    } else {
      this.hud.toast('魔核击破！反制 BOSS！', 1.2);
    }
  }

  _onCoreHitBoss(core) {
    const b = core && core.boss;
    if (!b || !b.alive) return;
    const baseDmg = Math.max(120, Math.round((b.maxHp * BOSS.coreCounterPct) / CRIT.mul));
    const died = this.enemies.damage(b, baseDmg, b.x, b.z, 1.0, true);
    this.showDamage(b.x, b.size + 1.6, b.z, baseDmg * CRIT.mul, '#fff4a0', 1.55, true, b);
    if (!died) {
      b.stun = Math.max(b.stun || 0, BOSS.coreStun);
      b.chargePending = false;
      b.charging = 0;
      b.chargeWarn = 0;
      b.vulnT = Math.max(b.vulnT || 0, BOSS.coreVulnDur);
      b.vulnMul = Math.max(b.vulnMul || 1, BOSS.coreVulnMul);
    }
    this.fx.scorch(b.x, b.z, 5.5, 5.0);
    this.fx.ring(b.x, 0.25, b.z, 0x6ff8ff, 0.6, 5.2, 0.42);
    this.fx.ring(b.x, 0.30, b.z, 0xffe47a, 0.4, 4.0, 0.34);
    this.fx.burst(b.x, 1.4, b.z, 0xffe47a, 34, 15, 10);
    this.fx.flash(b.x, 1.5, b.z, 0xffffff, 7.5, 0.28);
    this.fx.addShake(0.95);
    this.fx.addHitstop(0.14);
    this.audio.play('nova');
    Platform.vibrate(110, true);
    this.hud.toast('BOSS 破防！伤害 ×1.5', 1.4);
  }

  _onPerfectDash(hx, hz) {
    const p = this.player;
    if (!p || p.dead || p.dashT <= 0 || p.dashPerfectUsed) return;
    p.dashPerfectUsed = true;
    p.refundDash(DASH.perfectRefund || 0.5);
    this.fx.addHitstop(0.08);
    this.fx.addShake(0.24);
    this.fx.ring(p.x, 0.25, p.z, 0x7be9ff, 0.5, 4.2, 0.32);
    this.fx.spark(p.x, 1.1, p.z, 0xffffff, 2.2, 0.24);
    this.fx.burst(p.x, 0.9, p.z, 0x7be9ff, 14, 9, 4);
    this.audio.play('parry');
    this.weapons.fireDashCounter(p);
    this.fx.number(p.x, 2.2, p.z, t('极限闪避!'), '#7be9ff', 1.1, true, true);
    Platform.vibrate(35);
    this.hud.dirty = true;
  }

  // ---------------- 波次导演 --------------
  _director(dt) {
    this.time += dt;
    this.stats.time = this.time;
    if (this.mode === 'bossrush') {
      this.timeLeft = 0;
      this._ringT -= dt;
      if (this._ringT <= 0) { this._ringT = 1.0; this._recalcSpawnRing(); }
      if (!this.boss && this.bossRushIdx < BOSS_RUSH.waves.length) {
        this.bossRushWait -= dt;
        if (this.bossRushWait <= 0) {
          const w = BOSS_RUSH.waves[this.bossRushIdx++];
          if (w.theme != null && w.theme !== this.themeIdx) this._applyTheme(w.theme);
          this._spawnBoss(w);
        }
      }
      return;
    }
    if (this.endless) {
      this.timeLeft = 0;
    } else {
      this.timeLeft = RUN.duration - this.time;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this._win();
        return;
      }
    }

    // 暴走
    if (this.frenzyIdx < DIRECTOR.frenzyAt.length && this.time >= DIRECTOR.frenzyAt[this.frenzyIdx]) {
      this.frenzyIdx++;
      this.frenzy = DIRECTOR.frenzyDuration;
      this.hud.toast('暴走！出怪翻倍');
      this.audio.play('nova');
      this.audio.duck(0.5, 1.2);
      // 暴走层：drums/lead 全开；BOSS 在场时仍以 boss 层为主（更紧张）
      if (!this.boss) this.audio.setMood('frenzy');
      Platform.vibrate(50, true);
    }
    if (this.frenzy > 0) {
      this.frenzy -= dt;
      if (this.frenzy <= 0) {
        // 暴走结束，落回 boss / calm
        this.audio.setMood(this.boss ? 'boss' : 'calm');
      }
    }

    // 自适应密度：目标同屏数随时间爬升，出怪速率由缺口驱动
    const prog = Math.min(1, this.time / RUN.duration);
    const mul = this.areaMul || 1;
    const target =
      (DIRECTOR.targetStart +
        Math.pow(prog, DIRECTOR.targetPow) * (DIRECTOR.targetEnd - DIRECTOR.targetStart)) * mul;
    this.targetCount = target;
    this.enemies.cap = Math.round(DIRECTOR.concurrentCap * mul);

    // 出怪圈随视角/窗口定期刷新（相机是固定的俯视夹角，1 秒一次足够）
    this._ringT -= dt;
    if (this._ringT <= 0) { this._ringT = 1.0; this._recalcSpawnRing(); }

    // 统计玩家周边 14 单位内的真实密度（远处的掉队怪不算数，
    // 否则"总数够了"会让附近越来越空）
    let near = 0;
    const list = this.enemies.list;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const dx = e.x - this.player.x, dz = e.z - this.player.z;
      if (dx * dx + dz * dz < 196) near++;
    }
    this.nearCount = near;
    // BGM 强度（0..1）：按"屏幕里实际有多挤"来推鼓组与旋律层，
    // 而不是按累计连击（连击涨得比压力快，会让音乐一开局就顶满）
    // 只在变化超过 0.08 时下发，避免每帧排一次增益
    {
      // 屏幕密度占七成（越挤鼓越密），时间进度占三成（保证后期不会忽然变安静）
      const want = clamp(0.3 * prog + 0.7 * near / Math.max(1, target) + (this.frenzy > 0 ? 0.3 : 0), 0, 1);
      if (Math.abs(want - this._lastIntensity) > 0.08) {
        this._lastIntensity = want;
        this.audio.setIntensity(want);
      }
    }

    const deficit = Math.max(0, target - near) * DIRECTOR.refillK;
    let rate = Math.max(
      DIRECTOR.baseRate + this.time * DIRECTOR.rateGain,
      deficit
    );
    rate = Math.min(DIRECTOR.rateMax, rate);
    if (this.frenzy > 0) rate *= DIRECTOR.frenzyMul;
    this.spawnAcc += rate * dt;
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      this._spawnOne();
    }

    // 场景推进：每到新章节的起点，地面/雾色/氛围整体换一版，再放 BOSS 登场
    if (this.themeIdx + 1 < THEMES.length && this.time >= THEMES[this.themeIdx + 1].at) {
      const nx = this.themeIdx + 1;
      this._applyTheme(nx);
      this.hud.toast(THEMES[nx].label, 1.3);
      this.hud.dirty = true;
    }

    // BOSS 关卡：到点登场；无尽模式下每 65 秒追加一名强化 BOSS
    if (this.bossIdx < BOSS.waves.length && this.time >= BOSS.waves[this.bossIdx].at) {
      this._spawnBoss(BOSS.waves[this.bossIdx]);
      this.bossIdx++;
    } else if (this.endless && !this.boss && this.time >= this.nextEndlessBoss) {
      this.endlessBossCount++;
      this.nextEndlessBoss = this.time + 65;
      this._spawnBoss({
        name: '恶魔领主 · 无尽',
        hpMul: 5.5 + this.endlessBossCount * 1.6,
        size: 3.1,
        speedRatio: Math.min(0.72, 0.62 + this.endlessBossCount * 0.02),
      });
    }

    // 精英潮
    if (this.time >= this.nextElite) {
      this.nextElite += DIRECTOR.eliteWaveEvery;
      this._spawnEliteWave();
    }

    // 宝箱
    if (this.time >= this.nextChest) {
      this.nextChest += DIRECTOR.chestEvery;
      const a = rand(0, Math.PI * 2);
      const r = rand(5, 9);
      this.pickups.dropChest(this.player.x + Math.cos(a) * r, this.player.z + Math.sin(a) * r);
      this.hud.toast('宝箱出现在附近');
    }

    // 全屏磁铁
    if (this.time >= this.nextMagnet) {
      this.nextMagnet += POWERUPS.magnetEvery;
      const a = rand(0, Math.PI * 2);
      const r = rand(6, 11);
      this.pickups.dropMagnet(this.player.x + Math.cos(a) * r, this.player.z + Math.sin(a) * r);
      this.hud.toast('磁铁出现在附近');
    }

    // 清屏魔爆弹
    if (this.time >= this.nextBomb) {
      this.nextBomb += POWERUPS.bombEvery;
      const a = rand(0, Math.PI * 2);
      const r = rand(6, 11);
      this.pickups.dropBomb(this.player.x + Math.cos(a) * r, this.player.z + Math.sin(a) * r);
      this.hud.toast('秘法核爆出现在附近');
    }
  }

  onPickupMagnet() {
    this.pickups.magnetAll();
    this.audio.play('magnet');
    const p = this.player;
    this.fx.ring(p.x, 0.25, p.z, 0x4de2ff, 0.5, 10.5, 0.55);
    this.fx.ring(p.x, 0.30, p.z, 0xffffff, 0.3, 6.0, 0.38);
    this.fx.burst(p.x, 1.0, p.z, 0x4de2ff, 22, 10, 4);
    this.hud.toast('全屏磁铁 · 经验尽收！');
  }

  onPickupBomb() {
    const p = this.player;
    this.audio.play('bomb');
    this.fx.addShake(1.0);
    this.fx.addHitstop(0.14);
    this.pulseEnv(0.42, 0x260822, 0.65, 0.8);
    this.fx.scorch(p.x, p.z, 10.5, 5.5);
    if (this.scenery) this.scenery.damageArea(p.x, p.z, 16, this.fx, this.pickups, p, this.audio);
    this.fx.flash(p.x, 1.2, p.z, 0xfff4d0, 18, 0.38);
    this.fx.ring(p.x, 0.22, p.z, 0xff55cc, 0.6, 22, 0.65);
    this.fx.ring(p.x, 0.30, p.z, 0xffffff, 0.4, 16, 0.48);
    this.fx.burst(p.x, 1.0, p.z, 0xffd24a, 42, 16, 6);
    this.fx.burst(p.x, 1.1, p.z, 0xffffff, 24, 12, 4);

    const list = this.enemies.list;
    const r2 = 24 * 24;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const dx = e.x - p.x, dz = e.z - p.z;
      if (dx * dx + dz * dz > r2) continue;
      if (e.cfg.isBoss) {
        const bdmg = Math.max(1, Math.round(e.maxHp * POWERUPS.bombBossPct));
        this.enemies.damage(e, bdmg, e.x, e.z);
        this.showDamage(e.x, e.size + 1.0, e.z, bdmg, '#ffe97a', 1.4, false, e);
      } else {
        this.enemies.kill(e);
      }
    }
    this.hud.toast('秘法核爆 · 全屏清场！');
  }

  _hpScale() {
    const t = this.time;
    return 1 + (t / 60) * 0.22 + Math.pow(t / 300, 2) * 0.7;
  }

  _spawnOne() {
    const t = this.time;
    const weights = [];
    for (const k of ['chaser', 'runner', 'tank', 'brute', 'shaman']) {
      const cfg = ENEMY_TYPES[k];
      if (t >= cfg.unlockAt) weights.push({ k, w: cfg.weight });
    }
    let total = 0;
    for (const o of weights) total += o.w;
    let r = Math.random() * total;
    let key = 'chaser';
    for (const o of weights) {
      r -= o.w;
      if (r <= 0) { key = o.k; break; }
    }
    // 出怪方位：一半偏向玩家前进方向，让玩家"撞进怪海"而不是一直被背后追；
    // 另一半完全随机，保证四周都有怪压上来（只从前方出怪会变成一张"怪地毯"）
    const spd = Math.hypot(this.player.vx, this.player.vz);
    let a = rand(0, Math.PI * 2);
    if (spd > 1.2 && Math.random() < 0.55) {
      a = Math.atan2(this.player.vz, this.player.vx) + rand(-1.35, 1.35);
    }
    // 距离取"该方向刚好出画"的距离表，再往外随机一点：
    // 怪物从屏幕边缘外走进来，玩家能看到它们一路压上来
    const N = this.spawnRing.length;
    const idx = ((Math.round((a / TAU) * N) % N) + N) % N;
    const dist = this.spawnRing[idx] + rand(0.4, 7.5);
    const x = this.player.x + Math.cos(a) * dist;
    const z = this.player.z + Math.sin(a) * dist;
    const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    const e = this.enemies.spawn(key, x, z, this._hpScale() * diff.hpMul);
    if (e) e.dmg = Math.round(e.dmg * diff.dmgMul);
  }

  _spawnBoss(w) {
    const a = rand(0, Math.PI * 2);
    const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    const baseHp = this.mode === 'bossrush' ? BOSS_RUSH.hpScaleBase : this._hpScale();
    const e = this.enemies.spawn(
      'boss',
      this.player.x + Math.cos(a) * 9,
      this.player.z + Math.sin(a) * 9,
      baseHp * w.hpMul * diff.hpMul,
      w.size
    );
    if (!e) return;
    e.dmg = Math.round(e.dmg * diff.dmgMul);
    e.spdRatio = w.speedRatio;
    e.bossName = w.name;
    e.archetype = w.archetype || 'finale';
    e.auraColor = w.auraColor || 0xff5a3c;
    e.bossPhase = 1;
    e.summonT = 2.2;
    e.volleyT = 3.0;
    e.chargeT = BOSS.chargeEvery;
    e.shockT = 2.8;
    e.fissureT = 3.2;
    e.coreT = 5.5;
    e.bhDone = false;
    e.charging = 0;
    e.chargeWarn = 0;
    e.chargePending = false;
    e.chargeAng = 0;
    e.speedMul = 1;
    this.boss = e;
    this.pulseEnv(0.32, 0x24081e, 0.75, 0.55);
    this.hud.toast(t(w.name) + t(' 登场！'));
    this.audio.play('boss');
    // 音乐切到 boss 层（暗色低频脉冲 + 三全音持续音），并压一下 BGM 让轰鸣听得见
    this.audio.setMood('boss');
    this.audio.duck(0.55, 1.5);
    this.fx.addShake(0.9);
    this.fx.addHitstop(0.12);
    this.audio.play('nova');
    Platform.vibrate(140, true);
    this.hud.dirty = true;
  }

  _updateBoss(dt) {
    const b = this.boss;
    if (!b) return;
    if (!b.alive) { this.boss = null; return; }

    if (b.stun > 0) {
      b.chargePending = false;
      b.charging = 0;
      b.chargeWarn = 0;
      b.speedMul = 0;
      return;
    }

    const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    const dmgMul = diff.dmgMul;
    const ratio = b.hp / b.maxHp;
    const ph = ratio <= BOSS.phase3 ? 3 : ratio <= BOSS.phase2 ? 2 : 1;
    if (ph !== b.bossPhase) {
      b.bossPhase = ph;
      this.hud.toast(ph === 2 ? 'BOSS 狂暴 · 弹幕开始' : 'BOSS 濒死 · 全力冲撞');
      this.fx.addShake(0.6);
      this.pulseEnv(0.38, 0x2a0616, 0.75, 0.55);
      this.hazards.ring(b.x, b.z, BOSS.volleyCount + 6, BOSS.bulletSpeed, Math.round(BOSS.bulletDmg * dmgMul), rand(0, 1));
      this.hud.dirty = true;
    }

    // 掉队追赶：离玩家太远时提速，保证 BOSS 始终在战场里而不是被放风筝
    const bd = Math.hypot(b.x - this.player.x, b.z - this.player.z);
    const catchUp = bd > 13 ? 1.75 : bd > 9 ? 1.3 : 1;

    // 冲撞蓄力预警结束 → 启动锁定方向冲撞
    if (b.chargePending && b.chargeWarn <= 0) {
      b.chargePending = false;
      b.charging = BOSS.chargeTime;
      this.fx.addShake(0.35);
      this.hud.toast('BOSS 冲撞！');
    }

    if (b.chargePending && b.chargeWarn > 0) {
      b.speedMul = 0.15;
    } else if (b.charging > 0) {
      b.charging -= dt;
      b.speedMul = 0.0001; // 禁止朝玩家微调拐弯，按锁定方向直冲
      const chargeSpd = this.player.speed * (b.spdRatio || 0.62) * BOSS.chargeSpeedMul * 1.15;
      b.x += Math.cos(b.chargeAng) * chargeSpd * dt;
      b.z += Math.sin(b.chargeAng) * chargeSpd * dt;
      this.fx.trail(b.x + rand(-0.35, 0.35), 0.9, b.z + rand(-0.35, 0.35), 0xff3b5c, 0.26, 1.25);
      if (this.scenery) this.scenery.damageArea(b.x, b.z, b.radius + 0.9, this.fx, this.pickups, this.player, this.audio);
    } else {
      b.speedMul = (ph === 3 ? 1.35 : ph === 2 ? 1.15 : 1) * catchUp;
    }

    // 召唤
    b.summonT -= dt;
    if (b.summonT <= 0) {
      b.summonT = BOSS.summonEvery / (ph === 3 ? 1.6 : ph === 2 ? 1.25 : 1);
      const n = BOSS.summonCount + (ph - 1) * 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(0, 0.4);
        const r = 2.6 + rand(0, 1.2);
        const m = this.enemies.spawn(
          Math.random() < 0.35 ? 'runner' : 'chaser',
          b.x + Math.cos(a) * r, b.z + Math.sin(a) * r, this._hpScale() * diff.hpMul
        );
        if (m) m.dmg = Math.round(m.dmg * dmgMul);
      }
      this.fx.burst(b.x, 1.2, b.z, 0x9a5cff, 18, 8, 9);
    }

    // 环形 + 瞄准弹幕（二阶段起）
    if (ph >= 2) {
      b.volleyT -= dt;
      if (b.volleyT <= 0) {
        b.volleyT = BOSS.volleyEvery / (ph === 3 ? 1.5 : 1);
        const bDmg = Math.round(BOSS.bulletDmg * dmgMul);
        this.hazards.ring(b.x, b.z, BOSS.volleyCount + (ph === 3 ? 6 : 0),
          BOSS.bulletSpeed, bDmg, rand(0, 1));
        this.hazards.fan(b.x, b.z, this.player.x, this.player.z, 5, 0.7,
          BOSS.bulletSpeed * 1.15, bDmg);
        this.audio.play('bolt');
      }
    }

    // 冲撞（三阶段：先 0.65s 蓄力预警，再冲撞）
    if (ph === 3 && !b.chargePending && b.charging <= 0) {
      b.chargeT -= dt;
      if (b.chargeT <= 0) {
        b.chargeT = BOSS.chargeEvery;
        b.chargeAng = Math.atan2(this.player.z - b.z, this.player.x - b.x);
        b.chargeWarn = 0.65;
        b.chargePending = true;
        b.speedMul = 0.15;
        this.hazards.warnLine(b.x, b.z, b.chargeAng, 16, b.radius * 2.2, 0.65);
        this.hud.toast('BOSS 蓄力冲撞！');
      }
    }

    // 原型特色招式：扩张震地环 / 裂地连爆 / 可斩断烈焰魔核 / 25% 血引力黑洞
    const arch = b.archetype || 'finale';
    if (arch === 'vanguard' || arch === 'abyss' || arch === 'finale') {
      b.shockT -= dt;
      if (b.shockT <= 0) {
        b.shockT = BOSS.shockEvery / (ph === 3 ? 1.25 : 1);
        this.hazards.shockwave(b.x, b.z, BOSS.shockMaxR, BOSS.shockSpeed, Math.round(BOSS.shockDmg * dmgMul), b.auraColor || 0xff6a2a);
        this.fx.addShake(0.45);
        this.audio.play('slam');
        this.hud.toast('BOSS 震地冲击波！', 1.0);
      }
    }
    if (arch === 'fury' || arch === 'finale') {
      b.fissureT -= dt;
      if (b.fissureT <= 0) {
        b.fissureT = BOSS.fissureEvery / (ph === 3 ? 1.25 : 1);
        const ang = Math.atan2(this.player.z - b.z, this.player.x - b.x);
        this.hazards.fissureLine(b.x, b.z, ang, BOSS.fissureCount, BOSS.fissureStep, BOSS.fissureR, 0.55, 0.14, Math.round(BOSS.fissureDmg * dmgMul));
        this.hud.toast('BOSS 释放裂地冲击！', 1.0);
      }
    }
    if (ph >= 2 || arch === 'abyss' || arch === 'finale') {
      b.coreT -= dt;
      if (b.coreT <= 0 && this.hazards.getActiveCores().length === 0) {
        b.coreT = BOSS.coreEvery;
        const coreHp = Math.max(80, Math.round(b.maxHp * BOSS.coreHpPct));
        this.hazards.solarCore(b.x, b.z, b, coreHp, BOSS.coreSpeed, BOSS.coreR, Math.round(BOSS.coreDmg * dmgMul), BOSS.coreBlastR);
        this.pulseEnv(0.32, 0x261404, 0.55, 0.45);
        this.audio.play('nova');
        this.hud.toast('BOSS 召唤烈焰魔核！闪现可斩断', 1.4);
      }
    }
    if ((arch === 'abyss' || arch === 'finale') && !b.bhDone && ratio <= BOSS.blackHoleAt) {
      b.bhDone = true;
      const bx = b.x + (this.player.x - b.x) * 0.45;
      const bz = b.z + (this.player.z - b.z) * 0.45;
      this.hazards.blackHole(bx, bz, BOSS.blackHolePullR, BOSS.blackHolePull, BOSS.blackHoleDur, BOSS.blackHoleBlastR, Math.round(BOSS.blackHoleDmg * dmgMul));
      this.pulseEnv(0.55, 0x18042a, BOSS.blackHoleDur, 0.75);
      this.audio.play('blackhole');
      this.hud.toast('BOSS 释放引力黑洞！', 1.6);
    }
  }

  _spawnEliteWave() {
    const n = DIRECTOR.eliteWaveCount;
    const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(0, 1);
      const dist = 15;
      const e = this.enemies.spawn(
        'elite',
        this.player.x + Math.cos(a) * dist,
        this.player.z + Math.sin(a) * dist,
        this._hpScale() * 1.35 * diff.hpMul,
        1
      );
      if (e) e.dmg = Math.round(e.dmg * diff.dmgMul);
    }
    this.hud.toast('精英怪来袭');
    this.fx.addShake(0.45);
  }

  // ---------------- 死亡 / 通关 --------------
  _die() {
    this.state = 'dying';
    this.dyingT = 0.9;
    this.stats.time = this.time;
    this.joy.active = false;
    this.fx.addShake(1.2);
    this.fx.burst(this.player.x, 1, this.player.z, 0xff3355, 40, 14, 10);
    this.audio.play('hurt');
    Platform.vibrate(120, true);
  }

  _showDead() {
    this.state = 'dead';
    this.audio.play('death');
    this.audio.stopBGM();
    Platform.gameplayStop();
    Platform.commercialBreak(); // 死亡结算插屏（海外门户）
    this._saveBest();
    this._settleRun(false);
    this.hud.dirty = true;
  }

  _win() {
    this.state = 'win';
    this.audio.stopBGM();
    this.audio.play('levelup');
    Platform.gameplayStop();
    this.stats.time = this.time;
    this.joy.active = false;
    this._saveBest();
    this._settleRun(true);
    this.hud.dirty = true;
    this.audio.play('levelup');
  }

  /** 通关后继续无尽模式：回 40% 血 + 2s 无敌，怪海与 BOSS 持续升级 */
  _continueEndless() {
    this.audio.resume();
    this.endless = true;
    this.nextEndlessBoss = this.time + 65;
    this.runDoubled = false;
    this.player.dead = false;
    this.player.heal(this.player.maxHp * 0.4);
    this.player.invuln = 2.0;
    this.state = 'playing';
    Platform.gameplayStart();
    this.audio.startBGM();
    this.fx.ring(this.player.x, 0.25, this.player.z, 0xffd24a, 0.6, 14, 0.6);
    this.hud.dirty = true;
    this.hud.toast('无尽模式开启 · 怪海升级！');
  }

  /** 一局结束只结算一次：发放晶核并推进每日任务（复活不结束本局，不重复发） */
  _settleRun(win) {
    const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    const run = {
      kills: this.stats.kills, time: this.stats.time, bosses: this.runBosses,
      level: this.level, maxCombo: this.stats.maxCombo, win,
      bossRush: this.mode === 'bossrush',
      coreMul: diff.coreMul,
    };
    // 复活后再次结束：只补发差额（runSnap 为上次结算快照）
    this.runAward = this.meta.settle(run, this.runSnap);
    this.runSnap = run;
    this.hud.dirty = true;
  }

  /** 结算页：看广告翻倍本局晶核（每局一次） */
  async _tryDouble() {
    if (!Platform.adsAvailable()) return;
    const a = this.runAward;
    const extra = a ? a.total - (this.runDoubledAmt || 0) : 0;
    if (!a || extra <= 0 || this.runDoubled) return;
    this.hud.toast('拉取广告中…');
    const ok = await Platform.showRewarded();
    if (ok) {
      this.runDoubled = true;
      this.runDoubledAmt = a.total;
      this.meta.addCores(extra);
      this.hud.toast('+' + extra + ' ' + t('晶核') + ' · ' + t('翻倍成功'));
    } else {
      if (Platform.isMini && !ADS.rewardedUnitId) this.hud.toast('广告位未配置');
      else if (!Platform.adsAvailable()) this.hud.toast('当前暂未开放广告');
      else this.hud.toast('未看完广告，无法翻倍');
    }
    this.hud.dirty = true;
  }

  _claimDaily(i) {
    const got = this.meta.claimDaily(i);
    if (got > 0) { this.audio.play('chest'); this.hud.toast('+' + got + ' ' + t('晶核')); }
    this.hud.dirty = true;
  }

  _buyUpgrade(key) {
    const r = this.meta.buy(key);
    if (r === 'ok') { this.audio.play('chest'); this.hud.toast('强化成功'); }
    else if (r === 'poor') this.hud.toast('晶核不足');
    else this.hud.toast('已满级');
    this.hud.dirty = true;
  }

  _saveBest() {
    const prev = this.best || { time: 0, kills: 0, byDiff: {}, bossRush: {} };
    const byDiff = Object.assign({}, prev.byDiff || {});
    const bossRush = Object.assign({}, prev.bossRush || {});
    let changed = false;
    let time = prev.time || 0;
    let kills = prev.kills || 0;

    if (this.stats.time > time || this.stats.kills > kills) {
      time = Math.max(time, this.stats.time);
      kills = Math.max(kills, this.stats.kills);
      changed = true;
    }

    const dk = this.difficulty || 'normal';
    if (this.mode !== 'bossrush') {
      const db = byDiff[dk];
      if (!db || this.stats.time > (db.time || 0) || this.stats.kills > (db.kills || 0)) {
        byDiff[dk] = {
          time: Math.max(db ? (db.time || 0) : 0, this.stats.time),
          kills: Math.max(db ? (db.kills || 0) : 0, this.stats.kills),
        };
        changed = true;
      }
    } else if (this.state === 'win') {
      const cur = bossRush[dk];
      if (!cur || this.stats.time < cur) {
        bossRush[dk] = this.stats.time;
        this.newRecord = true;
        changed = true;
      }
    }

    if (changed) {
      this.best = { time, kills, byDiff, bossRush };
      Platform.save(SAVE_KEY, this.best);
    }
  }

  async _tryRevive() {
    if (!Platform.adsAvailable() || this.reviveLeft <= 0) return;
    this.hud.toast('拉取广告中…');
    const ok = await Platform.showRewarded();
    if (ok) {
      this.reviveLeft--;
      this.runDoubled = false; // 复活后续打的差额仍可再翻倍
      this.player.dead = false;
      this.player.hp = Math.max(40, Math.floor(this.player.maxHp * 0.6));
      this.player.invuln = 2.2;
      // 清场：把玩家周围的怪全部抹掉，给一个喘息窗口
      const list = this.enemies.list;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e.alive) continue;
        const d = Math.hypot(e.x - this.player.x, e.z - this.player.z);
        if (d < 8) {
          this.enemies.damage(e, e.hp + 1, e.x, e.z);
        }
      }
      this.fx.burst(this.player.x, 1, this.player.z, 0x66ffcc, 36, 12, 8);
      this.state = 'playing';
      Platform.gameplayStart();
      this.audio.play('revive');
      this.audio.startBGM();
      this.hud.dirty = true;
      this.hud.toast('复活成功 · 2 秒无敌');
    } else {
      if (Platform.isMini && !ADS.rewardedUnitId) this.hud.toast('广告位未配置');
      else if (!Platform.adsAvailable()) this.hud.toast('当前暂未开放广告');
      else this.hud.toast('未看完广告，无法复活');
    }
  }

  // ---------------- 每帧 --------------
  update(rawDt) {
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - rawDt * 3.8);
    const hit = this.fx.hitstop > 0;
    let dt = hit ? rawDt * 0.06 : rawDt;

    if (this.state === 'dying') {
      dt = rawDt * 0.22;
      this.dyingT -= rawDt;
      if (this.dyingT <= 0) { this._showDead(); return; }
    }

    this.tick += rawDt;
    this.dmgCd = Math.max(0, this.dmgCd - rawDt);

    if (this.state === 'ready' || this.state === 'shop') {
      this.player.update(rawDt, 0, 0);
      this.player.group.rotation.y = 0;
      this.fx.update(rawDt, rawDt);
      this._syncGround();
      this._updateCamera(1, rawDt);
      return;
    }

    if (this.state === 'paused') {
      this._syncGround();
      this._updateCamera(0.2, rawDt);
      return;
    }

    if (this.state === 'dead' || this.state === 'win' || this.state === 'levelup') {
      this.fx.update(rawDt * 0.15, rawDt);
      this._syncGround();
      this._updateCamera(0.4, rawDt);
      return;
    }

    if (this.state === 'playing' || this.state === 'dying') {
      const { ix, iz } = this._inputDir();

      // 开局 40s 整体节奏 78%→100%：主角与怪同步缩放，领先幅度不变、不破坏割草自清理
      this.player.tempo = 0.68 + 0.32 * Math.min(1, this.time / 50);
      if (!this.player.dead) this.player.update(dt, ix, iz);
      if (this.player.dashT > 0) {
        this.fx.trail(this.player.x, 0.75, this.player.z, 0x4de2ff, 0.22, 0.9);
        this.fx.trail(this.player.x + rand(-0.2, 0.2), 0.45, this.player.z + rand(-0.2, 0.2), 0xffffff, 0.16, 0.5);
      }

      this.enemies.update(dt, this.player);
      this.weapons.update(dt, this.player);
      this.pickups.update(dt, this.player, this);
      this.hazards.update(dt, this.player, () => this._onPlayerHit(), {
        onPerfectDash: (hx, hz) => this._onPerfectDash(hx, hz),
        onCoreBroken: (core, method) => this._onCoreBroken(core, method),
        onCoreHitBoss: (core) => this._onCoreHitBoss(core),
        fx: this.fx,
        scenery: this.scenery,
        enemies: this.enemies,
        pickups: this.pickups,
        audio: this.audio,
      });
      this._updateBoss(dt);

      // 骷髅萨满：周期召唤小怪（优先清掉它们，否则怪海会滚雪球）
      this.shamanT -= dt;
      if (this.shamanT <= 0) {
        this.shamanT = 6;
        const list = this.enemies.list;
        const n0 = list.length;
        const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
        let summoned = 0;
        for (let i = 0; i < n0 && summoned < 24; i++) {
          const e = list[i];
          if (!e.alive || !e.cfg.summon) continue;
          for (let k = 0; k < 3; k++) {
            const a = rand(0, Math.PI * 2);
            const m = this.enemies.spawn('chaser', e.x + Math.cos(a) * 1.8, e.z + Math.sin(a) * 1.8, this._hpScale() * diff.hpMul);
            if (m) m.dmg = Math.round(m.dmg * diff.dmgMul);
            summoned++;
          }
          this.fx.burst(e.x, 1, e.z, 0x7cff6a, 8, 5, 7);
        }
      }

      // 玩家与敌接触
      if (!this.player.dead) {
        const near = this.enemies.grid.query(this.player.x, this.player.z, 2.2);
        for (let i = 0; i < near.length; i++) {
          const e = near[i];
          if (!e.alive) continue;
          const dx = e.x - this.player.x;
          const dz = e.z - this.player.z;
          const rr2 = e.radius + PLAYER.radius;
          if (dx * dx + dz * dz < rr2 * rr2) {
            if (this.player.dashT > 0) {
              this._onPerfectDash(e.x, e.z);
              continue;
            }
            // 开局 40s 接触伤害渐变（55%→100%），前期更从容但不破坏割草自清理
            const early = 0.5 + 0.5 * Math.min(1, this.time / 80);
            if (this.player.hurt(e.dmg * early)) {
              this._onPlayerHit();
              const d = Math.hypot(dx, dz) || 1;
              e.kx += (dx / d) * 8;
              e.kz += (dz / d) * 8;
              if (this.player.dead) break;
            }
          }
        }
      }

      if (this.state === 'playing') this._director(dt);

      this.stats.comboTime -= dt;
      if (this.stats.comboTime <= 0) this.stats.combo = 0;

      // 低血量提示
      if (this.player.hp / this.player.maxHp < 0.3 && this.state === 'playing' && this.tick % 1 < dt) {
        const near = this.enemies.list.length;
        this.hud.dirty = true;
      }

      this.fx.update(dt, rawDt);
      this.scenery.update(rawDt, this.player);
      this._syncGround();
      this._updateCamera(1, rawDt);
    }
  }

  _syncGround() {
    if (!this.groundGroup) return;
    const c = this.gridCell;
    this.groundGroup.position.set(
      Math.round(this.player.x / c) * c,
      0,
      Math.round(this.player.z / c) * c
    );
  }

  _updateCamera(k, dt = 1 / 60) {
    const p = this.player;
    const shake = this.fx.shake * 0.55;
    const sx = shake > 0 ? rand(-shake, shake) : 0;
    const sz = shake > 0 ? rand(-shake, shake) : 0;

    // 环境光影压暗与色温衰减
    if (this._envDur > 0) {
      this._envDur = Math.max(0, this._envDur - dt);
    } else {
      const dec = Math.exp(-dt * 3.8);
      this._envDim *= dec;
      this._envTintAmt *= dec;
      this._envBloomBoost *= dec;
      if (this._envDim < 0.004) this._envDim = 0;
      if (this._envTintAmt < 0.004) this._envTintAmt = 0;
      if (this._envBloomBoost < 0.004) this._envBloomBoost = 0;
    }
    if (this.groundMat) {
      this.groundMat.color.copy(this._groundBaseColor).multiplyScalar(1 - this._envDim);
    }

    // 锁俯仰角动态景深拉远（黑洞 / BOSS / 暴走时扩大视野）
    const isMenu = this.state === 'ready' || this.state === 'shop';
    let wantLift = 0;
    if (!isMenu) {
      if (this.hazards && this.hazards.hasActiveBlackHole && this.hazards.hasActiveBlackHole()) wantLift = 3.8;
      else if (this.boss && this.boss.alive) wantLift = 2.6;
      else if (this.frenzy > 0) wantLift = 1.8;
    }
    this._camCurLift += (wantLift - this._camCurLift) * Math.min(1, dt * 3.2);
    const lift = isMenu ? 0 : this._camCurLift;
    const back = CAMERA.back + lift * (CAMERA.back / CAMERA.height);

    let focusX = p.x;
    let focusZ = p.z;
    if (this.state === 'playing' && this.boss && this.boss.alive) {
      const bdx = this.boss.x - p.x;
      const bdz = this.boss.z - p.z;
      const d = Math.hypot(bdx, bdz);
      if (d > 0.01) {
        const pull = Math.min(2.4, d * 0.12);
        focusX += (bdx / d) * pull;
        focusZ += (bdz / d) * pull;
      }
    }

    let targetX = focusX + sx;
    let targetZ = focusZ + back + sz;
    let y = CAMERA.height + lift;

    if (isMenu) {
      targetX = Math.sin(this.tick * 0.35) * 2.2;
      targetZ = Math.cos(this.tick * 0.35) * 2.6 + CAMERA.back;
      y = CAMERA.height + Math.sin(this.tick * 0.5) * 1.2;
    }

    const posAlpha = Math.min(1, 0.12 * Math.max(0.4, k));
    this.camera.position.x += (targetX - this.camera.position.x) * posAlpha;
    this.camera.position.z += (targetZ - this.camera.position.z) * posAlpha;
    this.camera.position.y += (y - this.camera.position.y) * Math.min(1, 0.12);
    const lookBack = isMenu ? CAMERA.back : this.camera.position.y * (CAMERA.back / CAMERA.height);
    this.camera.lookAt(this.camera.position.x, 0, this.camera.position.z - lookBack);

    if (!isMenu && Math.abs(this._camCurLift - this._lastRingLift) > 0.6) {
      this._lastRingLift = this._camCurLift;
      this._recalcSpawnRing();
    }

    // 暴走 / 技能联动雾色（章节雾色由 _applyTheme 换，这里做平滑跟随）
    const baseFog = this.frenzy > 0 ? this._fogFrenzy : this._fogTarget;
    this._tmpFog.copy(baseFog);
    if (this._envTintAmt > 0) this._tmpFog.lerp(this._envTint, this._envTintAmt);
    this.scene.fog.color.lerp(this._tmpFog, this.frenzy > 0 ? 0.08 : 0.10);
    this.scene.background.copy(this.scene.fog.color);
    this.renderer.setClearColor(this.scene.fog.color, 1);
    // 暴走 / 技能瞬时泛光增强
    if (this.post) {
      const bs = (this.frenzy > 0 ? this.bloomBase * 1.45 : this.bloomBase) + this._envBloomBoost;
      this.post.bloom.strength += (bs - this.post.bloom.strength) * 0.08;
    }
  }

  render() {
    if (this._ctxLost) return;
    if (this.post && this.post.enabled) {
      this.post.composer.render();
    } else {
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
    }
    this.renderer.clearDepth();
    this.renderer.render(this.hud.scene, this.hud.cam);
  }

  onResize() {
    if (Platform.isMini) return;
    Platform.resize();
    if (Platform.w <= 0 || Platform.h <= 0) return;
    this.renderer.setPixelRatio(Platform.dpr);
    this.renderer.setSize(Platform.w, Platform.h, false);
    this.camera.aspect = Platform.w / Platform.h;
    this.camera.updateProjectionMatrix();
    this._recalcSpawnRing();
    if (this.post) this.post.setSize(Platform.w, Platform.h, Platform.dpr);
    if (this.hud) this.hud.resize();
  }

  start() {
    let frames = 0;
    let ft = 0;
    const loop = (t) => {
      this._raf = requestAnimationFrame(loop);
      if (!this._last) this._last = t;
      const rawDt = Math.max(0, (t - this._last) / 1000);
      this._last = t;
      const dt = rawDt > 0.06 ? 0.06 : rawDt;
      if (rawDt < 1.0) {
        frames++;
        ft += rawDt;
        if (ft >= 0.5) {
          this._fps = Math.round(frames / ft);
          // 低端机保护：持续低于 16fps 达 5 秒则关闭泛光回退直渲
          if (this.post && this.post.enabled && this.state === 'playing') {
            this._lowFpsT = this._fps < 16 ? (this._lowFpsT || 0) + ft : 0;
            if (this._lowFpsT >= 5) { this.post.enabled = false; this.hud.toast('已自动切换流畅画质'); }
          }
          frames = 0; ft = 0;
        }
      }
      this.update(dt);
      this.hud.update(dt, this);
      this.render();
    };
    this._raf = requestAnimationFrame(loop);
  }
}
