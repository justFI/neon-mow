import * as THREE from '../vendor/three.min.js';
import { ENEMY_TYPES, DIRECTOR, CRIT } from './config.js';
import { Grid, clamp, rand, TAU } from './util.js';
import { glowTexture } from './fx.js';
import { makeSpriteMaterial, poseSprite } from './sprites.js';

// 敌人类型 → 立绘素材（tools/studio 预渲染）
const SPRITE_FOR = {
  chaser: 'demon-front',
  runner: 'bat-front',
  tank: 'golem-front',
  elite: 'golem-front',
  brute: 'brute-front',
  shaman: 'shaman-front',
  boss: 'boss-front',
};
const H_SCALE = { chaser: 2.4, runner: 3.5, tank: 2.4, elite: 2.4, brute: 2.4, shaman: 2.4, boss: 2.4 }; // 敌人 size → 立绘高度
const FLYING = { runner: 0.32 }; // 飞行单位离地高度

export class EnemyManager {
  // 同屏动态上限，由 Game 的波次导演每帧写入
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.list = [];
    this.grid = new Grid(2.0);
    this.dummy = new THREE.Object3D();
    this._c = new THREE.Color();
    this._white = new THREE.Color(2.6, 2.6, 2.6); // HDR 白：受击时实例色>1 直接过曝成白
    this.cap = DIRECTOR.concurrentCap;
    this.meshes = {};
    this._warnColor = new THREE.Color(2.0, 0.52, 0.35);
    this._vulnColor = new THREE.Color(1.75, 0.95, 2.0);
    this._build();

    // 合批接地阴影层
    const sc = document.createElement('canvas');
    sc.width = 64; sc.height = 64;
    const sg = sc.getContext('2d');
    const rg = sg.createRadialGradient(32, 32, 2, 32, 32, 31);
    rg.addColorStop(0, 'rgba(4,8,16,0.46)');
    rg.addColorStop(1, 'rgba(4,8,16,0)');
    sg.fillStyle = rg;
    sg.fillRect(0, 0, 64, 64);
    const shadowTex = new THREE.CanvasTexture(sc);
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex, transparent: true, depthWrite: false,
    });
    this.shadowCap = DIRECTOR.concurrentCap * 2;
    this.shadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, this.shadowCap);
    this.shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.renderOrder = 1;
    this.shadowMesh.count = 0;
    this.scene.add(this.shadowMesh);

    this.eliteGlow = [];
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffc400, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4,
      }));
      s.scale.set(2.9, 2.9, 1);
      s.visible = false;
      s.renderOrder = 2;
      this.scene.add(s);
      this.eliteGlow.push(s);
    }
  }

  _build() {
    for (const key of Object.keys(ENEMY_TYPES)) {
      const t = ENEMY_TYPES[key];
      // 2D 立绘 + InstancedMesh：单类型一次 drawcall，保留 instanceColor 受击闪白
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = makeSpriteMaterial(SPRITE_FOR[key]);
      const mesh = new THREE.InstancedMesh(geo, mat, t.cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.castShadow = false;
      this.scene.add(mesh);
      const lift = key === 'boss' ? 1.35 : 1; // BOSS 提亮，在草地上更跳
      const base = key === 'elite' ? new THREE.Color(1.22, 1.08, 0.72) : new THREE.Color(lift, lift, lift);
      this.meshes[key] = { mesh, cap: t.cap, n: 0, base };
    }
  }

  get count() { return this.list.length; }

  spawn(typeKey, x, z, hpScale = 1, sizeScale = 1) {
    const t = ENEMY_TYPES[typeKey];
    const m = this.meshes[typeKey];
    if (!m) return null;
    let cnt = 0;
    for (let i = 0; i < this.list.length; i++) {
      if (this.list[i].type === typeKey) cnt++;
    }
    if (cnt >= m.cap) return null;
    // BOSS 优先登场：即使怪海已满也要挤进来
    if (this.list.length >= this.cap && !t.isBoss) return null;

    let sx = x, sz = z;
    // 出生点若贴着玩家，推远一点，避免贴身偷袭
    const p = this.game.player;
    const dx = sx - p.x, dz = sz - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 64) {
      const d = Math.sqrt(d2) || 1;
      sx = p.x + (dx / d) * 8;
      sz = p.z + (dz / d) * 8;
    }

    const maxHp = Math.round(t.hp * hpScale);
    const e = {
      type: typeKey,
      cfg: t,
      x: sx, z: sz,
      y: 0,
      maxHp, hp: maxHp,
      speed: t.speed,
      spdRatio: (t.speedRatio || 0.75) * rand(0.86, 1.12),
      sprintMul: rand(0.55, 0.95),
      radius: t.radius * sizeScale,
      size: t.size * sizeScale * rand(0.92, 1.1),
      dmg: t.dmg,
      xp: t.xp,
      alive: true,
      kx: 0, kz: 0,
      spin: Math.random() * TAU,
      spinSpd: t.spin * rand(0.7, 1.3) * (Math.random() < 0.5 ? 1 : -1),
      flash: 0,
      age: 0,
      phase: Math.random() * TAU,
      slow: 0,
      stun: 0,
      flipX: 1,
      flipTarget: 1,
      chargeWarn: 0,
      vulnT: 0,
      vulnMul: 1,
    };
    this.list.push(e);
    this.game.stats.spawned++;
    return e;
  }

  /** @returns {boolean} 是否击杀 */
  damage(e, amount, hitX = e.x, hitZ = e.z, critBonus = 0, forceSuperCrit = false) {
    if (!e.alive) return false;
    if (e.vulnT > 0) amount *= (e.vulnMul || 1.3);
    const crit = forceSuperCrit || (Math.random() < CRIT.chance + critBonus);
    const final = crit ? amount * CRIT.mul : amount;
    e.hp -= final;
    e.flash = 0.08;
    e._lastCrit = crit;
    e._lastDmg = final;
    e._lastSuper = !!(forceSuperCrit || (crit && final >= 350));
    if (crit) {
      const cy = e.y + e.size * 0.6;
      this.game.fx.flash(hitX, cy, hitZ, 0xfff2b0, 1.7, 0.18);
      this.game.fx.burst(hitX, cy, hitZ, 0xffd76a, 7, 7.5, 10);
      this.game.fx.addShake(0.05);
      this.game.fx.addHitstop(0.03);
    }
    if (e.hp <= 0) {
      this.kill(e);
      return true;
    }
    return false;
  }

  kill(e) {
    if (!e.alive) return;
    e.alive = false;

    const x = e.x, z = e.z, y = e.y + e.size * 0.6;
    const isBig = !!e.cfg.isElite;
    // 爆浆感：彩色碎屑 + 白色碎屑 + 地面冲击圈，一眼能看出"这片被清掉了"
    this.game.fx.burst(x, y, z, e.cfg.color, isBig ? 30 : 16, isBig ? 13 : 8.5, 13);
    this.game.fx.burst(x, y + 0.2, z, 0xffffff, isBig ? 10 : 4, 4.5, 9);
    this.game.fx.ring(x, 0.16, z, e.cfg.color, 0.22, isBig ? 3.4 : 1.2, isBig ? 0.34 : 0.26);

    this.game.onEnemyKilled(e);
  }

  /** 每帧：重建实例矩阵 */
  buildMatrix(dt) {
    const counts = {};
    for (const key of Object.keys(this.meshes)) counts[key] = 0;
    let shIdx = 0;

    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (!e.alive) continue;
      const m = this.meshes[e.type];
      const idx = counts[e.type];
      if (idx >= m.cap) continue;

      const flashPop = e.flash > 0 ? 1 + e.flash * 2.2 : 1;
      // 出生弹入（easeOutBack）
      let born = 1;
      if (e.age < 0.22) {
        const t = e.age / 0.22;
        born = Math.max(0.01, 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2));
      }
      const fly = FLYING[e.type] || 0;
      const bob = Math.sin(e.phase) * (fly > 0 ? 0.14 : 0.03);
      const roll = Math.sin(e.phase * 0.8) * 0.05; // 走路摇摆
      const h = e.size * (H_SCALE[e.type] || 2.4) * flashPop * born;
      const d = this.dummy;
      const fDraw = e.cfg.isBoss
        ? (e.flipTarget || 1)
        : (Math.abs(e.flipX) < 0.55 ? (e.flipX < 0 ? -0.55 : 0.55) : e.flipX);
      poseSprite(d, e.x, e.z, h, h, fDraw, fly + bob, roll);
      m.mesh.setMatrixAt(idx, d.matrix);

      // 接地阴影
      if (shIdx < this.shadowCap) {
        const flyMul = e.type === 'runner' ? 0.72 : 1;
        d.position.set(e.x, 0.025, e.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(e.size * 1.65 * born * flyMul, 1, e.size * 1.15 * born * flyMul);
        d.updateMatrix();
        this.shadowMesh.setMatrixAt(shIdx++, d.matrix);
      }

      // 受击闪白 + 冲撞蓄力预警 + 破防易伤：实例色插值
      this._c.copy(m.base);
      if (e.vulnT > 0) {
        this._c.lerp(this._vulnColor, 0.35 + 0.25 * Math.sin(e.age * 16));
      }
      if (e.chargeWarn > 0) {
        const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(e.age * 24));
        this._c.lerp(this._warnColor, pulse);
      }
      if (e.flash > 0) this._c.lerp(this._white, Math.min(1, e.flash * 12));
      m.mesh.setColorAt(idx, this._c);
      counts[e.type] = idx + 1;
    }

    let glowUsed = 0;
    for (const key of Object.keys(this.meshes)) {
      const m = this.meshes[key];
      m.n = counts[key];
      m.mesh.count = counts[key];
      if (counts[key] > 0) {
        m.mesh.instanceMatrix.needsUpdate = true;
        if (m.mesh.instanceColor) m.mesh.instanceColor.needsUpdate = true;
      }
    }
    this.shadowMesh.count = shIdx;
    if (shIdx > 0) this.shadowMesh.instanceMatrix.needsUpdate = true;

    // 精英 / BOSS 光环
    for (let i = 0; i < this.list.length && glowUsed < this.eliteGlow.length; i++) {
      const e = this.list[i];
      if (!e.alive || !e.cfg.isElite) continue;
      const s = this.eliteGlow[glowUsed++];
      s.visible = true;
      const pulse = 1 + Math.sin(e.phase * 1.5) * 0.08;
      const gs = e.cfg.isBoss ? 2.4 * e.size : 2.9;
      s.position.set(e.x, e.y + (e.cfg.isBoss ? 1.5 : 0.8), e.z);
      s.scale.set(gs * pulse, gs * pulse, 1);
      s.material.color.setHex(e.cfg.isBoss && e.auraColor ? (e.vulnT > 0 ? 0x6ff8ff : e.auraColor) : 0xffc400);
      s.material.opacity = 0.42 + Math.sin(e.phase * 1.5) * 0.08;
    }
    for (let i = glowUsed; i < this.eliteGlow.length; i++) this.eliteGlow[i].visible = false;
  }

  update(dt, player) {
    const pSpd = player.speed;
    const lvBoost = 1 + Math.min(0.12, this.game.level * 0.003);
    const grid = this.grid;
    grid.clear();
    const alive = [];

    // 1) 朝玩家移动
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (!e.alive) continue;

      e.age += dt;
      e.spin += e.spinSpd * dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.stun > 0) e.stun -= dt;
      if (e.vulnT > 0) e.vulnT = Math.max(0, e.vulnT - dt);
      if (e.chargeWarn > 0) e.chargeWarn = Math.max(0, e.chargeWarn - dt);
      // 伤害飘字合并窗口：0.16s 内同敌累计，窗口结束一次性跳出大数字
      if (e._dT > 0) {
        e._dT -= dt;
        if (e._dT <= 0 && e._dAcc > 0) {
          this.game.showDamage(e.x, e.y + e.size + 0.8, e.z, e._dAcc, '#ffffff', 0.95, false, null);
          e._dAcc = 0;
        }
      }

      const dx = player.x - e.x;
      const dz = player.z - e.z;
      const dist = Math.sqrt(dx * dx + dz * dz) || 1;
      if (dx < -0.55) e.flipTarget = -1;
      else if (dx > 0.55) e.flipTarget = 1;
      e.flipX += (e.flipTarget - e.flipX) * Math.min(1, dt * 18);

      // 掉队回收：离玩家太远的小怪直接回收，避免把同屏上限吃满、让视野变空。
      // 阈值必须大于出怪圈半径（出怪点已在画面外），否则刚出生的怪会被立刻回收
      if (dist > DIRECTOR.leash && !e.cfg.isBoss) { e.alive = false; continue; }

      // 速度挂在主角当前速度上：所有小怪都慢于主角（玩家永远能靠走位脱身）
      const earlyRamp = 0.35 + 0.65 * Math.min(1, this.game.time / 40);
      const rawRatio = e.spdRatio * lvBoost;
      const ratio = rawRatio > 1 ? 1 + (rawRatio - 1) * earlyRamp : rawRatio;
      // 远距离冲刺：出画点离主角较远，慢怪如果一直用追击速度会永远压不上来
      // （前面被"掉队回收"清掉、屏幕中间反而空）。所以刚进场时加速赶来，
      // 靠近到贴脸距离后回落到正常速度——看起来就是"一片怪冲过来然后压住你"。
      const sprint = 1 + clamp((dist - 14) / 14, 0, 1) * (e.sprintMul != null ? e.sprintMul : 0.75);
      let spd = pSpd * ratio * (e.speedMul || 1) * sprint;
      if (e.stun > 0) spd = 0;
      else if (e.slow > 0) { spd *= 0.45; e.slow -= dt; }
      // 走路/扇翅动画频率跟随实际速度，慢怪看起来就慢
      e.phase += dt * (1.8 + spd * 0.42);

      if (e.stun <= 0 && dist > 0.001) {
        e.x += (dx / dist) * spd * dt;
        e.z += (dz / dist) * spd * dt;
      }

      // 击退衰减
      e.x += e.kx * dt;
      e.z += e.kz * dt;
      const kd = e.cfg.isBoss ? 0.0004 : 0.02; // BOSS 抗击退
      e.kx *= Math.pow(kd, dt);
      e.kz *= Math.pow(kd, dt);

      grid.add(e);
      alive.push(e);
    }

    // 2) 简易分离，避免叠成一坨（视觉密度靠均匀铺开才好看）
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      const near = grid.query(a.x, a.z, 2.4);
      for (let j = 0; j < near.length; j++) {
        const b = near[j];
        if (b === a || b.alive === false) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const min = (a.radius + b.radius) * 0.92;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          const nx = dx / d, nz = dz / d;
          const aFixed = !!a.cfg.isBoss, bFixed = !!b.cfg.isBoss;
          if (!aFixed) { const k = bFixed ? 2 : 1; a.x -= nx * push * k; a.z -= nz * push * k; }
          if (!bFixed) { const k = aFixed ? 2 : 1; b.x += nx * push * k; b.z += nz * push * k; }
        }
      }
    }

    this.list = alive;
    this.buildMatrix(dt);
  }

  clear() {
    this.list.length = 0;
    for (const m of Object.values(this.meshes)) { m.mesh.count = 0; m.n = 0; }
    this.shadowMesh.count = 0;
    for (const s of this.eliteGlow) s.visible = false;
  }
}
