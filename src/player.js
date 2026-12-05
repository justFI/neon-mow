import * as THREE from '../vendor/three.min.js';
import { PLAYER, PASSIVES, DASH } from './config.js';
import { lerp, TAU } from './util.js';
import { makeSpriteMaterial, poseSprite, getTex, TILT_COS, TILT_SIN } from './sprites.js';
import { glowTexture } from './fx.js';
import { MAGE_ORB_AT } from './mage-anchors.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

const SPRITE_H = 2.5; // 立绘平面高度（世界单位），角色本体约占 74%

// 八方向：5 张立绘 + 左右镜像。施法帧与移动帧一一对应，攻击时只换姿态、不改朝向
const DIR_FRAMES = ['mage-front', 'mage-frontside', 'mage-side', 'mage-backside', 'mage-back'];
const CAST_FRAME = {
  'mage-front': 'mage-cast-front',
  'mage-frontside': 'mage-cast-frontside',
  'mage-side': 'mage-cast-side',
  'mage-backside': 'mage-cast-backside',
  'mage-back': 'mage-cast-back',
};

// 杖头宝石在五张施法立绘里的位置，由 tools/gen-mage8.mjs 用相机投影自动导出
// 换算到局部世界坐标：x = x * w / SPRITE_H，y = u * cos(tilt)，z = u * sin(tilt)
const ORB_AT = MAGE_ORB_AT;

// 法术颜色：每把武器一个色，杖头充能球跟着变
const CAST_COLOR = { pulse: 0x22ccff, bolt: 0x9a6bff, nova: 0xff45bb, meteor: 0xff6e3a, gaze: 0xc46bff };

/**
 * 主角：Q 版小法师（three.js 离线预渲染的 2D 立绘）
 * 结构 = 地面层（软投影 + 双环 + 旋转弧段） + 立绘平面（朝向/呼吸/受击）
 * 立绘来源：tools/studio 的 buildMage()
 */
export class Player {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    // ---------- 地面层 ----------
    this.ground = new THREE.Group();
    this.group.add(this.ground);

    // 软投影
    const sc = document.createElement('canvas');
    sc.width = 64; sc.height = 64;
    const sg = sc.getContext('2d');
    const rg = sg.createRadialGradient(32, 32, 4, 32, 32, 30);
    rg.addColorStop(0, 'rgba(0,0,0,0.5)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = rg;
    sg.fillRect(0, 0, 64, 64);
    const shadowTex = new THREE.CanvasTexture(sc);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 2.2),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    this.ground.add(shadow);

    // 双环 + 两段旋转弧
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x6fe8ff, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.03, 6, 48), this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    this.ground.add(ring);
    this.ring = ring;

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.014, 6, 48),
      new THREE.MeshBasicMaterial({
        color: 0x2f9fd8, transparent: true, opacity: 0.45,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.05;
    this.ground.add(ring2);

    this.arcs = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.045, 6, 24, 1.5), this.ringMat);
      arc.rotation.x = -Math.PI / 2;
      arc.rotation.z = i * Math.PI;
      this.arcs.add(arc);
    }
    this.arcs.position.y = 0.07;
    this.ground.add(this.arcs);

    // ---------- 立绘 ----------
    this.spriteMat = makeSpriteMaterial('mage-front');
    this.sprite = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.spriteMat);
    this.sprite.frustumCulled = false;
    this.group.add(this.sprite);
    this._dummy = new THREE.Object3D();
    this._texKey = 'mage-front';

    // 杖头充能球（运行时叠在立绘上，比烘死的球多了颜色与泛光）
    const orbMat = new THREE.SpriteMaterial({
      map: glowTexture(), color: 0x8df3ff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false,
    });
    this.castOrb = new THREE.Sprite(orbMat);
    this.castOrb.visible = false;
    this.castOrb.renderOrder = 3;
    this.group.add(this.castOrb);

    this.castCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xffffff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false,
    }));
    this.castCore.visible = false;
    this.castCore.renderOrder = 4;
    this.group.add(this.castCore);

    // 点光源：给身边的 3D 物件（子弹、宝箱、经验球）一点青色补光
    this.light = new THREE.PointLight(0x35c6ff, 2.2, 9, 2);
    this.light.position.y = 1.4;
    this.group.add(this.light);

    this.reset();
  }

  reset() {
    this.x = 0;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.facing = 0;
    this.dirIdx = 0;      // 当前朝向帧（带滞后，避免边界闪帧）
    this.flipX = 1;       // 连续镜像系数：1 朝右，-1 朝左
    this.runPhase = 0;    // 跑步相位
    this.runAmt = 0;      // 跑步幅度（0 站定 → 1 全速）
    this.bob = 0;
    this.spawnT = 0;
    this.hp = PLAYER.maxHp;
    this.maxHp = PLAYER.maxHp;
    this.invuln = 0;
    this.tempo = 1; // 开局整体节奏系数，由 game 每帧设置
    this.hurtFlash = 0;
    this.dead = false;

    // 攻击动作
    this.cast = 0;
    this.castDur = 0.22;
    this.castKind = 'pulse';        // 剩余动作时长
    this.aimA = 0;        // 出手方向（世界）
    this.castSpin = 0;

    // 主动闪避（多段充能）
    this.dashMaxCd = DASH.cd;
    this.dashMaxCharges = DASH.charges || 2;
    this.dashCharges = this.dashMaxCharges;
    this.dashRegen = 0;
    this.dashT = 0;
    this.dashDirX = 0;
    this.dashDirZ = 1;
    this.dashPerfectUsed = false;

    this.st = { dmgMul: 1, cdMul: 1, speedMul: 1, magnet: PLAYER.magnet };
    this.wp = { pulse: 0, orbit: 0, nova: 0, bolt: 0, meteor: 0, gaze: 0 };
    this.evolved = { pulse: false, orbit: false, nova: false, bolt: false, meteor: false, gaze: false };
    this.passive = { dmg: 0, rate: 0, speed: 0, hp: 0, magnet: 0 };

    this.group.position.set(0, 0, 0);
    this.group.rotation.y = 0; // 立绘必须正对相机，不能残留旋转
    this.ringMat.color.setHex(0x6fe8ff);
    this.spriteMat.color.setHex(0xffffff);
    this.sprite.visible = true;
  }

  get dashCd() {
    return this.dashCharges > 0 ? 0 : Math.max(0, this.dashMaxCd - this.dashRegen);
  }

  get speed() { return PLAYER.speed * this.st.speedMul * this.tempo; }

  weaponCount() {
    let n = 0;
    for (const k in this.wp) if (this.wp[k] > 0) n++;
    return n;
  }

  addMaxDashCharge() {
    const cap = DASH.maxChargesCap || 3;
    if (this.dashMaxCharges < cap) {
      this.dashMaxCharges++;
      this.dashCharges = Math.min(this.dashMaxCharges, this.dashCharges + 1);
    }
  }

  refundDash(frac = 0.5) {
    if (this.dashCharges >= this.dashMaxCharges) {
      this.dashRegen = 0;
      return;
    }
    this.dashRegen += frac * this.dashMaxCd;
    while (this.dashRegen >= this.dashMaxCd && this.dashCharges < this.dashMaxCharges) {
      this.dashRegen -= this.dashMaxCd;
      this.dashCharges++;
    }
    if (this.dashCharges >= this.dashMaxCharges) this.dashRegen = 0;
  }

  /** 主动闪避冲刺 */
  tryDash(ix = 0, iz = 0) {
    if (this.dead || this.dashCharges <= 0 || this.dashT > 0.04) return false;
    const ilen = Math.hypot(ix, iz);
    if (ilen > 0.05) {
      this.dashDirX = ix / ilen;
      this.dashDirZ = iz / ilen;
    } else {
      const vlen = Math.hypot(this.vx, this.vz);
      if (vlen > 0.3) {
        this.dashDirX = this.vx / vlen;
        this.dashDirZ = this.vz / vlen;
      } else {
        this.dashDirX = Math.sin(this.facing);
        this.dashDirZ = Math.cos(this.facing);
      }
    }
    this.dashCharges--;
    this.dashT = DASH.duration;
    this.dashPerfectUsed = false;
    this.invuln = Math.max(this.invuln, DASH.invuln);
    const spd = this.speed * DASH.speedMul;
    this.vx = this.dashDirX * spd;
    this.vz = this.dashDirZ * spd;
    return true;
  }

  /**
   * 触发一次攻击动作。kind: 'pulse' | 'bolt' | 'nova' | 'meteor' | 'gaze'
   * tx/tz 是瞄准点（世界坐标），用来决定前顶方向；新星不给方向（原地爆发）。
   */
  playCast(kind, tx, tz) {
    if (this.dead) return;
    if (tx !== undefined && tz !== undefined) {
      this.aimA = Math.atan2(tx - this.x, tz - this.z);
    }
    const dur = kind === 'nova' ? 0.52 : kind === 'meteor' ? 0.38 : kind === 'gaze' ? 0.34 : kind === 'bolt' ? 0.30 : 0.22;
    // 连射时不要每次都从"后仰"重来，从中段续上，避免 7Hz 抽动
    if (this.cast > 0 && this.castKind === kind && this.castDur > 0) {
      this.cast = Math.max(this.cast, dur * 0.34); // 至少还留着"前顶"的余势
    } else {
      this.cast = dur;
    }
    this.castDur = dur;
    this.castKind = kind;
    this.castSpin = 0;
  }

  /** 攻击动作曲线：0 蓄力后仰 → 1 前顶爆发 → 2 回弹 */
  _castPose() {
    const k = clamp01(1 - this.cast / this.castDur);
    const kind = this.castKind;
    const A = kind === 'nova' ? 1.0 : 1.0;
    let thrust = 0, hop = 0, sy = 1, wob = 0;
    // 前顶峰值 0.46：高频 pulse 下不会一枪一个趔趄，nova 仍然夸张
    if (k < 0.26) {
      const t = k / 0.26;
      const e = t * t;
      thrust = -0.10 * e;
      sy = 1 + 0.10 * e;
      hop = kind === 'nova' ? 0.46 * e : 0;
    } else if (k < 0.58) {
      const t = (k - 0.26) / 0.32;
      const e = 1 - Math.pow(1 - t, 3);
      thrust = (-0.10 + 0.56 * e) * A;
      sy = 1.10 - (kind === 'nova' ? 0.44 : 0.22) * e;
      hop = kind === 'nova' ? 0.46 * (1 - e * e) : 0;
      wob = kind === 'nova' ? 0.16 * (1 - e) : 0.08 * (1 - e);
    } else {
      const t = (k - 0.58) / 0.42;
      const e = 1 - Math.pow(1 - t, 2);
      thrust = 0.46 * (1 - e);
      sy = (kind === 'nova' ? 0.66 : 0.88) + (kind === 'nova' ? 0.34 : 0.12) * e;
      hop = 0;
      wob = 0.06 * (1 - e);
    }
    return { thrust, hop, sy, wob };
  }

  _setSprite(key) {
    if (this._texKey === key) return;
    const tex = getTex(key);
    if (!tex) return;
    this._texKey = key;
    this.spriteMat.map = tex;
    this.spriteMat.needsUpdate = true;
  }

  update(dt, ix, iz) {
    this.bob += dt * 3.6;
    this.spawnT = Math.min(1, this.spawnT + dt * 3);
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.dashCharges < this.dashMaxCharges) {
      this.dashRegen += dt;
      if (this.dashRegen >= this.dashMaxCd) {
        this.dashRegen -= this.dashMaxCd;
        this.dashCharges++;
        if (this.dashCharges >= this.dashMaxCharges) this.dashRegen = 0;
      }
    }

    // 移动：目标速度 + 指数加减速。起步约 70ms 到速、停步约 55ms 站稳，
    // 不再有"瞬间满速 / 松手急停"的木偶感；朝向跟真实速度走，转身不会比身体快半拍
    const spd = this.speed;
    const dashing = this.dashT > 0;
    if (dashing) {
      this.dashT = Math.max(0, this.dashT - dt);
      this.vx = this.dashDirX * spd * DASH.speedMul;
      this.vz = this.dashDirZ * spd * DASH.speedMul;
    } else {
      const len = Math.hypot(ix, iz);
      let tx = 0, tz = 0;
      if (len > 0.001) { tx = (ix / len) * spd; tz = (iz / len) * spd; }
      const ak = 1 - Math.exp(-dt * (len > 0.001 ? 15 : 19));
      this.vx += (tx - this.vx) * ak;
      this.vz += (tz - this.vz) * ak;
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.group.position.set(this.x, 0, this.z);

    const spdN = Math.hypot(this.vx, this.vz) / Math.max(0.01, spd);
    if (spdN > 0.06) {
      const target = Math.atan2(this.vx, this.vz);
      const diff = ((target - this.facing + Math.PI * 3) % TAU) - Math.PI;
      this.facing += diff * Math.min(1, dt * 16);
    }

    // 攻击动作推进
    if (this.cast > 0) this.cast = Math.max(0, this.cast - dt);

    // 朝向选帧：8 向（0=正面，4=背面），facing 先归一化到 [0, 2π)
    this.facing = ((this.facing % TAU) + TAU) % TAU;
    const a = Math.abs(((this.facing + Math.PI * 3) % TAU) - Math.PI);
    const sector = a / (Math.PI / 4);
    let idx = Math.max(0, Math.min(4, Math.round(sector)));
    // 选帧滞后：要越过原扇区中心 0.64 个扇区（约 58°）才换帧，边界附近不会来回闪
    if (idx !== this.dirIdx && Math.abs(sector - this.dirIdx) < 0.64) idx = this.dirIdx;
    this.dirIdx = idx;
    const base = DIR_FRAMES[idx];
    const flip = this.flipX;
    const castKey = this.cast > 0 ? CAST_FRAME[base] : null;
    this._setSprite(castKey || base);

    // 左右镜像用连续缩放过渡：经过 0 的那几帧就是"侧身"，比瞬间翻转自然
    const fTarget = this.facing > Math.PI ? -1 : 1;
    const fMax = dt * 17;
    this.flipX += Math.max(-fMax, Math.min(fMax, fTarget - this.flipX));

    // 出生弹入 + 呼吸 + 跑动起伏
    const sp = this.spawnT;
    const pop = sp < 1 ? 1 + 2.7 * Math.pow(sp - 1, 3) + 1.7 * Math.pow(sp - 1, 2) : 1;
    const breathe = 1 + Math.sin(this.bob * 1.6) * 0.02;
    // 跑步循环：相位随真实速度推进，幅度淡入淡出，停下时自然站定而不是定格在半空
    this.runAmt += (Math.min(1, spdN) - this.runAmt) * Math.min(1, dt * 10);
    const ra = this.runAmt;
    this.runPhase += dt * (7 + 6 * Math.min(1, spdN)) * (0.25 + 0.75 * ra);
    const stepSin = Math.sin(this.runPhase);
    const runBob = Math.abs(stepSin) * 0.15 * ra;
    const roll = stepSin * 0.055 * ra;
    const runSquash = 1 - Math.cos(this.runPhase * 2) * 0.035 * ra; // 落地轻压、腾起微拉

    // 攻击动作叠加到立绘上：前顶 / 起跳 / 压扁 / 侧倾
    let ox = 0, oz = 0, hop = 0, sy = 1, wob = 0;
    if (this.cast > 0) {
      const cp = this._castPose();
      sy = cp.sy;
      hop = cp.hop;
      wob = cp.wob;
      if (this.castKind !== 'nova') {
        ox = Math.sin(this.aimA) * cp.thrust;
        oz = Math.cos(this.aimA) * cp.thrust;
      } else {
        ox = Math.sin(this.aimA) * cp.thrust * 0.4;
        oz = Math.cos(this.aimA) * cp.thrust * 0.4;
      }
    }

    let wBase = SPRITE_H * pop * (1 + (1 - sy) * 0.34);
    let h = SPRITE_H * pop * breathe * sy * runSquash;
    if (dashing) { wBase *= 1.12; h *= 0.92; }
    poseSprite(this._dummy, ox, oz, h, wBase, flip, runBob + hop, roll + wob);
    this.sprite.matrix.copy(this._dummy.matrix);
    this.sprite.matrixAutoUpdate = false;

    // 杖头充能球：落在立绘的宝石位置，随动作蓄能与爆破
    if (castKey) {
      const at = ORB_AT[castKey] || ORB_AT['mage-cast-front'];
      const kk = clamp01(1 - this.cast / this.castDur);
      let size, alpha;
      if (kk < 0.26) {
        const t = kk / 0.26;
        size = 0.30 + 0.26 * t;
        alpha = 0.30 + 0.50 * t;
      } else {
        const t = Math.min(1, (kk - 0.26) / 0.62);
        size = 0.52 + 0.22 * Math.sin(Math.PI * Math.min(1, t * 1.8));
        alpha = 0.72 * (1 - t * t);
      }
      const scaleK = this.castKind === 'nova' ? 1.35 : 1;
      const sx = at[0] * flip * (wBase / SPRITE_H); // flip 是连续镜像系数，转身时宝石跟着一起收
      const su = at[1] * (h / SPRITE_H);
      const px = ox + sx, py = runBob + hop + su * TILT_COS, pz = oz + su * TILT_SIN;
      this.castOrb.position.set(px, py, pz);
      this.castOrb.scale.setScalar(size * scaleK);
      this.castOrb.material.color.setHex(CAST_COLOR[this.castKind] || 0x8df3ff);
      this.castOrb.material.opacity = alpha;
      this.castOrb.visible = alpha > 0.02;
      this.castCore.position.set(px, py, pz + 0.03);
      this.castCore.scale.setScalar(size * 0.30 * scaleK);
      this.castCore.material.opacity = Math.min(0.55, alpha * 0.75);
      this.castCore.visible = this.castOrb.visible;
    } else if (this.castOrb.visible) {
      this.castOrb.visible = false;
      this.castCore.visible = false;
    }

    // 地面环
    this.ring.rotation.z += dt * 2.2;
    this.ring.scale.setScalar(1 + Math.sin(this.bob * 1.2) * 0.05);
    this.arcs.rotation.y -= dt * 3.4;

    // 受击泛红 + 冲刺青亮 + 无敌闪烁
    this.spriteMat.color.setHex(this.hurtFlash > 0 ? 0xff7a7a : (dashing ? 0xa6f4ff : 0xffffff));
    this.sprite.visible = (this.invuln > 0 && !dashing) ? (Math.sin(this.bob * 18) > -0.55) : true;
    const casting = this.cast > 0 ? 1 - this.cast / this.castDur : 0;
    this.light.intensity = (this.invuln > 0 ? 1.4 + Math.sin(this.bob * 8) * 0.8 : 2.2)
      + (this.cast > 0 ? 1.3 * Math.sin(Math.PI * Math.min(1, casting * 1.6)) : 0);
    if (this.cast > 0) this.ring.scale.multiplyScalar(1 + 0.10 * Math.sin(Math.PI * casting));
    if (dashing) this.ring.scale.multiplyScalar(1.35);
  }

  hurt(dmg) {
    if (this.dead) return false;
    if (this.invuln > 0) return false;
    this.hp -= dmg;
    this.invuln = PLAYER.invuln;
    this.hurtFlash = 0.28;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
    }
    return true;
  }

  heal(v) {
    this.hp = Math.min(this.maxHp, this.hp + v);
  }

  // ---------------- 升级 ----------------
  applyPassive(id) {
    this.passive[id]++;
    const p = PASSIVES[id];
    switch (p.kind) {
      case 'dmg': this.st.dmgMul *= 1.18; break;
      case 'rate': this.st.cdMul *= 0.88; break;
      case 'speed':
        this.st.speedMul *= 1.09;
        if (this.passive.speed === PASSIVES.speed.max) {
          this.addMaxDashCharge();
          return 'dash_cap';
        }
        break;
      case 'hp':
        this.maxHp += 25;
        this.heal(25);
        break;
      case 'magnet': this.st.magnet += 1.2; break;
    }
    return null;
  }
}
