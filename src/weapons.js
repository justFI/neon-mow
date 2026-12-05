import * as THREE from '../vendor/three.min.js';
import { WEAPON_PULSE, WEAPON_ORBIT, WEAPON_NOVA, WEAPON_BOLT, WEAPON_METEOR, WEAPON_GAZE, WEAPON_INFO, CRIT } from './config.js';
import { TAU, rand, clamp } from './util.js';
import { glowTexture, streakTexture, bladeTexture, crescentTexture, ringTexture, cometTexture, runeTexture, scorchTexture, arcTexture, boltBodyTexture, shockRingTexture, crackTexture, slimArcTexture, eyeTexture } from './fx.js';
import { SPRITE_TILT } from './sprites.js';

const BULLET_CAP = 320;
const BOLT_SEG_CAP = 256;   // 主电弧 + 分叉
const ORBIT_CAP = 8;         // 刀身实例：8 把 ×（本体 + 3 层残影）
const ORBIT_GLOW_CAP = 16;
const NOVA_CAP = 5;
const METEOR_CAP = 10;
const ZONE_CAP = 12;
const GAZE_CAP = 4;
const ADD = THREE.AdditiveBlending;

// 霓虹武器统一材质：加法混合 + 不受色调映射压制，颜色允许 >1（HDR 直喂泛光）
function neonMat(opts = {}) {
  return new THREE.MeshBasicMaterial(Object.assign({
    transparent: true, blending: ADD, depthWrite: false, toneMapped: false,
  }, opts));
}

// 实心层：正常混合（在亮草地上也能立住轮廓），外发光交给上面的加法层
function solidMat(opts = {}) {
  return new THREE.MeshBasicMaterial(Object.assign({
    transparent: true, blending: THREE.NormalBlending, depthWrite: false, toneMapped: false,
  }, opts));
}

// 刀光带几何：XZ 平面上的扇形环带，u 沿角度（0 在刀刃处最亮）、v 沿半径收边
function makeArcTrailGeometry(segs = 22, span = 0.66, r0 = 0.82, r1 = 1.16) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = -span * t;
    const ca = Math.cos(a), sa = Math.sin(a);
    pos.push(ca * r0, 0, sa * r0, ca * r1, 0, sa * r1);
    uv.push(t, 0, t, 1);
    if (i < segs) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class WeaponSystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.timers = { pulse: 0, orbit: 0, nova: 0, bolt: 0, meteor: 0, gaze: 0 };
    this.orbitAngle = 0;
    this.boltCycle = 0;
    this.shrineT = 4.2;
    this.shrineSlashLeft = 0;
    this.shrineSlashTick = 0;
    this._sigilIdx = 0;

    this._d = new THREE.Object3D();
    this._c = new THREE.Color();

    // =========================================================
    // 脉冲枪：能量弹本体 + 弹头环 + 头部光晕 + 地面拖尾 + 彗尾
    // =========================================================

    // 能量弹本体（俯视贴地）：蛋形亮核 + 内部环带 + 收细尾焰，替代原来的白色柱体
    const bodyGeo = new THREE.PlaneGeometry(1, 1);
    bodyGeo.rotateX(-Math.PI / 2);
    this.bulletBody = new THREE.InstancedMesh(
      bodyGeo,
      solidMat({ map: boltBodyTexture(), opacity: 0.9 }),
      BULLET_CAP
    );
    this.bulletBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletBody.frustumCulled = false;
    this.bulletBody.count = 0;
    this.bulletBody.renderOrder = 9;
    this.scene.add(this.bulletBody);

    // 弹头能量环：竖起来面向镜头的小圆环，绕着弹头，给"能量弹"一个 3D 结构
    const hRing = new THREE.TorusGeometry(0.13, 0.014, 3, 20);
    this.bulletRing = new THREE.InstancedMesh(
      hRing,
      neonMat({ color: 0xffffff, opacity: 0.5 }),
      BULLET_CAP
    );
    this.bulletRing.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletRing.frustumCulled = false;
    this.bulletRing.count = 0;
    this.bulletRing.renderOrder = 10;
    this.scene.add(this.bulletRing);

    // 头部光晕：贴相机朝向的方片
    this.bulletHead = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      neonMat({ map: glowTexture(), opacity: 0.55 }),
      BULLET_CAP
    );
    this.bulletHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletHead.frustumCulled = false;
    this.bulletHead.count = 0;
    this.bulletHead.renderOrder = 5;
    this.scene.add(this.bulletHead);

    // 地面拖尾光带：头在弹体位置，尾巴向后延伸
    const stGeo = new THREE.PlaneGeometry(1, 1);
    stGeo.rotateX(-Math.PI / 2);
    stGeo.translate(0, 0, -0.5);
    this.bulletStreak = new THREE.InstancedMesh(
      stGeo,
      neonMat({ map: streakTexture(), opacity: 0.4 }),
      BULLET_CAP
    );
    this.bulletStreak.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletStreak.frustumCulled = false;
    this.bulletStreak.count = 0;
    this.bulletStreak.renderOrder = 4;
    this.scene.add(this.bulletStreak);

    // 彗尾层：带收细尾迹的能量弹，叠在核心光束上，飞行时能看到"弹头→尾流"
    this.bulletComet = new THREE.InstancedMesh(
      stGeo.clone(),
      neonMat({ map: cometTexture(), opacity: 0.6 }),
      BULLET_CAP
    );
    this.bulletComet.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulletComet.frustumCulled = false;
    this.bulletComet.count = 0;
    this.bulletComet.renderOrder = 6;
    this.scene.add(this.bulletComet);

    this.bullets = [];
    for (let i = 0; i < BULLET_CAP; i++) {
      this.bullets.push({ active: false, evolved: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, dmg: 1, pierce: 0, hits: [], scale: 1, color: 0, trailT: 0 });
    }

    // =========================================================
    // 环绕刃：竖向光刃 + 三层残影 + 一圈收割环
    // =========================================================
    // 硬边刀身（带 3 层残影）
    this.orbitBlade = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      solidMat({ map: crescentTexture(), side: THREE.DoubleSide }),
      ORBIT_CAP * 4
    );
    this.orbitBlade.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbitBlade.frustumCulled = false;
    this.orbitBlade.count = 0;
    this.orbitBlade.renderOrder = 9;
    this.scene.add(this.orbitBlade);

    // 刀身外的柔光晕
    this.orbitGlow = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      neonMat({ map: bladeTexture(), opacity: 0.3, side: THREE.DoubleSide }),
      ORBIT_GLOW_CAP
    );
    this.orbitGlow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbitGlow.frustumCulled = false;
    this.orbitGlow.count = 0;
    this.orbitGlow.renderOrder = 6;
    this.scene.add(this.orbitGlow);

    // 刀光带：每把刃身后拖一段扇形光弧（角度方向衰减），比单纯残影更像"旋斩"
    this.orbitArc = new THREE.InstancedMesh(
      makeArcTrailGeometry(),
      neonMat({ map: slimArcTexture(), opacity: 0.5, side: THREE.DoubleSide }),
      8
    );
    this.orbitArc.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbitArc.frustumCulled = false;
    this.orbitArc.count = 0;
    this.orbitArc.renderOrder = 4;
    this.scene.add(this.orbitArc);

    // 符文环：刀阵脚下缓缓反转的法阵，给技能一个"领域"边界
    this.orbitCircle = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      neonMat({ map: runeTexture(), opacity: 0.3, side: THREE.DoubleSide })
    );
    this.orbitCircle.rotation.x = -Math.PI / 2;
    this.orbitCircle.position.y = 0.06;
    this.orbitCircle.visible = false;
    this.orbitCircle.renderOrder = 3;
    this.scene.add(this.orbitCircle);

    this.orbitRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.016, 4, 72),
      neonMat({ color: 0x9dff5c, opacity: 0.32 })
    );
    this.orbitRing.rotation.x = -Math.PI / 2;
    this.orbitRing.position.y = 0.1;
    this.orbitRing.visible = false;
    this.orbitRing.renderOrder = 3;
    this.scene.add(this.orbitRing);

    // =========================================================
    // 新星：外环带（贴图）+ 硬边白环 + 半球冲击罩
    // =========================================================
    this.novas = [];
    for (let i = 0; i < NOVA_CAP; i++) {
      const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), neonMat({ map: shockRingTexture(), color: 0xffffff, opacity: 0.9 }));
      band.rotation.x = -Math.PI / 2;
      band.position.y = 0.05;
      band.visible = false;
      band.renderOrder = 4;
      this.scene.add(band);

      const line = new THREE.Mesh(
        new THREE.RingGeometry(0.93, 1.0, 80),
        solidMat({ color: 0xffffff, side: THREE.DoubleSide })
      );
      line.rotation.x = -Math.PI / 2;
      line.position.y = 0.07;
      line.visible = false;
      line.renderOrder = 4;
      this.scene.add(line);

      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1, 22, 11, 0, TAU, 0, Math.PI / 2),
        neonMat({ color: 0xffffff, opacity: 0.22, side: THREE.DoubleSide })
      );
      dome.visible = false;
      dome.renderOrder = 3;
      this.scene.add(dome);

      // 法阵：爆心贴地扩张旋转的符文阵
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), neonMat({ map: runeTexture(), side: THREE.DoubleSide, opacity: 0.9 }));
      rune.rotation.x = -Math.PI / 2;
      rune.visible = false;
      rune.renderOrder = 3;
      this.scene.add(rune);

      // 内圈：比外圈早 0.08s 出发的第二道冲击波，形成双环层次
      const inner = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), neonMat({ map: shockRingTexture(), color: 0xffffff, opacity: 0.9 }));
      inner.rotation.x = -Math.PI / 2;
      inner.position.y = 0.055;
      inner.visible = false;
      inner.renderOrder = 5;
      this.scene.add(inner);

      // 裂纹：爆心向外炸开的放射状地裂，短促一闪后留下
      const crack = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: crackTexture(), transparent: true, depthWrite: false, toneMapped: false,
        blending: ADD, color: 0xffffff,
      }));
      crack.rotation.x = -Math.PI / 2;
      crack.position.y = 0.075;
      crack.visible = false;
      crack.renderOrder = 5;
      this.scene.add(crack);

      // 灼痕：冲击波散去后仍留在草地上的烧蚀圈
      const scorch = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: scorchTexture(), transparent: true, depthWrite: false, toneMapped: false,
      }));
      scorch.rotation.x = -Math.PI / 2;
      scorch.visible = false;
      scorch.renderOrder = 2;
      this.scene.add(scorch);

      this.novas.push({ band, inner, crack, line, dome, rune, scorch, life: 0, max: 0.55, r: 1, x: 0, z: 0, seed: 0, scorchLife: 0 });
    }

    // 放射光刺：一圈从爆心射出的细长光束，让新星有"扎出去"的层次
    const spikeGeo = new THREE.PlaneGeometry(1, 1);
    spikeGeo.rotateX(-Math.PI / 2);
    spikeGeo.translate(0, 0, 0.5);
    this.novaSpikes = new THREE.InstancedMesh(
      spikeGeo,
      neonMat({ map: streakTexture(), opacity: 0.85, side: THREE.DoubleSide }),
      NOVA_CAP * 18
    );
    this.novaSpikes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.novaSpikes.frustumCulled = false;
    this.novaSpikes.count = 0;
    this.novaSpikes.renderOrder = 5;
    this.scene.add(this.novaSpikes);

    // =========================================================
    // 链电：白色内核 + 彩色外晕 双层锯齿
    // =========================================================
    const lGeo = new THREE.SphereGeometry(1, 8, 6);
    this.boltCore = new THREE.InstancedMesh(lGeo, solidMat({ color: 0xffffff }), BOLT_SEG_CAP);
    this.boltCore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boltCore.frustumCulled = false;
    this.boltCore.count = 0;
    this.boltCore.renderOrder = 8;
    this.scene.add(this.boltCore);

    this.boltHalo = new THREE.InstancedMesh(lGeo, neonMat({ color: 0xa8c4ff, opacity: 0.3 }), BOLT_SEG_CAP);
    this.boltHalo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.boltHalo.frustumCulled = false;
    this.boltHalo.count = 0;
    this.boltHalo.renderOrder = 6;
    this.scene.add(this.boltHalo);

    this.boltSegs = [];
    this._zAxis = new THREE.Vector3(0, 0, 1);
    this._tmpZ = new THREE.Vector3(0, 0, 1);

    // =========================================================
    // 秘法陨石：下落火球（球体 + 发光外晕）+ 熔岩火海（灼痕 + 发光环）
    // =========================================================
    this.meteorBall = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.42, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      METEOR_CAP
    );
    this.meteorBall.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.meteorBall.frustumCulled = false;
    this.meteorBall.count = 0;
    this.meteorBall.renderOrder = 10;
    this.scene.add(this.meteorBall);

    this.meteorHalo = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.3, 2.3),
      neonMat({ map: glowTexture(), opacity: 0.92 }),
      METEOR_CAP
    );
    this.meteorHalo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.meteorHalo.frustumCulled = false;
    this.meteorHalo.count = 0;
    this.meteorHalo.renderOrder = 9;
    this.scene.add(this.meteorHalo);

    this.meteors = [];
    for (let i = 0; i < METEOR_CAP; i++) {
      this.meteors.push({
        active: false, t: 0, dur: 0.42,
        sx: 0, sy: 13, sz: 0, tx: 0, tz: 0,
        dmg: 0, r: 2.2, burnDmg: 10, burnDur: 2.8,
        slow: false, evolved: false, color: 0xff6e3a, trailT: 0,
      });
    }

    const zoneGeo = new THREE.PlaneGeometry(1, 1);
    zoneGeo.rotateX(-Math.PI / 2);
    this.burnZones = [];
    for (let i = 0; i < ZONE_CAP; i++) {
      const scorch = new THREE.Mesh(
        zoneGeo,
        new THREE.MeshBasicMaterial({
          map: scorchTexture(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
        })
      );
      scorch.position.y = 0.04;
      scorch.visible = false;
      scorch.renderOrder = 2;
      this.scene.add(scorch);

      const ring = new THREE.Mesh(
        zoneGeo,
        neonMat({ map: ringTexture(), color: 0xff6e3a, opacity: 0 })
      );
      ring.position.y = 0.055;
      ring.visible = false;
      ring.renderOrder = 3;
      this.scene.add(ring);

      this.burnZones.push({
        active: false, scorch, ring,
        x: 0, z: 0, r: 2.2, life: 0, max: 2.8, tickT: 0,
        burnDmg: 10, slow: false, evolved: false, color: 0xff6e3a, emberT: 0, phase: 0,
      });
    }

    // =========================================================
    // 等离子炮进化：4 枚悬浮星辰法阵环
    // =========================================================
    this.constellationRings = [];
    const sigGeo = new THREE.PlaneGeometry(0.95, 0.95);
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(sigGeo, neonMat({ map: runeTexture(), color: 0xffa83a, opacity: 0.78, side: THREE.DoubleSide }));
      mesh.rotation.x = SPRITE_TILT * 0.72;
      mesh.visible = false;
      mesh.renderOrder = 7;
      this.scene.add(mesh);
      this.constellationRings.push({ mesh, flash: 0, wx: 0, wz: 0 });
    }

    // =========================================================
    // 虚空凝视：地面符文巨眼 + 节拍压缩环
    // =========================================================
    this.gazeZones = [];
    const gazeGeo = new THREE.PlaneGeometry(1, 1);
    gazeGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < GAZE_CAP; i++) {
      const eye = new THREE.Mesh(gazeGeo, neonMat({ map: eyeTexture(), color: 0xc46bff, opacity: 0, side: THREE.DoubleSide }));
      eye.position.y = 0.08;
      eye.visible = false;
      eye.renderOrder = 4;
      this.scene.add(eye);

      const ring = new THREE.Mesh(gazeGeo, neonMat({ map: shockRingTexture(), color: 0xc46bff, opacity: 0, side: THREE.DoubleSide }));
      ring.position.y = 0.06;
      ring.visible = false;
      ring.renderOrder = 3;
      this.scene.add(ring);

      this.gazeZones.push({
        active: false, eye, ring,
        x: 0, z: 0, r: 2.8, dmg: 20, slow: 1.8, evolved: false, color: 0xc46bff,
        beatsLeft: 0, totalBeats: 3, beatGap: 0.42, beatT: 0, pulseT: 0,
      });
    }
  }

  // ---------------- 数值 ----------------
  pulseStats(p) {
    const lv = Math.min(p.wp.pulse, 8);
    if (lv <= 0) return null;
    const t = WEAPON_PULSE[lv - 1];
    const evo = p.evolved.pulse;
    return {
      dmg: t.dmg * (evo ? 1.9 : 1) * p.st.dmgMul,
      cd: t.cd * (evo ? 0.88 : 1) * p.st.cdMul,
      n: t.n + (evo ? 2 : 0),
      pierce: t.pierce + (evo ? 3 : 0),
      evolved: !!evo,
      color: evo ? 0xffa22a : 0x2fe8ff,
    };
  }

  orbitStats(p) {
    const lv = Math.min(p.wp.orbit, 8);
    if (lv <= 0) return null;
    const t = WEAPON_ORBIT[lv - 1];
    const evo = p.evolved.orbit;
    return {
      n: t.n + (evo ? 2 : 0),
      dmg: t.dmg * (evo ? 1.8 : 1) * p.st.dmgMul,
      r: t.r * (evo ? 1.35 : 1),
      cd: t.cd * (evo ? 0.7 : 1),
      color: evo ? 0xffe97a : 0xb6ff70,
    };
  }

  novaStats(p) {
    const lv = Math.min(p.wp.nova, 8);
    if (lv <= 0) return null;
    const t = WEAPON_NOVA[lv - 1];
    const evo = p.evolved.nova;
    return {
      dmg: t.dmg * (evo ? 1.8 : 1) * p.st.dmgMul,
      r: t.r * (evo ? 1.35 : 1),
      cd: t.cd * (evo ? 0.8 : 1) * p.st.cdMul,
      knock: t.knock * (evo ? 1.5 : 1),
      color: evo ? 0xff2fa0 : 0xff4fc0,
    };
  }

  boltStats(p) {
    const lv = Math.min(p.wp.bolt, 8);
    if (lv <= 0) return null;
    const t = WEAPON_BOLT[lv - 1];
    const evo = p.evolved.bolt;
    return {
      dmg: t.dmg * (evo ? 1.8 : 1) * p.st.dmgMul,
      chains: t.chains + (evo ? 2 : 0),
      cd: t.cd * (evo ? 0.78 : 1) * p.st.cdMul,
      range: t.range * (evo ? 1.2 : 1),
      color: evo ? 0xfff0a8 : 0x6fa8ff,
    };
  }

  meteorStats(p) {
    const lv = Math.min(p.wp.meteor, 8);
    if (lv <= 0) return null;
    const t = WEAPON_METEOR[lv - 1];
    const evo = p.evolved.meteor;
    return {
      dmg: t.dmg * (evo ? 1.75 : 1) * p.st.dmgMul,
      n: t.n + (evo ? 2 : 0),
      r: t.r * (evo ? 1.35 : 1),
      cd: t.cd * (evo ? 0.82 : 1) * p.st.cdMul,
      burnDmg: t.burnDmg * (evo ? 1.8 : 1) * p.st.dmgMul,
      burnDur: t.burnDur + (evo ? 1.5 : 0),
      slow: !!evo,
      evolved: !!evo,
      color: evo ? 0xff3b5c : 0xff6e3a,
    };
  }

  gazeStats(p) {
    const lv = Math.min(p.wp.gaze, 8);
    if (lv <= 0) return null;
    const t = WEAPON_GAZE[lv - 1];
    const evo = p.evolved.gaze;
    return {
      dmg: t.dmg * (evo ? 1.65 : 1) * p.st.dmgMul,
      r: t.r * (evo ? 1.3 : 1),
      cd: t.cd * (evo ? 0.82 : 1) * p.st.cdMul,
      beats: t.beats,
      slow: t.slow,
      vuln: !!evo,
      evolved: !!evo,
      color: evo ? 0xff5ce6 : 0xc46bff,
    };
  }

  // ---------------- 主更新 ----------------
  update(dt, p) {
    const g = this.game;
    const now = g.time;

    const ps = this.pulseStats(p);
    this.updateConstellation(dt, p, ps);
    this.timers.pulse -= dt;
    if (ps && this.timers.pulse <= 0) {
      this.timers.pulse = ps.cd;
      this.firePulse(p, ps);
    }

    const os = this.orbitStats(p);
    this.orbitAngle += dt * 2.4;
    if (os) this.updateOrbit(p, os, now);
    else {
      this.orbitBlade.count = 0;
      this.orbitGlow.count = 0;
      this.orbitArc.count = 0;
      this.orbitRing.visible = false;
      this.orbitCircle.visible = false;
    }
    this.updateShrine(dt, p, os);

    const ns = this.novaStats(p);
    this.timers.nova -= dt;
    if (ns && this.timers.nova <= 0) {
      this.timers.nova = ns.cd;
      this.fireNova(p, ns);
    }

    const bs = this.boltStats(p);
    this.timers.bolt -= dt;
    if (bs && this.timers.bolt <= 0) {
      this.timers.bolt = bs.cd;
      this.fireBolt(p, bs);
    }

    const ms = this.meteorStats(p);
    this.timers.meteor -= dt;
    if (ms && this.timers.meteor <= 0) {
      this.timers.meteor = ms.cd;
      this.fireMeteor(p, ms);
    }

    const gs = this.gazeStats(p);
    this.timers.gaze -= dt;
    if (gs && this.timers.gaze <= 0) {
      this.timers.gaze = gs.cd;
      this.fireGaze(p, gs);
    }

    this.updateBullets(dt);
    this.updateNovas(dt);
    this.updateBolts(dt);
    this.updateMeteors(dt);
    this.updateBurnZones(dt);
    this.updateGaze(dt);
  }

  _hitSolarCores(x, z, r, dmg, hits = null) {
    const hz = this.game.hazards;
    if (!hz || !hz.getActiveCores) return false;
    const cores = hz.getActiveCores();
    let hit = false;
    for (let i = 0; i < cores.length; i++) {
      const c = cores[i];
      if (hits && hits.indexOf(c) >= 0) continue;
      const dx = c.x - x, dz = c.z - z;
      const rr = (c.r || 0.95) + r;
      if (dx * dx + dz * dz <= rr * rr) {
        if (hits) hits.push(c);
        hz.damageCore(c, dmg, {
          fx: this.game.fx,
          onCoreBroken: (core, method) => this.game._onCoreBroken(core, method),
        });
        this.game.fx.spark(c.x, 1.0, c.z, 0xffe47a, 1.1, 0.14);
        hit = true;
      }
    }
    return hit;
  }

  nearest(x, z, range = 999, exclude = null) {
    let best = null;
    let bd = range * range;
    const list = this.game.enemies.list;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      if (exclude && exclude.indexOf(e) >= 0) continue;
      const dx = e.x - x, dz = e.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  updateConstellation(dt, p, ps) {
    const active = !!(ps && ps.evolved);
    for (let i = 0; i < this.constellationRings.length; i++) {
      const s = this.constellationRings[i];
      if (!active) { s.mesh.visible = false; continue; }
      s.mesh.visible = true;
      if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 5);
      const baseA = (p.aimA != null ? p.aimA : p.facing) + Math.PI;
      const arc = (i / 3 - 0.5) * 2.4;
      const a = baseA + arc + Math.sin(this.game.time * 2.2 + i) * 0.14;
      const wx = p.x + Math.sin(a) * 1.35;
      const wz = p.z + Math.cos(a) * 1.35;
      s.wx = wx; s.wz = wz;
      s.mesh.position.set(wx, 1.18 + Math.sin(this.game.time * 4 + i * 1.4) * 0.08, wz);
      s.mesh.rotation.z = this.game.time * (i % 2 === 0 ? 1.8 : -1.8);
      const sc = 1 + s.flash * 0.42;
      s.mesh.scale.setScalar(sc);
      s.mesh.material.opacity = 0.62 + s.flash * 0.35;
    }
  }

  firePulse(p, st) {
    let target = this.nearest(p.x, p.z, 17);
    const hz = this.game.hazards;
    if (hz && hz.getActiveCores) {
      const cores = hz.getActiveCores();
      let bestD2 = target ? ((target.x - p.x) ** 2 + (target.z - p.z) ** 2) : (13 * 13);
      for (let i = 0; i < cores.length; i++) {
        const c = cores[i];
        const d2 = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
        if (d2 <= 169 && d2 < bestD2) { bestD2 = d2; target = c; }
      }
    }
    if (!target) return;
    if (p.playCast) p.playCast('pulse', target.x, target.z);
    const baseA = Math.atan2(target.z - p.z, target.x - p.x);
    for (let i = 0; i < st.n; i++) {
      const off = st.n === 1 ? 0 : (i - (st.n - 1) / 2) * 0.085;
      let sx = p.x, sz = p.z;
      if (st.evolved && this.constellationRings.length) {
        const sig = this.constellationRings[(this._sigilIdx++) % this.constellationRings.length];
        if (sig.mesh.visible) { sx = sig.wx; sz = sig.wz; sig.flash = 1; }
      }
      const aimA = Math.atan2(target.z - sz, target.x - sx);
      const a = (st.evolved ? aimA : baseA) + off + rand(-0.02, 0.02);
      this.spawnBullet(sx, 0.95, sz, Math.cos(a), Math.sin(a), st);
    }
    // 枪口：脚下法阵一闪 + 杖尖星芒 + 收束环 + 前喷粒子
    this.game.fx.rune(p.x, 0.06, p.z, st.color, 0.5, 1.2, 0.24, 3.2);
    // 杖尖：十字星芒 + 两层同心环（内白外彩）+ 定向火星
    this.game.fx.spark(p.x + Math.cos(baseA) * 0.8, 1.05, p.z + Math.sin(baseA) * 0.8, st.color, 1.05, 0.16);
    this.game.fx.spark(p.x + Math.cos(baseA) * 0.8, 1.05, p.z + Math.sin(baseA) * 0.8, 0xffffff, 0.55, 0.10);
    this.game.fx.ring(p.x, 0.95, p.z, st.color, 0.2, 0.95, 0.18);
    this.game.fx.ring(p.x, 0.98, p.z, 0xffffff, 0.12, 0.52, 0.13);
    this.game.fx.burstDir(p.x, 1.0, p.z, st.color, 5, 4.5, 7, Math.cos(baseA), Math.sin(baseA), 0.42);
    this.game.audio.play('shoot');
  }

  spawnBullet(x, y, z, dirX, dirZ, st) {
    let b = null;
    for (let i = 0; i < this.bullets.length; i++) {
      if (!this.bullets[i].active) { b = this.bullets[i]; break; }
    }
    if (!b) return;
    const speed = 23;
    b.active = true;
    b.x = x; b.y = y; b.z = z;
    b.vx = dirX * speed; b.vz = dirZ * speed;
    b.life = 1.15;
    b.dmg = st.dmg;
    b.pierce = st.pierce;
    b.evolved = !!st.evolved;
    b.color = st.color;
    b.scale = b.evolved ? 1.45 : 1;
    b.hits.length = 0;
    b.trailT = 0;
    b.spin = rand(0, TAU);
  }

  updateBullets(dt) {
    const g = this.game;
    let n = 0;
    const d = this._d;
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) { b.active = false; continue; }
      b.x += b.vx * dt;
      b.z += b.vz * dt;

      if (this._hitSolarCores(b.x, b.z, 0.38, b.dmg, b.hits)) {
        b.pierce--;
        if (b.pierce < 0) { b.active = false; continue; }
      }

      // 撞怪判定
      const near = g.enemies.grid.query(b.x, b.z, 1.6);
      let killed = false;
      for (let j = 0; j < near.length; j++) {
        const e = near[j];
        if (!e.alive) continue;
        if (b.hits.indexOf(e) >= 0) continue;
        const dx = e.x - b.x, dz = e.z - b.z;
        const rr = e.radius + 0.3;
        if (dx * dx + dz * dz < rr * rr) {
          b.hits.push(e);
          const died = g.enemies.damage(e, b.dmg, b.x, b.z, b.evolved ? CRIT.evolvedBonus : 0);
          g.showDamage(e.x, e.size + 0.8, e.z, b.dmg, died ? '#ffe97a' : '#ffffff', died ? 1.15 : 0.95, false, e);
          // 命中：沿弹道方向喷的火花 + 同心双环 + 星芒
          g.fx.burstDir(b.x, 1.0, b.z, b.color, 7, 5.5, 9, b.vx, b.vz, 0.5);
          g.fx.burstDir(b.x, 0.6, b.z, 0xffffff, 3, 4.0, 6, b.vx, b.vz, 0.25);
          g.fx.ring(b.x, 0.24, b.z, b.color, 0.22, 1.15, 0.22);
          g.fx.ring(b.x, 0.30, b.z, 0xffffff, 0.10, 0.55, 0.14);
          g.fx.flash(b.x, 0.7, b.z, b.color, 1.1, 0.13);
          g.fx.spark(b.x, 1.0, b.z, 0xffffff, died ? 1.5 : 0.95, 0.16);   // 命中星芒
          if (died) g.fx.rune(e.x, 0.05, e.z, b.color, 0.3, 1.1, 0.26, 2.0);
          if (died) killed = true;
          b.pierce--;
          if (b.pierce < 0) { b.active = false; break; }
        }
      }
      if (!b.active) continue;
      if (killed) g.fx.addHitstop(0.035);

      const ang = Math.atan2(b.vx, b.vz);

      // ① 弹体本体（贴地，弹头在前、尾焰在后的蛋形）
      d.position.set(b.x, 0.10, b.z);
      d.rotation.set(0, ang, 0);
      d.scale.set(0.66 * b.scale, 1, 1.55 * b.scale);
      d.updateMatrix();
      this.bulletBody.setMatrixAt(n, d.matrix);
      this._c.setHex(b.color).multiplyScalar(1.0);
      this.bulletBody.setColorAt(n, this._c);

      // ①b 弹头能量环：朝向镜头，随时间自转 + 呼吸
      const spin = b.spin || 0;
      d.position.set(b.x, 0.13, b.z);
      d.rotation.set(-Math.PI / 2, 0, ang);
      d.rotation.z = ang + Math.sin(spin * 2.2) * 0.8;
      const rk = 0.9 + 0.18 * Math.sin(spin * 9);
      d.scale.set(rk * b.scale, rk * b.scale, 1);
      d.updateMatrix();
      this.bulletRing.setMatrixAt(n, d.matrix);
      this._c.setHex(b.color).multiplyScalar(0.62);
      this.bulletRing.setColorAt(n, this._c);

      // ② 头部光晕
      const hs = (b.scale > 1 ? 0.82 : 0.66);
      d.position.set(b.x, b.y + 0.05, b.z);
      d.rotation.set(SPRITE_TILT, 0, 0);
      d.scale.set(hs, hs, 1);
      d.updateMatrix();
      this.bulletHead.setMatrixAt(n, d.matrix);
      this._c.setHex(b.color).multiplyScalar(0.55);
      this.bulletHead.setColorAt(n, this._c);

      // ③ 地面拖尾光带
      d.position.set(b.x, 0.07, b.z);
      d.rotation.set(0, ang, 0);
      d.scale.set(0.06 * b.scale, 1, 0.7 * b.scale);
      d.updateMatrix();
      this.bulletStreak.setMatrixAt(n, d.matrix);
      this._c.setHex(b.color).multiplyScalar(0.26);
      this.bulletStreak.setColorAt(n, this._c);

      // ④ 彗尾能量弹（头在弹体位置，尾迹向后收细）
      d.position.set(b.x, b.y, b.z);
      d.rotation.set(0, ang, 0);
      d.scale.set(0.26 * b.scale, 1, 1.05 * b.scale);
      d.updateMatrix();
      this.bulletComet.setMatrixAt(n, d.matrix);
      this._c.setHex(b.color).multiplyScalar(0.34);
      this.bulletComet.setColorAt(n, this._c);

      // ⑤ 尾流粒子：每 28ms 一颗，飞行路径上留下细碎光点
      b.trailT -= dt;
      b.spin = (b.spin || 0) + dt;
      if (b.trailT <= 0) {
        b.trailT = 0.030;
        g.fx.trail(b.x - b.vx * 0.014, b.y + 0.02, b.z - b.vz * 0.014, b.color, 0.22, 0.55);
        // 每 3 次补一颗白色细屑，尾迹里带一点"碎能量"
        if (Math.random() < 0.34) {
          g.fx.trail(b.x - b.vx * 0.010, b.y + 0.16, b.z - b.vz * 0.010, 0xffffff, 0.16, 0.35);
        }
      }

      n++;
    }
    this.bulletBody.count = n;
    this.bulletRing.count = n;
    this.bulletHead.count = n;
    this.bulletStreak.count = n;
    this.bulletComet.count = n;
    if (n > 0) {
      this.bulletBody.instanceMatrix.needsUpdate = true;
      this.bulletRing.instanceMatrix.needsUpdate = true;
      if (this.bulletBody.instanceColor) this.bulletBody.instanceColor.needsUpdate = true;
      if (this.bulletRing.instanceColor) this.bulletRing.instanceColor.needsUpdate = true;
      this.bulletHead.instanceMatrix.needsUpdate = true;
      this.bulletStreak.instanceMatrix.needsUpdate = true;
      if (this.bulletHead.instanceColor) this.bulletHead.instanceColor.needsUpdate = true;
      if (this.bulletStreak.instanceColor) this.bulletStreak.instanceColor.needsUpdate = true;
      this.bulletComet.instanceMatrix.needsUpdate = true;
      if (this.bulletComet.instanceColor) this.bulletComet.instanceColor.needsUpdate = true;
    }
  }

  updateOrbit(p, st, now) {
    const blades = Math.min(st.n, 8);
    const d = this._d;
    let n = 0;
    let gn = 0;
    const GHOST = 2;

    // 收割环：一圈很淡的亮环，给刀阵一个边界
    this.orbitRing.visible = true;
    this.orbitRing.position.set(p.x, 0.1, p.z);
    this.orbitRing.scale.setScalar(st.r);
    this.orbitRing.material.color.setHex(st.color);
    this.orbitRing.material.opacity = 0.13 + Math.sin(now * 5) * 0.04;

    // 符文法阵：与刀阵反向缓转，细节感主要来自这里
    this.orbitCircle.visible = true;
    this.orbitCircle.position.set(p.x, 0.06, p.z);
    this.orbitCircle.scale.setScalar(st.r * 2.16);
    this.orbitCircle.rotation.z = -now * 0.4;
    this.orbitCircle.material.color.setHex(st.color);
    this.orbitCircle.material.opacity = 0.26 + Math.sin(now * 3) * 0.05;

    for (let i = 0; i < blades; i++) {
      const a = this.orbitAngle + (i * TAU) / blades;
      const bx = p.x + Math.cos(a) * st.r;
      const bz = p.z + Math.sin(a) * st.r;

      // 命中烈焰魔核（可击破反制）
      const hz = this.game.hazards;
      if (hz && hz.getActiveCores) {
        const cores = hz.getActiveCores();
        for (let c = 0; c < cores.length; c++) {
          const core = cores[c];
          if (core._orbitCd && core._orbitCd > now) continue;
          const dx = core.x - bx, dz = core.z - bz;
          const rr = (core.r || 0.95) + 0.45;
          if (dx * dx + dz * dz < rr * rr) {
            core._orbitCd = now + st.cd;
            this._hitSolarCores(bx, bz, 0.45, st.dmg);
          }
        }
      }

      // 命中判定（每把刃独立冷却）
      const near = this.game.enemies.grid.query(bx, bz, 1.5);
      for (let j = 0; j < near.length; j++) {
        const e = near[j];
        if (!e.alive) continue;
        if (e.orbitCd && e.orbitCd > now) continue;
        const dx = e.x - bx, dz = e.z - bz;
        const rr = e.radius + 0.4;
        if (dx * dx + dz * dz < rr * rr) {
          e.orbitCd = now + st.cd;
          const died = this.game.enemies.damage(e, st.dmg, bx, bz, st.color === 0xffe97a ? CRIT.evolvedBonus : 0);
          this.game.showDamage(e.x, e.size + 0.8, e.z, st.dmg, died ? '#ffe97a' : '#c9ff8f', 0.95, false, e);
          this.game.fx.burst(bx, 0.9, bz, st.color, died ? 8 : 5, 5.5, 8);
          this.game.fx.flash(bx, 0.9, bz, st.color, 1.1, 0.14);
          this.game.fx.spark(bx, 1.0, bz, st.color, died ? 1.4 : 1.0, 0.15);  // 刀口星芒
        }
      }

      const pul = 1 + Math.sin(now * 6 + i) * 0.1;

      // 硬边刀身 + 3 层残影：按角度回退、亮度递减 → 高速旋转的运动模糊
      for (let k = 0; k <= GHOST && n < ORBIT_CAP * 4; k++) {
        const ga = a - k * 0.052;
        const gx = p.x + Math.cos(ga) * st.r;
        const gz = p.z + Math.sin(ga) * st.r;
        d.position.set(gx, 1.02 + (k === 0 ? 0.06 * Math.sin(now * 8 + i) : 0), gz);
        // 月牙刃顺着切线方向转：roll = 轨道角，凸刃口始终朝外
        d.rotation.set(SPRITE_TILT, 0, ga);
        d.scale.set(1.2 * pul * (1 - k * 0.08), 1.2 * pul * (1 - k * 0.1), 1);
        d.updateMatrix();
        this.orbitBlade.setMatrixAt(n, d.matrix);
        const fade = k === 0 ? 1 : (0.30 - k * 0.09);
        this._c.setHex(st.color).multiplyScalar((k === 0 ? 1.15 : 1) * fade);
        this.orbitBlade.setColorAt(n, this._c);
        n++;
      }

      // 刀光带：头在刀刃角度，向后拖 0.66 rad
      if (i < 8) {
        d.position.set(p.x, 0.12, p.z);
        d.rotation.set(0, -a, 0);
        d.scale.setScalar(st.r);
        d.updateMatrix();
        this.orbitArc.setMatrixAt(i, d.matrix);
        this._c.setHex(st.color).multiplyScalar(0.62);
        this.orbitArc.setColorAt(i, this._c);
      }

      // 刀身外的柔光晕（不带残影）
      if (gn < ORBIT_GLOW_CAP) {
        d.position.set(bx, 1.0, bz);
        d.rotation.set(SPRITE_TILT, 0, a);
        d.scale.set(1.15 * pul, 1.15 * pul, 1);
        d.updateMatrix();
        this.orbitGlow.setMatrixAt(gn, d.matrix);
        this._c.setHex(st.color).multiplyScalar(0.26);
        this.orbitGlow.setColorAt(gn, this._c);
        gn++;
      }

    }

    this.orbitBlade.count = n;
    this.orbitGlow.count = gn;
    this.orbitArc.count = blades;
    this.orbitArc.instanceMatrix.needsUpdate = true;
    if (this.orbitArc.instanceColor) this.orbitArc.instanceColor.needsUpdate = true;
    if (n > 0) {
      this.orbitBlade.instanceMatrix.needsUpdate = true;
      if (this.orbitBlade.instanceColor) this.orbitBlade.instanceColor.needsUpdate = true;
    }
    if (gn > 0) {
      this.orbitGlow.instanceMatrix.needsUpdate = true;
      if (this.orbitGlow.instanceColor) this.orbitGlow.instanceColor.needsUpdate = true;
    }
  }

  fireNova(p, st) {
    if (p.playCast) p.playCast('nova');
    const nova = this.novas.find((n) => n.life <= 0) || this.novas[0];
    nova.life = nova.max;
    nova.r = st.r;
    nova.x = p.x; nova.z = p.z;
    nova.seed = rand(0, TAU);
    nova.colorHex = st.color;

    nova.band.visible = true;
    nova.band.position.set(p.x, 0.05, p.z);
    nova.band.material.color.setHex(st.color).multiplyScalar(0.95);
    nova.band.material.opacity = 0.9;
    nova.band.scale.setScalar(0.6);

    nova.inner.visible = true;
    nova.inner.position.set(p.x, 0.055, p.z);
    nova.inner.material.color.setHex(st.color).multiplyScalar(0.85);
    nova.inner.material.opacity = 0.9;
    nova.inner.scale.setScalar(0.3);

    nova.crack.visible = true;
    nova.crack.position.set(p.x, 0.075, p.z);
    nova.crack.material.color.setHex(st.color).multiplyScalar(0.8);
    nova.crack.material.opacity = 1;
    nova.crack.scale.setScalar(st.r * 1.35);
    nova.crack.rotation.z = nova.seed * 2;

    nova.line.visible = true;
    nova.line.position.set(p.x, 0.07, p.z);
    nova.line.material.color.setHex(0xffffff);
    nova.line.material.opacity = 1;
    nova.line.scale.setScalar(0.6);

    nova.dome.visible = true;
    nova.dome.position.set(p.x, 0, p.z);
    nova.dome.material.color.setHex(st.color).multiplyScalar(0.8);
    nova.dome.material.opacity = 0.06;
    nova.dome.scale.set(0.6, 0.34, 0.6);

    // 符文法阵 + 灼痕 + 爆心星芒
    nova.rune.visible = true;
    nova.rune.position.set(p.x, 0.06, p.z);
    nova.rune.material.color.setHex(st.color);
    nova.rune.material.opacity = 0.85;
    nova.rune.rotation.z = nova.seed;
    nova.rune.scale.setScalar(0.8);
    nova.scorch.visible = true;
    nova.scorch.position.set(p.x, 0.045, p.z);
    nova.scorch.scale.setScalar(st.r * 2.3);
    nova.scorch.material.opacity = 0.85;
    nova.scorchLife = 1.6;
    this.game.fx.spark(p.x, 1.1, p.z, 0xffffff, st.r * 0.8, 0.26);

    const near = this.game.enemies.grid.query(p.x, p.z, st.r + 1.2);
    for (let i = 0; i < near.length; i++) {
      const e = near[i];
      if (!e.alive) continue;
      const dx = e.x - p.x, dz = e.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > (st.r + e.radius) * (st.r + e.radius)) continue;
      const dd = Math.sqrt(d2) || 1;
      e.kx += (dx / dd) * st.knock * 3;
      e.kz += (dz / dd) * st.knock * 3;
      if (p.evolved.nova) e.stun = Math.max(e.stun, 0.5);
      const died = this.game.enemies.damage(e, st.dmg, p.x, p.z, p.evolved.nova ? CRIT.evolvedBonus : 0);
      this.game.showDamage(e.x, e.size + 0.8, e.z, st.dmg, died ? '#ffe97a' : '#ff9ee8', 1.0, false, e);
    }

    this._hitSolarCores(p.x, p.z, st.r, st.dmg);
    if (this.game.scenery) {
      this.game.scenery.damageArea(p.x, p.z, st.r * 0.9, this.game.fx, this.game.pickups, p, this.game.audio);
    }
    this.game.fx.scorch(p.x, p.z, st.r * 2.1, 4.0);
    this.game.fx.addHitstop(0.06);
    this.game.fx.addShake(0.5);
    this.game.fx.burst(p.x, 0.4, p.z, st.color, 24, 10, 4);
    this.game.fx.burst(p.x, 0.5, p.z, 0xffffff, 12, 7, 3);
    this.game.fx.ring(p.x, 0.22, p.z, st.color, 0.6, st.r, 0.4);
    this.game.fx.ring(p.x, 0.3, p.z, 0xffffff, 0.3, st.r * 0.7, 0.3);
    this.game.fx.flash(p.x, 0.6, p.z, st.color, st.r * 0.7, 0.22);
    this.game.audio.play('nova');
  }

  updateNovas(dt) {
    const d = this._d;
    let sn = 0;
    for (const nv of this.novas) {
      // 灼痕有独立生命：冲击波散了以后还多留 1.6 秒
      if (nv.scorchLife > 0) {
        nv.scorchLife -= dt;
        nv.scorch.material.opacity = 0.85 * Math.min(1, nv.scorchLife / 1.4);
        if (nv.scorchLife <= 0) nv.scorch.visible = false;
      }
      if (nv.life <= 0) {
        if (nv.band.visible) {
          nv.band.visible = false; nv.inner.visible = false; nv.crack.visible = false;
          nv.line.visible = false; nv.dome.visible = false; nv.rune.visible = false;
        }
        continue;
      }
      nv.life -= dt;
      const k = 1 - nv.life / nv.max;
      const ease = 1 - Math.pow(1 - k, 2.4);
      const r = nv.r;

      const rad = (0.5 + ease * r) / 0.913;      // 让亮环正好落在 0.5→r
      nv.band.scale.setScalar(rad * 2);
      nv.band.material.opacity = 0.8 * Math.pow(1 - k, 0.7);

      // 内圈慢半拍：半径 0.85 倍、更亮更薄，和主环错开形成"双层冲击"
      const ik = Math.min(1, Math.max(0, k - 0.10) / 0.90);
      const iease = 1 - Math.pow(1 - ik, 2.4);
      nv.inner.scale.setScalar(((0.4 + iease * r * 0.86) / 0.913) * 2);
      nv.inner.material.opacity = 0.7 * Math.pow(1 - ik, 1.4);

      nv.line.scale.setScalar(0.6 + ease * r);
      nv.line.material.opacity = 0.7 * Math.pow(1 - k, 1.5);

      // 裂纹：前 45% 快速点亮，之后缓慢退回
      const ck = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
      nv.crack.material.opacity = Math.max(0, ck) * 0.5;
      nv.crack.scale.setScalar(r * (0.92 + ease * 0.3));

      const domeR = 0.55 + ease * r * 0.6;
      nv.dome.scale.set(domeR, domeR * 0.55, domeR);
      nv.dome.material.opacity = 0.025 * Math.pow(1 - k, 1.8);

      // 法阵：扩张到 1.1r，与刀阵同向缓转
      nv.rune.scale.setScalar((0.42 + ease * r * 0.86) / 0.47);
      nv.rune.rotation.z = nv.seed - ease * 1.4;
      nv.rune.material.opacity = 0.62 * Math.pow(1 - k, 1.1);

      // 放射光刺：长短交错，随冲击波一起外推、变细变淡
      for (let i = 0; i < 12; i++) {
        const a = nv.seed + (i / 12) * TAU;
        const len = (0.28 + ease * r * 0.92) * (0.6 + 0.4 * Math.abs(Math.sin(i * 2.7 + nv.seed)));
        d.position.set(nv.x, 0.10, nv.z);
        d.rotation.set(0, Math.PI / 2 - a, 0);
        d.scale.set((0.10 + 0.03 * Math.sin(i * 3.1)) * (1 - k * 0.4), 1, len);
        d.updateMatrix();
        this.novaSpikes.setMatrixAt(sn, d.matrix);
        this._c.setHex(nv.colorHex).multiplyScalar(Math.pow(1 - k, 1.2) * 1.9);
        this.novaSpikes.setColorAt(sn, this._c);
        sn++;
      }

      if (nv.life <= 0) {
        nv.band.visible = false; nv.inner.visible = false; nv.crack.visible = false;
        nv.line.visible = false; nv.dome.visible = false; nv.rune.visible = false;
      }
    }
    this.novaSpikes.count = sn;
    if (sn > 0) {
      this.novaSpikes.instanceMatrix.needsUpdate = true;
      if (this.novaSpikes.instanceColor) this.novaSpikes.instanceColor.needsUpdate = true;
    }
  }

  fireBolt(p, st) {
    let from = { x: p.x, z: p.z, y: 1.1 };
    let target = this.nearest(p.x, p.z, 14);
    if (!target) return;
    if (p.playCast) p.playCast('bolt', target.x, target.z);
    const firstTarget = target;
    const hit = [];
    let dmg = st.dmg;

    for (let c = 0; c <= st.chains && target; c++) {
      hit.push(target);
      this.addBoltSeg(from.x, from.y, from.z, target.x, target.size + 0.7, target.z, st.color);
      const died = this.game.enemies.damage(target, dmg, target.x, target.z, p.evolved.bolt ? CRIT.evolvedBonus : 0);
      this.game.showDamage(target.x, target.size + 0.8, target.z, dmg, died ? '#ffe97a' : '#cfe0ff', 0.95, false, target);
      this.game.fx.burst(target.x, target.size + 0.4, target.z, st.color, 5, 6, 8);
      this.game.fx.flash(target.x, target.size + 0.6, target.z, st.color, 1.0, 0.16);
      this.game.fx.ring(target.x, 0.2, target.z, st.color, 0.2, 1.0, 0.2);
      this.game.fx.spark(target.x, target.size + 0.8, target.z, 0xe6f0ff, 1.0, 0.16);
      if (c === 0) this.game.fx.rune(target.x, 0.05, target.z, st.color, 0.35, 1.3, 0.3, 2.4);
      from = { x: target.x, z: target.z, y: target.size + 0.7 };
      target = this.nearest(target.x, target.z, st.range, hit);
      dmg *= 0.92;
    }

    if (p.evolved.bolt) {
      this.boltCycle++;
      if (this.boltCycle % 3 === 0) {
        const tx = firstTarget.x, tz = firstTarget.z;
        const skyDmg = st.dmg * 1.25;
        this.addBoltSeg(tx - 1.4, 19, tz - 1.0, tx, 0.2, tz, 0xfff0a8, {
          segs: 14, amp: 1.0, thick: 0.22, life: 0.34,
        });
        const near = this.game.enemies.grid.query(tx, tz, 3.2);
        for (let i = 0; i < near.length; i++) {
          const e = near[i];
          if (!e.alive) continue;
          const dx = e.x - tx, dz = e.z - tz;
          if (dx * dx + dz * dz <= (2.8 + e.radius) ** 2) {
            const died = this.game.enemies.damage(e, skyDmg, tx, tz, CRIT.evolvedBonus);
            this.game.showDamage(e.x, e.size + 1.0, e.z, skyDmg, died ? '#ffe97a' : '#d8f0ff', 1.15, false, e);
          }
        }
        this._hitSolarCores(tx, tz, 2.8, skyDmg);
        this.game.fx.scorch(tx, tz, 3.8, 4.5);
        this.game.fx.ring(tx, 0.25, tz, 0xfff0a8, 0.4, 3.1, 0.32);
        this.game.fx.burst(tx, 0.6, tz, 0xfff0a8, 18, 11, 8);
        this.game.fx.spark(tx, 1.2, tz, 0xffffff, 2.1, 0.22);
        this.game.fx.addShake(0.32);
        if (this.game.scenery) this.game.scenery.damageArea(tx, tz, 2.8, this.game.fx, this.game.pickups, p, this.game.audio);
        if (this.game.pulseEnv) this.game.pulseEnv(0.22, 0x101c3a, 0.28, 0.35);
      }
    }

    this.game.audio.play('bolt');
    this.game.fx.addShake(0.14);
  }

  /**
   * 一段电弧：主折线用正弦包络做位移（两端收束、中间最野），再带 1~2 条细分叉。
   * opt: segs 段数 / amp 摆幅 / thick 粗细 / life 寿命 / branch 内部标记
   */
  addBoltSeg(x1, y1, z1, x2, y2, z2, color, opt = {}) {
    const segs = opt.segs || 12;
    const amp = opt.amp !== undefined ? opt.amp : 0.95;
    const thick = opt.thick || 0.075;
    const life = opt.life || 0.24;
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 0.001;
    const nx = -dz / len, nz = dx / len;
    const pts = [{ x: x1, y: y1, z: z1 }];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const env = Math.sin(Math.PI * t);
      const j = rand(-1, 1) * amp * env;
      pts.push({
        x: x1 + dx * t + nx * j,
        y: y1 + (y2 - y1) * t + rand(-0.25, 0.3) * env,
        z: z1 + dz * t + nz * j,
      });
    }
    pts.push({ x: x2, y: y2, z: z2 });
    for (let i = 1; i < pts.length; i++) {
      this.boltSegs.push({
        a: pts[i - 1], b: pts[i], life, max: life, color,
        thick: thick,
        pos: (i - 1) / Math.max(1, pts.length - 2),
        isEnd: (i === 1 || i === pts.length - 1),
      });
    }
    // 分叉：从中段引一条短电弧出去，链电才有"树状闪电"的层次
    if (!opt.branch) {
      const nBranch = len > 2.2 ? 2 : 1;
      for (let k = 0; k < nBranch; k++) {
        const t = 0.3 + Math.random() * 0.45;
        const bx = x1 + dx * t, by = y1 + (y2 - y1) * t, bz = z1 + dz * t;
        const ba = Math.atan2(dz, dx) + rand(-1.25, 1.25);
        const bl = len * rand(0.18, 0.34);
        this.addBoltSeg(bx, by, bz, bx + Math.cos(ba) * bl, by + rand(-0.2, 0.5), bz + Math.sin(ba) * bl, color,
          { segs: 5, amp: amp * 0.5, thick: thick * 0.55, life: life * 0.8, branch: true });
      }
    }
    if (this.boltSegs.length > BOLT_SEG_CAP * 2) this.boltSegs.splice(0, this.boltSegs.length - BOLT_SEG_CAP * 2);
  }

  updateBolts(dt) {
    let n = 0;
    const segs = this.boltSegs;
    const d = this._d;
    for (let i = 0; i < segs.length && n < BOLT_SEG_CAP; i++) {
      const s = segs[i];
      s.life -= dt;
      if (s.life <= 0) continue;
      const ax = s.a.x, ay = s.a.y, az = s.a.z;
      const bx = s.b.x, by = s.b.y, bz = s.b.z;
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
      const k = s.life / (s.max || 0.22);
      const flick = 0.72 + Math.random() * 0.5;   // 每帧亮度抖动：电流的"嘶啦"感
      d.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      this._zAxis.set(dx / len, dy / len, dz / len);
      d.quaternion.setFromUnitVectors(this._tmpZ, this._zAxis);

      // 粗细包络：起手细、中段最粗、落点再收，闪电才有"能量推进"的方向感
      const env = 0.45 + 0.75 * Math.sin(Math.PI * (s.pos === undefined ? 0.5 : s.pos));
      const base = s.thick * (s.isEnd ? 1.35 : 1) * env * k;

      // 内核：近白冷光芯，球体沿 z 拉伸成胶囊，接缝处自然圆头
      const core = base * (0.42 + flick * 0.16);
      d.scale.set(core, core, len * 0.5 + core);
      d.updateMatrix();
      this.boltCore.setMatrixAt(n, d.matrix);
      this._c.setHex(0xd6e6ff).multiplyScalar(0.9);
      this.boltCore.setColorAt(n, this._c);

      // 外晕：彩色，比内核粗 1.5 倍，负责"彩边"
      const halo = base * 2.1;
      d.scale.set(halo, halo, len * 0.5 + halo);
      d.updateMatrix();
      this.boltHalo.setMatrixAt(n, d.matrix);
      this._c.setHex(s.color).multiplyScalar(0.95);
      this.boltHalo.setColorAt(n, this._c);

      n++;
    }
    for (let i = segs.length - 1; i >= 0; i--) {
      if (segs[i].life <= 0) segs.splice(i, 1);
    }
    this.boltCore.count = n;
    this.boltHalo.count = n;
    if (n > 0) {
      this.boltCore.instanceMatrix.needsUpdate = true;
      this.boltHalo.instanceMatrix.needsUpdate = true;
      if (this.boltCore.instanceColor) this.boltCore.instanceColor.needsUpdate = true;
      if (this.boltHalo.instanceColor) this.boltHalo.instanceColor.needsUpdate = true;
    }
  }

  // ---------------- 秘法陨石 / 末日流星 ----------------
  fireMeteor(p, st) {
    const list = this.game.enemies.list;
    const cands = [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const dx = e.x - p.x, dz = e.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= 16 && d2 <= 196) cands.push(e);
    }

    const targets = [];
    const minSep2 = 5.0;
    for (let k = 0; k < st.n; k++) {
      let tx = null, tz = null;
      if (cands.length > 0) {
        for (let tries = 0; tries < 6; tries++) {
          const e = cands[Math.floor(Math.random() * cands.length)];
          let ok = true;
          for (let j = 0; j < targets.length; j++) {
            const dx = e.x - targets[j].x, dz = e.z - targets[j].z;
            if (dx * dx + dz * dz < minSep2) { ok = false; break; }
          }
          if (ok || tries === 5) {
            tx = e.x + rand(-0.6, 0.6);
            tz = e.z + rand(-0.6, 0.6);
            break;
          }
        }
      }
      if (tx === null) {
        const a = rand(0, TAU);
        const r = rand(4.5, 11.5);
        tx = p.x + Math.cos(a) * r;
        tz = p.z + Math.sin(a) * r;
      }
      targets.push({ x: tx, z: tz });
    }

    if (!targets.length) return;
    if (p.playCast) p.playCast('meteor', targets[0].x, targets[0].z);
    this.game.fx.rune(p.x, 0.06, p.z, st.color, 0.45, 1.2, 0.28, 2.4);

    for (let i = 0; i < targets.length; i++) {
      const { x: tx, z: tz } = targets[i];
      let slot = null;
      for (let j = 0; j < this.meteors.length; j++) {
        if (!this.meteors[j].active) { slot = this.meteors[j]; break; }
        if (!slot || this.meteors[j].t > slot.t) slot = this.meteors[j];
      }
      if (!slot) continue;
      slot.active = true;
      slot.t = 0;
      slot.dur = 0.42;
      slot.tx = tx;
      slot.tz = tz;
      slot.sx = tx - 3.5;
      slot.sy = 13;
      slot.sz = tz - 2.5;
      slot.dmg = st.dmg;
      slot.r = st.r;
      slot.burnDmg = st.burnDmg;
      slot.burnDur = st.burnDur;
      slot.slow = st.slow;
      slot.evolved = st.evolved;
      slot.color = st.color;
      slot.trailT = 0;
      this.game.hazards.warnCircle(tx, tz, st.r, 0.42, st.color);
    }
  }

  _spawnBurnZone(x, z, m) {
    let slot = null;
    for (let i = 0; i < this.burnZones.length; i++) {
      if (!this.burnZones[i].active) { slot = this.burnZones[i]; break; }
      if (!slot || this.burnZones[i].life < slot.life) slot = this.burnZones[i];
    }
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.r = m.r;
    slot.life = m.burnDur;
    slot.max = m.burnDur;
    slot.tickT = 0.45;
    slot.burnDmg = m.burnDmg;
    slot.slow = m.slow;
    slot.evolved = m.evolved;
    slot.color = m.color;
    slot.emberT = 0.05;
    slot.phase = rand(0, TAU);

    slot.scorch.position.set(x, 0.04, z);
    slot.scorch.scale.setScalar(m.r * 2.15);
    slot.scorch.material.opacity = 0.78;
    slot.scorch.visible = true;

    slot.ring.position.set(x, 0.055, z);
    slot.ring.scale.setScalar(m.r * 2.08);
    slot.ring.material.color.setHex(m.color);
    slot.ring.material.opacity = 0.72;
    slot.ring.visible = true;
  }

  updateMeteors(dt) {
    const g = this.game;
    const d = this._d;
    let n = 0;
    for (let i = 0; i < this.meteors.length; i++) {
      const m = this.meteors[i];
      if (!m.active) continue;
      m.t += dt;
      const k = Math.min(1, m.t / m.dur);
      const x = m.sx + (m.tx - m.sx) * k;
      const y = m.sy + (0.2 - m.sy) * k;
      const z = m.sz + (m.tz - m.sz) * k;

      m.trailT -= dt;
      if (m.trailT <= 0 && k < 1) {
        m.trailT = 0.024;
        g.fx.trail(x, y, z, m.color, 0.25, 1.15);
        g.fx.trail(x + rand(-0.14, 0.14), y + 0.1, z + rand(-0.14, 0.14), 0xffdf7a, 0.17, 0.75);
      }

      if (m.t >= m.dur) {
        m.active = false;
        const near = g.enemies.grid.query(m.tx, m.tz, m.r + 1.2);
        const maxR = m.r;
        for (let j = 0; j < near.length; j++) {
          const e = near[j];
          if (!e.alive) continue;
          const dx = e.x - m.tx, dz = e.z - m.tz;
          const d2 = dx * dx + dz * dz;
          const rr = maxR + e.radius;
          if (d2 > rr * rr) continue;
          const dd = Math.sqrt(d2) || 1;
          e.kx += (dx / dd) * 4.5;
          e.kz += (dz / dd) * 4.5;
          const died = g.enemies.damage(e, m.dmg, m.tx, m.tz, m.evolved ? CRIT.evolvedBonus : 0);
          g.showDamage(e.x, e.size + 0.8, e.z, m.dmg, died ? '#ffe97a' : '#ffaa66', died ? 1.15 : 1.0, false, e);
        }
        this._hitSolarCores(m.tx, m.tz, m.r, m.dmg);
        if (g.scenery) {
          g.scenery.damageArea(m.tx, m.tz, m.r, g.fx, g.pickups, g.player, g.audio);
        }
        g.fx.scorch(m.tx, m.tz, m.r * 2.2, 5.2);
        g.fx.ring(m.tx, 0.22, m.tz, m.color, 0.4, m.r * 1.15, 0.36);
        g.fx.ring(m.tx, 0.28, m.tz, 0xffffff, 0.2, m.r * 0.72, 0.22);
        g.fx.burst(m.tx, 0.5, m.tz, m.color, 18, 9.5, 10);
        g.fx.burst(m.tx, 0.6, m.tz, 0xffe08a, 8, 7.0, 8);
        g.fx.flash(m.tx, 0.7, m.tz, m.color, m.r * 0.85, 0.22);
        g.fx.spark(m.tx, 0.9, m.tz, 0xffffff, m.r * 0.7, 0.2);
        g.fx.addShake(0.32);
        g.audio.play('meteor');
        this._spawnBurnZone(m.tx, m.tz, m);
        continue;
      }

      const sc = (m.evolved ? 1.22 : 1.0) * (0.95 + 0.1 * Math.sin(k * 18));
      d.position.set(x, y, z);
      d.rotation.set(0, 0, 0);
      d.scale.setScalar(sc);
      d.updateMatrix();
      this.meteorBall.setMatrixAt(n, d.matrix);
      this._c.setHex(0xffe09a).lerp(new THREE.Color(m.color), 0.35).multiplyScalar(1.65);
      this.meteorBall.setColorAt(n, this._c);

      d.rotation.set(SPRITE_TILT, 0, 0);
      d.scale.setScalar(sc * 1.35);
      d.updateMatrix();
      this.meteorHalo.setMatrixAt(n, d.matrix);
      this._c.setHex(m.color).multiplyScalar(1.4);
      this.meteorHalo.setColorAt(n, this._c);
      n++;
    }
    this.meteorBall.count = n;
    this.meteorHalo.count = n;
    if (n > 0) {
      this.meteorBall.instanceMatrix.needsUpdate = true;
      this.meteorHalo.instanceMatrix.needsUpdate = true;
      if (this.meteorBall.instanceColor) this.meteorBall.instanceColor.needsUpdate = true;
      if (this.meteorHalo.instanceColor) this.meteorHalo.instanceColor.needsUpdate = true;
    }
  }

  updateBurnZones(dt) {
    const g = this.game;
    for (let i = 0; i < this.burnZones.length; i++) {
      const z = this.burnZones[i];
      if (!z.active) continue;
      z.life -= dt;
      if (z.life <= 0) {
        z.active = false;
        z.scorch.visible = false;
        z.ring.visible = false;
        continue;
      }
      z.phase += dt * 4.5;
      z.tickT -= dt;
      if (z.tickT <= 0) {
        z.tickT += 0.45;
        const near = g.enemies.grid.query(z.x, z.z, z.r + 1.2);
        for (let j = 0; j < near.length; j++) {
          const e = near[j];
          if (!e.alive) continue;
          const dx = e.x - z.x, dz = e.z - z.z;
          const rr = z.r + e.radius;
          if (dx * dx + dz * dz > rr * rr) continue;
          const died = g.enemies.damage(e, z.burnDmg, e.x, e.z, 0);
          if (z.slow) e.slow = Math.max(e.slow, 0.7);
          g.showDamage(e.x, e.size + 0.8, e.z, z.burnDmg, died ? '#ffe97a' : '#ff9a5c', 0.88, false, e);
        }
      }

      z.emberT -= dt;
      if (z.emberT <= 0) {
        z.emberT = rand(0.08, 0.16);
        const ea = rand(0, TAU);
        const er = Math.sqrt(Math.random()) * z.r * 0.85;
        g.fx.trail(z.x + Math.cos(ea) * er, 0.12, z.z + Math.sin(ea) * er, Math.random() < 0.35 ? 0xffd86b : z.color, 0.36, 0.8);
      }

      const fade = Math.min(1, z.life / 0.45);
      const pulse = 1 + Math.sin(z.phase) * 0.04;
      z.scorch.scale.setScalar(z.r * 2.15);
      z.scorch.material.opacity = 0.78 * fade;
      z.ring.scale.setScalar(z.r * 2.08 * pulse);
      z.ring.material.color.setHex(z.color).multiplyScalar(0.85 + 0.22 * Math.sin(z.phase * 1.4));
      z.ring.material.opacity = 0.74 * fade;
    }
  }

  updateShrine(dt, p, os) {
    if (!p.evolved.orbit || !os) {
      this.shrineSlashLeft = 0;
      return;
    }
    if (this.shrineSlashLeft > 0) {
      this.shrineSlashTick -= dt;
      if (this.shrineSlashTick <= 0) {
        this.shrineSlashTick = 0.09;
        const a = rand(0, TAU);
        const cx = p.x + rand(-os.r * 0.4, os.r * 0.4);
        const cz = p.z + rand(-os.r * 0.4, os.r * 0.4);
        this.game.fx.slash(cx, 0.9, cz, a, os.r * 2.4, 0.34, 0xffe97a, 0.24);
        if (this.shrineSlashLeft === 6 || this.shrineSlashLeft === 3) {
          const slashDmg = os.dmg * 0.65;
          const rad = os.r * 1.55;
          const near = this.game.enemies.grid.query(p.x, p.z, rad + 1.0);
          for (let i = 0; i < near.length; i++) {
            const e = near[i];
            if (!e.alive) continue;
            const dx = e.x - p.x, dz = e.z - p.z;
            if (dx * dx + dz * dz <= (rad + e.radius) ** 2) {
              const died = this.game.enemies.damage(e, slashDmg, e.x, e.z, CRIT.evolvedBonus);
              this.game.showDamage(e.x, e.size + 0.8, e.z, slashDmg, died ? '#ffe97a' : '#fff0a0', 0.95, false, e);
            }
          }
          this._hitSolarCores(p.x, p.z, rad, slashDmg);
          if (this.game.scenery) {
            this.game.scenery.damageArea(p.x, p.z, rad, this.game.fx, this.game.pickups, p, this.game.audio);
          }
        }
        this.shrineSlashLeft--;
      }
      return;
    }
    this.shrineT -= dt;
    if (this.shrineT <= 0) {
      const hasEnemy = this.nearest(p.x, p.z, os.r * 1.85) || (this.game.hazards && this.game.hazards.getActiveCores().length > 0);
      if (!hasEnemy) {
        this.shrineT = 0.4;
        return;
      }
      this.shrineT = 4.2;
      this.shrineSlashLeft = 6;
      this.shrineSlashTick = 0;
      if (this.game.pulseEnv) this.game.pulseEnv(0.24, 0x1c0818, 0.65, 0.35);
    }
  }

  fireGaze(p, st) {
    const list = this.game.enemies.list;
    let best = null;
    let bestScore = -1;
    const step = list.length > 40 ? Math.ceil(list.length / 24) : 1;
    for (let i = 0; i < list.length; i += step) {
      const e = list[i];
      if (!e.alive) continue;
      const d2 = (e.x - p.x) ** 2 + (e.z - p.z) ** 2;
      if (d2 > 12.5 * 12.5) continue;
      const near = this.game.enemies.grid.query(e.x, e.z, st.r);
      const score = near.length + (e.cfg.isBoss ? 3 : 0);
      if (score > bestScore) { bestScore = score; best = e; }
    }
    if (!best) best = this.nearest(p.x, p.z, 13.5);
    if (!best) return;

    if (p.playCast) p.playCast('gaze', best.x, best.z);
    let slot = null;
    for (let i = 0; i < this.gazeZones.length; i++) {
      if (!this.gazeZones[i].active) { slot = this.gazeZones[i]; break; }
      if (!slot || this.gazeZones[i].beatsLeft < slot.beatsLeft) slot = this.gazeZones[i];
    }
    if (!slot) return;
    slot.active = true;
    slot.x = best.x;
    slot.z = best.z;
    slot.r = st.r;
    slot.dmg = st.dmg;
    slot.slow = st.slow;
    slot.evolved = st.evolved;
    slot.color = st.color;
    slot.beatsLeft = st.beats;
    slot.totalBeats = st.beats;
    slot.beatGap = 0.42;
    slot.beatT = 0.05;
    slot.pulseT = 1;

    slot.eye.position.set(slot.x, 0.08, slot.z);
    slot.eye.material.color.setHex(st.color).multiplyScalar(1.25);
    slot.eye.visible = true;
    slot.ring.position.set(slot.x, 0.06, slot.z);
    slot.ring.material.color.setHex(st.color);
    slot.ring.visible = true;
  }

  updateGaze(dt) {
    const g = this.game;
    for (let i = 0; i < this.gazeZones.length; i++) {
      const gz = this.gazeZones[i];
      if (!gz.active) continue;
      if (gz.pulseT > 0) gz.pulseT = Math.max(0, gz.pulseT - dt * 4);

      if (gz.beatsLeft > 0) {
        gz.beatT -= dt;
        while (gz.beatT <= 0 && gz.beatsLeft > 0) {
          const isFinal = gz.beatsLeft === 1;
          gz.beatsLeft--;
          gz.beatT += gz.beatGap;
          gz.pulseT = 1;
          const beatDmg = (isFinal && gz.evolved) ? gz.dmg * 1.35 : gz.dmg;
          g.audio.play('gaze');
          g.fx.ring(gz.x, 0.16, gz.z, gz.color, gz.r, 0.4, 0.28);
          g.fx.addShake(isFinal && gz.evolved ? 0.30 : 0.12);

          const near = g.enemies.grid.query(gz.x, gz.z, gz.r + 1.0);
          for (let j = 0; j < near.length; j++) {
            const e = near[j];
            if (!e.alive) continue;
            const dx = e.x - gz.x, dz = e.z - gz.z;
            const rr = gz.r + e.radius;
            if (dx * dx + dz * dz > rr * rr) continue;
            if (isFinal && gz.evolved && !e.cfg.isBoss) {
              e.x = gz.x + dx * 0.45;
              e.z = gz.z + dz * 0.45;
            }
            e.slow = Math.max(e.slow, e.cfg.isBoss ? gz.slow * 0.35 : gz.slow);
            if (gz.evolved) {
              e.vulnT = Math.max(e.vulnT, 2.4);
              e.vulnMul = Math.max(e.vulnMul || 1, 1.3);
            }
            const died = g.enemies.damage(e, beatDmg, gz.x, gz.z, gz.evolved ? CRIT.evolvedBonus : 0);
            g.showDamage(e.x, e.size + 0.8, e.z, beatDmg, died ? '#ffe97a' : '#e0a6ff', isFinal ? 1.1 : 0.92, false, e);
          }
          this._hitSolarCores(gz.x, gz.z, gz.r, beatDmg);
          if (isFinal && gz.evolved) {
            g.fx.scorch(gz.x, gz.z, gz.r * 2.1, 4.5);
            g.fx.burst(gz.x, 0.7, gz.z, gz.color, 20, 10, 6);
            if (g.scenery) g.scenery.damageArea(gz.x, gz.z, gz.r, g.fx, g.pickups, g.player, g.audio);
          }
        }
      } else if (gz.pulseT <= 0.05) {
        gz.active = false;
        gz.eye.visible = false;
        gz.ring.visible = false;
        continue;
      }

      const eyeScale = gz.r * 1.15 * (0.9 + gz.pulseT * 0.28);
      gz.eye.scale.setScalar(eyeScale);
      gz.eye.material.opacity = 0.72 + gz.pulseT * 0.28;
      gz.ring.scale.setScalar(gz.r * 2.15);
      gz.ring.material.opacity = 0.45 + gz.pulseT * 0.4;
    }
  }

  /** 极限闪避反击齐射：朝四周射出 6 发高穿甲霓虹反击弹 */
  fireDashCounter(p) {
    const ps = p.wp.pulse > 0 ? this.pulseStats(p) : null;
    const dmg = Math.max(28, (ps ? ps.dmg : 28) * 1.45) * p.st.dmgMul;
    const st = { dmg, pierce: 3, evolved: true, color: 0x4de2ff };
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.25;
      this.spawnBullet(p.x, 0.95, p.z, Math.cos(a), Math.sin(a), st);
    }
  }

  reset() {
    for (const b of this.bullets) b.active = false;
    this.bulletBody.count = 0;
    this.bulletRing.count = 0;
    this.bulletHead.count = 0;
    this.bulletStreak.count = 0;
    this.bulletComet.count = 0;
    this.orbitBlade.count = 0;
    this.orbitGlow.count = 0;
    this.orbitArc.count = 0;
    this.orbitRing.visible = false;
    this.orbitCircle.visible = false;
    this.novaSpikes.count = 0;
    this.boltSegs.length = 0;
    this.boltCore.count = 0;
    this.boltHalo.count = 0;
    for (const n of this.novas) {
      n.life = 0;
      n.scorchLife = 0;
      n.band.visible = false;
      n.inner.visible = false;
      n.crack.visible = false;
      n.line.visible = false;
      n.dome.visible = false;
      n.rune.visible = false;
      n.scorch.visible = false;
    }
    for (const m of this.meteors) m.active = false;
    this.meteorBall.count = 0;
    this.meteorHalo.count = 0;
    for (const z of this.burnZones) {
      z.active = false;
      z.scorch.visible = false;
      z.ring.visible = false;
    }
    for (const s of this.constellationRings) {
      s.flash = 0;
      s.mesh.visible = false;
    }
    for (const gz of this.gazeZones) {
      gz.active = false;
      gz.eye.visible = false;
      gz.ring.visible = false;
    }
    this.timers.pulse = 0;
    this.timers.orbit = 0;
    this.timers.nova = 0;
    this.timers.bolt = 0;
    this.timers.meteor = 0;
    this.timers.gaze = 0;
    this.orbitAngle = 0;
    this.boltCycle = 0;
    this.shrineT = 4.2;
    this.shrineSlashLeft = 0;
    this.shrineSlashTick = 0;
  }
}
