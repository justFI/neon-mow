import * as THREE from '../vendor/three.min.js';
import { rand, TAU } from './util.js';
import { makeSpriteMaterial, poseSprite, SPRITE_TILT } from './sprites.js';
import { glowTexture, ringTexture } from './fx.js';

const ORB_CAP = 240;

let _xpTex = null;
function xpDiamondTexture() {
  if (_xpTex) return _xpTex;
  const S = 64, C = S / 2;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');

  // 外层径向柔光
  const rg = g.createRadialGradient(C, C, 2, C, C, 31);
  rg.addColorStop(0, 'rgba(255,255,255,0.65)');
  rg.addColorStop(0.42, 'rgba(255,255,255,0.28)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);

  // 清晰硬边菱形晶核
  g.beginPath();
  g.moveTo(C, 8);
  g.lineTo(50, C);
  g.lineTo(C, 56);
  g.lineTo(14, C);
  g.closePath();
  const body = g.createLinearGradient(14, 8, 50, 56);
  body.addColorStop(0, 'rgba(255,255,255,1)');
  body.addColorStop(0.55, 'rgba(235,248,255,0.95)');
  body.addColorStop(1, 'rgba(180,220,255,0.88)');
  g.fillStyle = body;
  g.fill();

  // 菱面切分：左上半片更亮，增添立体棱角感
  g.beginPath();
  g.moveTo(C, 8);
  g.lineTo(C, C);
  g.lineTo(14, C);
  g.closePath();
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fill();

  // 细白描边
  g.beginPath();
  g.moveTo(C, 8);
  g.lineTo(50, C);
  g.lineTo(C, 56);
  g.lineTo(14, C);
  g.closePath();
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.stroke();

  // 顶部高光点
  g.beginPath();
  g.arc(C - 3, 19, 3.2, 0, TAU);
  g.fillStyle = 'rgba(255,255,255,1)';
  g.fill();

  _xpTex = new THREE.CanvasTexture(c);
  _xpTex.colorSpace = THREE.SRGBColorSpace;
  return _xpTex;
}

export class Pickups {
  constructor(scene) {
    this.scene = scene;
    this._d = new THREE.Object3D();
    this._c = new THREE.Color();

    // 经验晶钻：程序化发光菱钻贴图 + InstancedMesh（支持三档分色与尺寸）
    const orbGeo = new THREE.PlaneGeometry(1, 1);
    const orbMat = new THREE.MeshBasicMaterial({
      map: xpDiamondTexture(),
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.orbMesh = new THREE.InstancedMesh(orbGeo, orbMat, ORB_CAP);
    this.orbMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbMesh.frustumCulled = false;
    this.orbMesh.count = 0;
    this.orbMesh.renderOrder = 4;
    this.orbMesh.setColorAt(0, this._c.setHex(0x4de2ff));
    this.scene.add(this.orbMesh);

    this.orbs = [];
    for (let i = 0; i < ORB_CAP; i++) {
      this.orbs.push({ active: false, forced: false, x: 0, z: 0, y: 0.35, vx: 0, vz: 0, val: 1, phase: 0, life: 0 });
    }

    this._ringGeo = new THREE.PlaneGeometry(1, 1);
    this._ringGeo.rotateX(-Math.PI / 2);
    this._spriteGeo = new THREE.PlaneGeometry(1, 1);

    this.chests = this._makePool(6, 'chest-front', 0xffd24a, 1.35, 1.85);
    this.hearts = this._makePool(6, 'heart-front', 0xff4d7a, 1.05, 1.45);
    this.magnets = this._makePool(4, 'magnet-front', 0x4de2ff, 1.2, 1.65);
    this.bombs = this._makePool(4, 'bomb-front', 0xff55cc, 1.2, 1.65);
  }

  _makePool(cap, spriteName, ringColor, size, ringSize) {
    const pool = [];
    const ringTex = ringTexture();
    for (let i = 0; i < cap; i++) {
      const mesh = new THREE.Mesh(this._spriteGeo, makeSpriteMaterial(spriteName));
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);

      const ring = new THREE.Mesh(
        this._ringGeo,
        new THREE.MeshBasicMaterial({
          map: ringTex,
          color: ringColor,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      ring.visible = false;
      ring.renderOrder = 2;
      this.scene.add(ring);

      pool.push({ mesh, ring, size, ringSize, x: 0, z: 0, active: false, phase: rand(0, TAU) });
    }
    return pool;
  }

  _spawnItem(pool, x, z) {
    for (let i = 0; i < pool.length; i++) {
      const it = pool[i];
      if (it.active) continue;
      it.active = true;
      it.x = x;
      it.z = z;
      it.phase = rand(0, TAU);
      it.mesh.visible = true;
      it.ring.visible = true;
      return true;
    }
    return false;
  }

  _hidePool(pool) {
    for (let i = 0; i < pool.length; i++) {
      const it = pool[i];
      it.active = false;
      it.mesh.visible = false;
      it.ring.visible = false;
    }
  }

  reset() {
    for (const o of this.orbs) { o.active = false; o.forced = false; }
    this.orbMesh.count = 0;
    this._hidePool(this.chests);
    this._hidePool(this.hearts);
    this._hidePool(this.magnets);
    this._hidePool(this.bombs);
  }

  dropXP(x, z, val) {
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      if (o.active) continue;
      o.active = true;
      o.forced = false;
      o.x = x + rand(-0.4, 0.4);
      o.z = z + rand(-0.4, 0.4);
      o.y = 0.35;
      o.vx = rand(-1.2, 1.2);
      o.vz = rand(-1.2, 1.2);
      o.val = val;
      o.life = 0;
      o.phase = rand(0, TAU);
      return;
    }
  }

  magnetAll() {
    for (let i = 0; i < this.orbs.length; i++) {
      if (this.orbs[i].active) this.orbs[i].forced = true;
    }
  }

  dropChest(x, z) { this._spawnItem(this.chests, x, z); }
  dropHeart(x, z) { this._spawnItem(this.hearts, x, z); }
  dropMagnet(x, z) { this._spawnItem(this.magnets, x, z); }
  dropBomb(x, z) { this._spawnItem(this.bombs, x, z); }

  getTrackables() {
    const out = [];
    for (let i = 0; i < this.chests.length; i++) {
      const c = this.chests[i];
      if (c.active) out.push({ x: c.x, z: c.z, kind: 'chest' });
    }
    for (let i = 0; i < this.magnets.length; i++) {
      const m = this.magnets[i];
      if (m.active) out.push({ x: m.x, z: m.z, kind: 'magnet' });
    }
    for (let i = 0; i < this.bombs.length; i++) {
      const b = this.bombs[i];
      if (b.active) out.push({ x: b.x, z: b.z, kind: 'bomb' });
    }
    return out;
  }

  _updatePool(pool, dt, player, attractDist, attractSpd, pickDist, onCollect) {
    for (let i = 0; i < pool.length; i++) {
      const it = pool[i];
      if (!it.active) continue;
      it.phase += dt * 3.2;
      const dx = player.x - it.x;
      const dz = player.z - it.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist < attractDist) {
        it.x += (dx / dist) * attractSpd * dt;
        it.z += (dz / dist) * attractSpd * dt;
      }
      if (dist < pickDist) {
        it.active = false;
        it.mesh.visible = false;
        it.ring.visible = false;
        onCollect(it);
        continue;
      }
      const bob = 0.08 + Math.sin(it.phase) * 0.12;
      poseSprite(this._d, it.x, it.z, it.size, it.size, 1, bob);
      it.mesh.matrix.copy(this._d.matrix);

      const rp = 1 + Math.sin(it.phase * 1.1) * 0.08;
      it.ring.position.set(it.x, 0.05, it.z);
      it.ring.scale.setScalar(it.ringSize * rp);
      it.ring.material.opacity = 0.62 + Math.sin(it.phase * 1.4) * 0.14;
    }
  }

  update(dt, player, game) {
    const magnet = player.st.magnet;
    let n = 0;
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      if (!o.active) continue;
      o.phase += dt * 4.2;

      const dx = player.x - o.x;
      const dz = player.z - o.z;
      const dist = Math.hypot(dx, dz) || 1;

      if (o.forced) {
        o.vx = (dx / dist) * 28;
        o.vz = (dz / dist) * 28;
      } else if (dist < magnet) {
        const pull = (1 - dist / magnet) * 22 + 6;
        o.vx += (dx / dist) * pull * dt;
        o.vz += (dz / dist) * pull * dt;
      } else {
        // 经验球永久追踪：基础速度必须高于玩家跑速（5），避免僵持漏拾
        const spd = Math.min(19, 6.4 + dist * 0.85);
        o.vx = (dx / dist) * spd;
        o.vz = (dz / dist) * spd;
      }

      o.life += dt;
      if (o.life > 16) { o.active = false; game.addXp(o.val); continue; }

      o.x += o.vx * dt;
      o.z += o.vz * dt;

      if (dist < 0.85) {
        o.active = false;
        game.addXp(o.val);
        game.audio.play('pick');
        continue;
      }

      let hex = 0x4de2ff;
      let sz = 0.58;
      if (o.val >= 40) { hex = 0xffd84d; sz = 1.05; }
      else if (o.val >= 8) { hex = 0xc678ff; sz = 0.78; }

      const bob = Math.sin(o.phase) * 0.08;
      const d = this._d;
      d.position.set(o.x, o.y + bob, o.z);
      d.rotation.set(SPRITE_TILT, 0, Math.sin(o.phase * 0.65) * 0.14);
      d.scale.set(sz, sz, 1);
      d.updateMatrix();
      this.orbMesh.setMatrixAt(n, d.matrix);
      this._c.setHex(hex).multiplyScalar(1.12);
      this.orbMesh.setColorAt(n, this._c);
      n++;
    }
    this.orbMesh.count = n;
    if (n > 0) {
      this.orbMesh.instanceMatrix.needsUpdate = true;
      if (this.orbMesh.instanceColor) this.orbMesh.instanceColor.needsUpdate = true;
    }

    this._updatePool(this.chests, dt, player, magnet + 1.6, 9, 1.5, () => game.openChest());
    this._updatePool(this.hearts, dt, player, magnet + 1.2, 8, 1.3, () => {
      player.heal(28);
      game.audio.play('pick');
      game.hud.toast('+28 HP');
    });
    this._updatePool(this.magnets, dt, player, magnet + 1.4, 9, 1.4, () => game.onPickupMagnet());
    this._updatePool(this.bombs, dt, player, magnet + 1.4, 9, 1.4, () => game.onPickupBomb());
  }
}
