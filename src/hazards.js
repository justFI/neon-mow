import * as THREE from '../vendor/three.min.js';
import { BOSS } from './config.js';
import { glowTexture, shockRingTexture, runeTexture } from './fx.js';
import { SPRITE_TILT } from './sprites.js';

const CAP = 300;
const LINE_CAP = 6;
const CIRCLE_CAP = 18;
const SHOCK_CAP = 4;
const FISSURE_CAP = 18;
const BH_CAP = 2;
const CORE_CAP = 2;

/**
 * 敌方弹幕（BOSS 技能）与地面攻击预警（Telegraph）：
 * - 发光火球：白金炽核 + 叠光外晕双层合批（InstancedMesh）
 * - 地面预警：线条通道（warnLine）与圆形预警（warnCircle）池化渲染
 * - BOSS 特色招式：扩张震地环 / 裂地连爆线 / 引力黑洞 / 可反制烈焰魔核
 */
export class Hazards {
  constructor(scene) {
    this.scene = scene;
    const geo = new THREE.SphereGeometry(0.18, 8, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.0, 1.15),
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);

    const haloGeo = new THREE.PlaneGeometry(1.15, 1.15);
    const haloMat = new THREE.MeshBasicMaterial({
      map: glowTexture(),
      color: new THREE.Color(2.2, 0.42, 0.20),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, CAP);
    this.haloMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.haloMesh.frustumCulled = false;
    this.haloMesh.count = 0;
    scene.add(this.haloMesh);

    this.list = [];
    this._d = new THREE.Object3D();
    this._lastCtx = null;

    // 地面线形预警池
    this.linePool = [];
    const lineGeo = new THREE.PlaneGeometry(1, 1);
    lineGeo.rotateX(-Math.PI / 2);
    const borderPts = new Float32Array([
      -0.5, 0, -0.5,  0.5, 0, -0.5,
       0.5, 0, -0.5,  0.5, 0,  0.5,
       0.5, 0,  0.5, -0.5, 0,  0.5,
      -0.5, 0,  0.5, -0.5, 0, -0.5,
    ]);
    const borderGeo = new THREE.BufferGeometry();
    borderGeo.setAttribute('position', new THREE.BufferAttribute(borderPts, 3));
    for (let i = 0; i < LINE_CAP; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const outer = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({
        color: 0xff3b55, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      const border = new THREE.LineSegments(borderGeo, new THREE.LineBasicMaterial({
        color: 0xff5a70, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      const fill = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({
        color: 0xff3b55, transparent: true, opacity: 0.35,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      group.add(outer, border, fill);
      scene.add(group);
      this.linePool.push({ active: false, t: 0, dur: 0.65, length: 1, width: 1, group, outer, border, fill });
    }

    // 地面圆形预警池
    this.circlePool = [];
    const ringGeo = new THREE.RingGeometry(0.90, 1.0, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const fillCircleGeo = new THREE.CircleGeometry(1, 36);
    fillCircleGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < CIRCLE_CAP; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color: 0xff3b55, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      const fill = new THREE.Mesh(fillCircleGeo, new THREE.MeshBasicMaterial({
        color: 0xff3b55, transparent: true, opacity: 0.25,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      group.add(ring, fill);
      scene.add(group);
      this.circlePool.push({ active: false, t: 0, dur: 0.5, r: 1, group, ring, fill });
    }

    // 1) 扩张震地环池
    this.shockwaves = [];
    const shockLipGeo = new THREE.RingGeometry(0.86, 1.0, 64);
    shockLipGeo.rotateX(-Math.PI / 2);
    const shockBandGeo = new THREE.PlaneGeometry(1, 1);
    shockBandGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < SHOCK_CAP; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const ring = new THREE.Mesh(shockLipGeo, new THREE.MeshBasicMaterial({
        color: 0xffaa60, transparent: true, opacity: 0.95,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      }));
      const band = new THREE.Mesh(shockBandGeo, new THREE.MeshBasicMaterial({
        map: shockRingTexture(), color: 0xff6a2a, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      }));
      band.position.y = -0.01;
      group.add(ring, band);
      group.renderOrder = 5;
      scene.add(group);
      this.shockwaves.push({
        active: false, x: 0, z: 0, r: 0.6, maxR: 12, speed: 7, dmg: 20,
        hitPlayer: false, lastSceneryR: 0, group, ring, band,
      });
    }

    // 2) 裂地连爆节点池
    this.fissures = [];
    for (let i = 0; i < FISSURE_CAP; i++) {
      this.fissures.push({ active: false, x: 0, z: 0, t: 0, r: 1.5, dmg: 20 });
    }

    // 3) 引力黑洞池
    this.blackHoles = [];
    const bhGeo = new THREE.SphereGeometry(0.85, 14, 10);
    const bhDiscGeo = new THREE.PlaneGeometry(3.2, 3.2);
    bhDiscGeo.rotateX(-Math.PI / 2);
    const bhOuterGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    bhOuterGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < BH_CAP; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const sphere = new THREE.Mesh(bhGeo, new THREE.MeshBasicMaterial({ color: 0x05020a }));
      sphere.position.y = 0.9;
      const disc = new THREE.Mesh(bhDiscGeo, new THREE.MeshBasicMaterial({
        map: runeTexture(), color: 0xb968ff, transparent: true, opacity: 0.85,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      }));
      disc.position.y = 0.12;
      const outer = new THREE.Mesh(bhOuterGeo, new THREE.MeshBasicMaterial({
        color: 0xff4fb0, transparent: true, opacity: 0.65,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      }));
      outer.position.y = 0.08;
      group.add(sphere, disc, outer);
      scene.add(group);
      this.blackHoles.push({
        active: false, x: 0, z: 0, pullR: 13, pullForce: 3.5, t: 0, dur: 3,
        blastR: 5.4, dmg: 30, trailT: 0, group, sphere, disc, outer,
      });
    }

    // 4) 可反制烈焰魔核池（对应 "Cut the Sun"）
    this.solarCores = [];
    const coreGeo = new THREE.SphereGeometry(0.62, 12, 10);
    const coreRuneGeo = new THREE.PlaneGeometry(2.6, 2.6);
    coreRuneGeo.rotateX(-Math.PI / 2);
    const coreHpGeo = new THREE.RingGeometry(0.88, 1.0, 40);
    coreHpGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < CORE_CAP; i++) {
      const group = new THREE.Group();
      group.visible = false;
      const sphere = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.2, 1.65, 0.55), toneMapped: false,
      }));
      sphere.position.y = 1.05;
      const corona = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffa030, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      corona.position.y = 1.05;
      corona.scale.set(3.2, 3.2, 1);
      const rune = new THREE.Mesh(coreRuneGeo, new THREE.MeshBasicMaterial({
        map: runeTexture(), color: 0xffd24a, transparent: true, opacity: 0.78,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      }));
      rune.position.y = 0.11;
      const hpRing = new THREE.Mesh(coreHpGeo, new THREE.MeshBasicMaterial({
        color: 0xffe47a, transparent: true, opacity: 0.92,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      }));
      hpRing.position.y = 0.09;
      group.add(sphere, corona, rune, hpRing);
      scene.add(group);
      this.solarCores.push({
        active: false, state: 'active', x: 0, z: 0, y: 1.05, boss: null,
        hp: 100, maxHp: 100, speed: 3.4, r: 0.95, dmg: 26, blastR: 4.2,
        life: 6.5, retLife: 0.85, trailT: 0, propT: 0,
        group, sphere, corona, rune, hpRing,
      });
    }
  }

  reset() {
    this.list.length = 0;
    this.mesh.count = 0;
    this.haloMesh.count = 0;
    for (let i = 0; i < this.linePool.length; i++) {
      this.linePool[i].active = false;
      this.linePool[i].group.visible = false;
    }
    for (let i = 0; i < this.circlePool.length; i++) {
      this.circlePool[i].active = false;
      this.circlePool[i].group.visible = false;
    }
    for (let i = 0; i < this.shockwaves.length; i++) {
      this.shockwaves[i].active = false;
      this.shockwaves[i].group.visible = false;
    }
    for (let i = 0; i < this.fissures.length; i++) {
      this.fissures[i].active = false;
    }
    for (let i = 0; i < this.blackHoles.length; i++) {
      this.blackHoles[i].active = false;
      this.blackHoles[i].group.visible = false;
    }
    for (let i = 0; i < this.solarCores.length; i++) {
      this.solarCores[i].active = false;
      this.solarCores[i].group.visible = false;
    }
  }

  /** 地面线形预警通道 */
  warnLine(x, z, angle, length, width, dur = 0.65) {
    let slot = null;
    for (let i = 0; i < this.linePool.length; i++) {
      if (!this.linePool[i].active) { slot = this.linePool[i]; break; }
      if (!slot || this.linePool[i].t < slot.t) slot = this.linePool[i];
    }
    if (!slot) return;
    slot.active = true;
    slot.dur = Math.max(0.05, dur);
    slot.t = slot.dur;
    slot.length = length;
    slot.width = width;
    slot.group.position.set(x, 0.08, z);
    slot.group.rotation.set(0, -angle, 0);
    slot.outer.position.set(length * 0.5, 0, 0);
    slot.outer.scale.set(length, 1, width);
    slot.border.position.set(length * 0.5, 0.002, 0);
    slot.border.scale.set(length, 1, width);
    slot.fill.position.set(0, 0.004, 0);
    slot.fill.scale.set(0.01, 1, width * 0.92);
    slot.fill.material.opacity = 0.22;
    slot.group.visible = true;
  }

  /** 地面圆形预警 */
  warnCircle(x, z, r, dur = 0.5, color = 0xff3b55) {
    let slot = null;
    for (let i = 0; i < this.circlePool.length; i++) {
      if (!this.circlePool[i].active) { slot = this.circlePool[i]; break; }
      if (!slot || this.circlePool[i].t < slot.t) slot = this.circlePool[i];
    }
    if (!slot) return;
    slot.active = true;
    slot.dur = Math.max(0.05, dur);
    slot.t = slot.dur;
    slot.r = r;
    slot.group.position.set(x, 0.08, z);
    slot.ring.material.color.setHex(color);
    slot.fill.material.color.setHex(color);
    slot.ring.scale.setScalar(r);
    slot.fill.scale.setScalar(0.01);
    slot.fill.material.opacity = 0.18;
    slot.group.visible = true;
  }

  /** 环形弹幕 */
  ring(x, z, n, speed, dmg, offset = 0) {
    for (let i = 0; i < n; i++) {
      if (this.list.length >= CAP) break;
      const a = offset + (i / n) * Math.PI * 2;
      this.list.push({
        x, z,
        vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
        life: BOSS.bulletLife, dmg, r: 0.32,
      });
    }
  }

  /** 扇形瞄准弹幕 */
  fan(x, z, tx, tz, n, spread, speed, dmg) {
    const base = Math.atan2(tz - z, tx - x);
    for (let i = 0; i < n; i++) {
      if (this.list.length >= CAP) break;
      const a = base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread);
      this.list.push({
        x, z,
        vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
        life: BOSS.bulletLife, dmg, r: 0.32,
      });
    }
  }

  /** 1) 扩张震地环 */
  shockwave(x, z, maxR = BOSS.shockMaxR, speed = BOSS.shockSpeed, dmg = BOSS.shockDmg, color = 0xff6a2a) {
    let slot = null;
    for (let i = 0; i < this.shockwaves.length; i++) {
      if (!this.shockwaves[i].active) { slot = this.shockwaves[i]; break; }
      if (!slot || (this.shockwaves[i].maxR - this.shockwaves[i].r) < (slot.maxR - slot.r)) slot = this.shockwaves[i];
    }
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.r = 0.7;
    slot.maxR = maxR;
    slot.speed = speed;
    slot.dmg = dmg;
    slot.hitPlayer = false;
    slot.lastSceneryR = 0;
    slot.group.position.set(x, 0.08, z);
    slot.ring.material.color.setHex(color);
    slot.band.material.color.setHex(color);
    slot.ring.scale.setScalar(slot.r);
    slot.band.scale.setScalar((slot.r / 0.913) * 2);
    slot.group.visible = true;
  }

  /** 2) 裂地连爆线 */
  fissureLine(x, z, angle, count = BOSS.fissureCount, step = BOSS.fissureStep, radius = BOSS.fissureR, startDelay = 0.55, stepDelay = 0.14, dmg = BOSS.fissureDmg) {
    const totalLen = count * step + radius;
    this.warnLine(x, z, angle, totalLen, radius * 1.9, startDelay + (count - 1) * stepDelay * 0.6);
    const ca = Math.cos(angle), sa = Math.sin(angle);
    for (let i = 0; i < count; i++) {
      let slot = null;
      for (let j = 0; j < this.fissures.length; j++) {
        if (!this.fissures[j].active) { slot = this.fissures[j]; break; }
      }
      if (!slot) break;
      const d = (i + 1) * step;
      const nx = x + ca * d;
      const nz = z + sa * d;
      const delay = startDelay + i * stepDelay;
      slot.active = true;
      slot.x = nx;
      slot.z = nz;
      slot.t = delay;
      slot.r = radius;
      slot.dmg = dmg;
      this.warnCircle(nx, nz, radius, delay, 0xff5a2a);
    }
  }

  /** 3) 引力黑洞 */
  blackHole(x, z, pullR = BOSS.blackHolePullR, pullForce = BOSS.blackHolePull, dur = BOSS.blackHoleDur, blastR = BOSS.blackHoleBlastR, dmg = BOSS.blackHoleDmg) {
    let slot = null;
    for (let i = 0; i < this.blackHoles.length; i++) {
      if (!this.blackHoles[i].active) { slot = this.blackHoles[i]; break; }
      if (!slot || this.blackHoles[i].t < slot.t) slot = this.blackHoles[i];
    }
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.pullR = pullR;
    slot.pullForce = pullForce;
    slot.t = dur;
    slot.dur = dur;
    slot.blastR = blastR;
    slot.dmg = dmg;
    slot.trailT = 0;
    slot.group.position.set(x, 0, z);
    slot.outer.scale.setScalar(blastR);
    slot.group.visible = true;
  }

  /** 4) 可反制烈焰魔核 */
  solarCore(x, z, boss, hp, speed = BOSS.coreSpeed, radius = BOSS.coreR, dmg = BOSS.coreDmg, blastR = BOSS.coreBlastR) {
    let slot = null;
    for (let i = 0; i < this.solarCores.length; i++) {
      if (!this.solarCores[i].active) { slot = this.solarCores[i]; break; }
      if (!slot || this.solarCores[i].life < slot.life) slot = this.solarCores[i];
    }
    if (!slot) return null;
    slot.active = true;
    slot.state = 'active';
    slot.x = x;
    slot.z = z;
    slot.y = 1.05;
    slot.boss = boss;
    slot.hp = Math.max(1, hp);
    slot.maxHp = Math.max(1, hp);
    slot.speed = speed;
    slot.r = radius;
    slot.dmg = dmg;
    slot.blastR = blastR;
    slot.life = 6.5;
    slot.retLife = 0.85;
    slot.trailT = 0;
    slot.propT = 0;
    slot.sphere.material.color.setRGB(2.2, 1.65, 0.55);
    slot.corona.material.color.setHex(0xffa030);
    slot.rune.material.color.setHex(0xffd24a);
    slot.hpRing.material.color.setHex(0xffe47a);
    slot.hpRing.scale.setScalar(radius * 1.45);
    slot.group.position.set(x, 0, z);
    slot.group.visible = true;
    return slot;
  }

  _breakCore(core, method, ctx) {
    if (!core || !core.active || core.state !== 'active') return;
    core.state = 'returning';
    core.retLife = 0.85;
    core.sphere.material.color.setRGB(1.1, 2.3, 2.6);
    core.corona.material.color.setHex(0x6ff8ff);
    core.rune.material.color.setHex(0x6ff8ff);
    core.hpRing.material.color.setHex(0x6ff8ff);
    if (ctx && ctx.fx) {
      ctx.fx.slash(core.x, 1.0, core.z, 0.68, 7.8, 0.44, 0xffe47a, 0.28);
      ctx.fx.slash(core.x, 1.0, core.z, -0.88, 7.8, 0.36, 0xffffff, 0.24);
      ctx.fx.ring(core.x, 0.25, core.z, 0xffe47a, 0.6, 3.8, 0.32);
      ctx.fx.burst(core.x, 1.0, core.z, 0xffdf7a, 20, 12, 6);
    }
    if (ctx && ctx.onCoreBroken) ctx.onCoreBroken(core, method);
  }

  damageCore(core, dmg, ctx = null) {
    if (!core || !core.active || core.state !== 'active') return false;
    core.hp -= dmg;
    if (core.hp <= 0) {
      core.hp = 0;
      this._breakCore(core, 'weapons', ctx || this._lastCtx);
    }
    return true;
  }

  getActiveCores() {
    const out = [];
    for (let i = 0; i < this.solarCores.length; i++) {
      if (this.solarCores[i].active && this.solarCores[i].state === 'active') out.push(this.solarCores[i]);
    }
    return out;
  }

  getTrackables() {
    const out = [];
    for (let i = 0; i < this.solarCores.length; i++) {
      const c = this.solarCores[i];
      if (c.active && c.state === 'active') out.push({ x: c.x, z: c.z, kind: 'core' });
    }
    return out;
  }

  hasActiveBlackHole() {
    for (let i = 0; i < this.blackHoles.length; i++) {
      if (this.blackHoles[i].active) return true;
    }
    return false;
  }

  update(dt, player, onHit, ctx = {}) {
    this._lastCtx = ctx;

    // 1) 更新地面线形预警
    for (let i = 0; i < this.linePool.length; i++) {
      const w = this.linePool[i];
      if (!w.active) continue;
      w.t -= dt;
      if (w.t <= 0) {
        w.active = false;
        w.group.visible = false;
        continue;
      }
      const prog = Math.min(1, Math.max(0, 1 - w.t / w.dur));
      const curLen = Math.max(0.01, w.length * prog);
      w.fill.position.set(curLen * 0.5, 0.004, 0);
      w.fill.scale.set(curLen, 1, w.width * 0.92);
      w.fill.material.opacity = 0.22 + 0.45 * prog;
      w.border.material.opacity = 0.65 + 0.35 * prog;
    }

    // 2) 更新地面圆形预警
    for (let i = 0; i < this.circlePool.length; i++) {
      const w = this.circlePool[i];
      if (!w.active) continue;
      w.t -= dt;
      if (w.t <= 0) {
        w.active = false;
        w.group.visible = false;
        continue;
      }
      const prog = Math.min(1, Math.max(0, 1 - w.t / w.dur));
      w.fill.scale.setScalar(Math.max(0.01, w.r * prog));
      w.fill.material.opacity = 0.18 + 0.36 * prog;
      w.ring.material.opacity = 0.65 + 0.35 * prog;
    }

    // 3) 扩张震地环
    for (let i = 0; i < this.shockwaves.length; i++) {
      const w = this.shockwaves[i];
      if (!w.active) continue;
      w.r += w.speed * dt;
      if (w.r >= w.maxR) {
        w.active = false;
        w.group.visible = false;
        continue;
      }
      const fade = Math.max(0, 1 - Math.pow(w.r / w.maxR, 1.8));
      w.ring.scale.setScalar(w.r);
      w.ring.material.opacity = 0.95 * fade;
      w.band.scale.setScalar((w.r / 0.913) * 2);
      w.band.material.opacity = 0.90 * fade;

      const dist = Math.hypot(player.x - w.x, player.z - w.z);
      if (!w.hitPlayer && Math.abs(dist - w.r) < 0.85) {
        if (player.dashT > 0) {
          w.hitPlayer = true;
          if (ctx.onPerfectDash) ctx.onPerfectDash(player.x, player.z);
        } else if (player.hurt(w.dmg)) {
          w.hitPlayer = true;
          if (onHit) onHit(w.dmg, player.x, player.z);
        }
      }
      if (ctx.scenery && w.r - w.lastSceneryR >= 2.2) {
        w.lastSceneryR = w.r;
        ctx.scenery.damageArea(w.x, w.z, w.r, ctx.fx, ctx.pickups, player, ctx.audio);
      }
    }

    // 4) 裂地连爆节点
    for (let i = 0; i < this.fissures.length; i++) {
      const f = this.fissures[i];
      if (!f.active) continue;
      f.t -= dt;
      if (f.t > 0) continue;
      f.active = false;
      if (ctx.fx) {
        ctx.fx.ring(f.x, 0.2, f.z, 0xff6e3a, 0.3, f.r * 1.25, 0.34);
        ctx.fx.burst(f.x, 0.5, f.z, 0xff5a2a, 14, 9, 10);
        ctx.fx.scorch(f.x, f.z, f.r * 2.1, 4.5);
        ctx.fx.addShake(0.22);
      }
      if (ctx.audio) ctx.audio.play('slam');
      if (ctx.scenery) ctx.scenery.damageArea(f.x, f.z, f.r, ctx.fx, ctx.pickups, player, ctx.audio);
      const dx = player.x - f.x, dz = player.z - f.z;
      const rr = f.r + 0.45;
      if (dx * dx + dz * dz <= rr * rr) {
        if (player.dashT > 0) {
          if (ctx.onPerfectDash) ctx.onPerfectDash(f.x, f.z);
        } else if (player.hurt(f.dmg)) {
          if (onHit) onHit(f.dmg, f.x, f.z);
        }
      }
    }

    // 5) 引力黑洞
    for (let i = 0; i < this.blackHoles.length; i++) {
      const bh = this.blackHoles[i];
      if (!bh.active) continue;
      bh.t -= dt;
      bh.disc.rotation.y += dt * 2.8;
      const prog = Math.min(1, Math.max(0, 1 - bh.t / bh.dur));
      const pulse = 1 + Math.sin(prog * 22) * 0.09;
      bh.sphere.scale.setScalar((0.8 + prog * 0.45) * pulse);
      bh.outer.material.opacity = 0.45 + 0.45 * Math.sin(prog * 28) * 0.5 + 0.2 * prog;

      const pdx = bh.x - player.x, pdz = bh.z - player.z;
      const pdist = Math.hypot(pdx, pdz) || 1;
      if (bh.t > 0) {
        if (pdist < bh.pullR && pdist > 0.8) {
          const pull = bh.pullForce * (player.dashT > 0 ? 0.35 : 1) * dt;
          player.x += (pdx / pdist) * pull;
          player.z += (pdz / pdist) * pull;
          if (player.group) player.group.position.set(player.x, 0, player.z);
        }
        if (ctx.enemies) {
          const list = ctx.enemies.list;
          const pr2 = bh.pullR * bh.pullR;
          for (let j = 0; j < list.length; j++) {
            const e = list[j];
            if (!e.alive || e.cfg.isBoss) continue;
            const edx = bh.x - e.x, edz = bh.z - e.z;
            const d2 = edx * edx + edz * edz;
            if (d2 < pr2 && d2 > 0.5) {
              const ed = Math.sqrt(d2);
              const ep = bh.pullForce * 1.15 * dt;
              e.x += (edx / ed) * ep;
              e.z += (edz / ed) * ep;
            }
          }
        }
        bh.trailT -= dt;
        if (bh.trailT <= 0 && ctx.fx) {
          bh.trailT = 0.05;
          const a = Math.random() * Math.PI * 2;
          const rr = 2.5 + Math.random() * 5.0;
          ctx.fx.trail(bh.x + Math.cos(a) * rr, 0.5, bh.z + Math.sin(a) * rr, 0xb968ff, 0.35, 0.9);
        }
        continue;
      }

      // 引爆坍缩
      bh.active = false;
      bh.group.visible = false;
      if (ctx.fx) {
        ctx.fx.ring(bh.x, 0.24, bh.z, 0xff4fb0, 0.8, bh.blastR * 1.25, 0.55);
        ctx.fx.ring(bh.x, 0.30, bh.z, 0xffffff, 0.4, bh.blastR * 0.85, 0.40);
        ctx.fx.burst(bh.x, 1.0, bh.z, 0xc46bff, 34, 14, 5);
        ctx.fx.flash(bh.x, 1.1, bh.z, 0xff80df, bh.blastR * 1.1, 0.32);
        ctx.fx.scorch(bh.x, bh.z, bh.blastR * 2.1, 6.0);
        ctx.fx.addShake(0.9);
      }
      if (ctx.audio) ctx.audio.play('blackhole');
      if (ctx.scenery) ctx.scenery.damageArea(bh.x, bh.z, bh.blastR, ctx.fx, ctx.pickups, player, ctx.audio);
      if (ctx.enemies) {
        const near = ctx.enemies.grid.query(bh.x, bh.z, bh.blastR + 1);
        const br2 = bh.blastR * bh.blastR;
        for (let j = 0; j < near.length; j++) {
          const e = near[j];
          if (!e.alive || e.cfg.isBoss) continue;
          const edx = e.x - bh.x, edz = e.z - bh.z;
          if (edx * edx + edz * edz <= br2) {
            ctx.enemies.damage(e, bh.dmg * 1.5, bh.x, bh.z);
          }
        }
      }
      if (pdist <= bh.blastR + 0.45) {
        if (player.dashT > 0) {
          if (ctx.onPerfectDash) ctx.onPerfectDash(bh.x, bh.z);
        } else if (player.hurt(bh.dmg)) {
          if (onHit) onHit(bh.dmg, bh.x, bh.z);
        }
      }
    }

    // 6) 可反制烈焰魔核
    for (let i = 0; i < this.solarCores.length; i++) {
      const c = this.solarCores[i];
      if (!c.active) continue;
      c.rune.rotation.y += dt * 3.0;
      const pulse = 1 + Math.sin((c.life + c.retLife) * 12) * 0.1;
      c.sphere.scale.setScalar(pulse);

      if (c.state === 'active') {
        c.life -= dt;
        const dx = player.x - c.x, dz = player.z - c.z;
        const dist = Math.hypot(dx, dz) || 1;
        c.x += (dx / dist) * c.speed * dt;
        c.z += (dz / dist) * c.speed * dt;
        c.group.position.set(c.x, 0, c.z);

        const hpRatio = Math.max(0.18, c.hp / c.maxHp);
        c.hpRing.scale.setScalar(c.r * 1.45 * hpRatio);

        c.trailT -= dt;
        if (c.trailT <= 0 && ctx.fx) {
          c.trailT = 0.04;
          ctx.fx.trail(c.x, 0.7, c.z, 0xff9a30, 0.28, 1.0);
        }
        c.propT -= dt;
        if (c.propT <= 0 && ctx.scenery) {
          c.propT = 0.2;
          ctx.scenery.damageArea(c.x, c.z, c.r + 0.4, ctx.fx, ctx.pickups, player, ctx.audio);
        }

        // 闪现贴脸斩断反制！
        if (player.dashT > 0 && dist < c.r + 1.45) {
          this._breakCore(c, 'parry', ctx);
          continue;
        }
        if (dist < c.r + 0.5 || c.life <= 0) {
          c.active = false;
          c.group.visible = false;
          if (ctx.fx) {
            ctx.fx.ring(c.x, 0.22, c.z, 0xff7030, 0.5, c.blastR * 1.2, 0.42);
            ctx.fx.burst(c.x, 1.0, c.z, 0xff9030, 26, 12, 8);
            ctx.fx.flash(c.x, 1.1, c.z, 0xffc060, c.blastR, 0.25);
            ctx.fx.scorch(c.x, c.z, c.blastR * 2.1, 5.0);
            ctx.fx.addShake(0.55);
          }
          if (ctx.audio) ctx.audio.play('slam');
          if (ctx.scenery) ctx.scenery.damageArea(c.x, c.z, c.blastR, ctx.fx, ctx.pickups, player, ctx.audio);
          if (dist <= c.blastR + 0.45) {
            if (player.dashT > 0) {
              if (ctx.onPerfectDash) ctx.onPerfectDash(c.x, c.z);
            } else if (player.hurt(c.dmg)) {
              if (onHit) onHit(c.dmg, c.x, c.z);
            }
          }
        }
      } else {
        // returning: 飞回 BOSS 破防反炸
        c.retLife -= dt;
        if (!c.boss || !c.boss.alive) {
          c.active = false;
          c.group.visible = false;
          continue;
        }
        const dx = c.boss.x - c.x, dz = c.boss.z - c.z;
        const dist = Math.hypot(dx, dz) || 1;
        const spd = 28;
        c.x += (dx / dist) * spd * dt;
        c.z += (dz / dist) * spd * dt;
        c.group.position.set(c.x, 0, c.z);
        if (ctx.fx) ctx.fx.trail(c.x, 0.9, c.z, 0x6ff8ff, 0.22, 1.1);

        if (dist <= (c.boss.radius || 1.4) + 0.9 || c.retLife <= 0) {
          c.active = false;
          c.group.visible = false;
          if (ctx.onCoreHitBoss) ctx.onCoreHitBoss(c);
        }
      }
    }

    // 7) 更新弹幕
    const out = [];
    let n = 0;
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      b.x += b.vx * dt;
      b.z += b.vz * dt;

      const dx = b.x - player.x, dz = b.z - player.z;
      const rr = b.r + 0.5;
      if (dx * dx + dz * dz < rr * rr) {
        if (player.dashT > 0) {
          if (ctx.onPerfectDash) ctx.onPerfectDash(b.x, b.z);
        } else if (player.hurt(b.dmg) && onHit) {
          onHit(b.dmg, b.x, b.z);
        }
        continue;
      }
      if (dx * dx + dz * dz > 2500) continue; // 离玩家 50 单位外回收

      out.push(b);
      if (n < CAP) {
        const d = this._d;
        const pulse = 1 + Math.sin(b.life * 14) * 0.1;
        d.position.set(b.x, 0.75, b.z);
        d.rotation.set(0, 0, 0);
        d.scale.setScalar(pulse);
        d.updateMatrix();
        this.mesh.setMatrixAt(n, d.matrix);

        d.rotation.set(SPRITE_TILT, 0, 0);
        d.scale.setScalar(1 + Math.sin(b.life * 14) * 0.15);
        d.updateMatrix();
        this.haloMesh.setMatrixAt(n, d.matrix);
        n++;
      }
    }
    this.list = out;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.haloMesh.count = n;
    this.haloMesh.instanceMatrix.needsUpdate = true;
  }
}
