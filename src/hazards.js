import * as THREE from '../vendor/three.min.js';
import { BOSS } from './config.js';
import { glowTexture } from './fx.js';
import { SPRITE_TILT } from './sprites.js';

const CAP = 300;
const LINE_CAP = 6;
const CIRCLE_CAP = 8;

/**
 * 敌方弹幕（BOSS 技能）与地面攻击预警（Telegraph）：
 * - 发光火球：白金炽核 + 叠光外晕双层合批（InstancedMesh）
 * - 地面预警：线条通道（warnLine）与圆形预警（warnCircle）池化渲染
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

  update(dt, player, onHit) {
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

    // 3) 更新弹幕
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
        if (player.hurt(b.dmg) && onHit) onHit(b.dmg, b.x, b.z);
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
