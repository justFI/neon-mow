import * as THREE from '../vendor/three.min.js';
import { rand, TAU } from './util.js';
import { glowTexture } from './fx.js';
import { makeSpriteMaterial, poseSprite } from './sprites.js';

const TILE = 46;          // 环绕平铺周期
const DUST_N = 240;
const BUSH_N = 26;
const ROCK_N = 18;
const CRYSTAL_N = 16;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * 场景氛围层（卡通草地版）：
 * - 萤火虫：缓慢上浮的微光点，随玩家位置平铺回绕（无限场景）
 * - 灌木 / 石头：three.js 预渲染的 2D 立绘，落地摆放，回绕复用
 * - 光域：玩家脚下的淡绿径向光，让脚下草地更通透
 * - 主题：随 BOSS 波次换章节时，萤火虫/光域/道具染色与密度平滑过渡（地面贴图由 game.js 换）
 */
export class Scenery {
  constructor(scene) {
    this.scene = scene;

    // ---- 萤火虫 ----
    const pos = new Float32Array(DUST_N * 3);
    for (let i = 0; i < DUST_N; i++) {
      pos[i * 3] = rand(-TILE / 2, TILE / 2);
      pos[i * 3 + 1] = rand(0.2, 7);
      pos[i * 3 + 2] = rand(-TILE / 2, TILE / 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xc8f09a, size: 0.09, sizeAttenuation: true,
      transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.dust.frustumCulled = false;
    scene.add(this.dust);
    this.t = 0;

    // ---- 灌木 / 石头 / 水晶 ----
    this.props = [];
    this.propMeshes = {};
    for (const [key, file, n] of [['bush', 'bush-front', BUSH_N], ['rock', 'rock-front', ROCK_N], ['crystal', 'crystal-front', CRYSTAL_N]]) {
      const mesh = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1, 1), makeSpriteMaterial(file), n
      );
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.propMeshes[key] = mesh;
    }
    this.propMeshes.crystal.material.color.setRGB(1.12, 0.94, 1.2);
    for (let i = 0; i < BUSH_N; i++) {
      this.props.push({ type: 'bush', idx: i, bx: rand(-TILE / 2, TILE / 2), bz: rand(-TILE / 2, TILE / 2), s: rand(1.0, 1.8), phase: rand(0, TAU), vis: 1, broken: false });
    }
    for (let i = 0; i < ROCK_N; i++) {
      this.props.push({ type: 'rock', idx: i, bx: rand(-TILE / 2, TILE / 2), bz: rand(-TILE / 2, TILE / 2), s: rand(0.8, 1.5), phase: 0, vis: 1, broken: false });
    }
    for (let i = 0; i < CRYSTAL_N; i++) {
      this.props.push({ type: 'crystal', idx: i, bx: rand(-TILE / 2, TILE / 2), bz: rand(-TILE / 2, TILE / 2), s: rand(1.1, 1.9), phase: rand(0, TAU), vis: 0, broken: false });
    }
    this._d = new THREE.Object3D();
    this._dropCd = 0;

    // ---- 光域 ----
    this.pool = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 17),
      new THREE.MeshBasicMaterial({
        map: glowTexture(), color: 0x2f6a3a, transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
    );
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.y = 0.012;
    scene.add(this.pool);

    // ---- 主题过渡状态（颜色逐帧插值，换章节时不会硬跳） ----
    this.cur = {
      dust: this.dust.material.color.clone(),
      pool: this.pool.material.color.clone(),
      prop: new THREE.Color(0xffffff),
    };
    this.tgt = {
      dust: this.cur.dust.clone(),
      pool: this.cur.pool.clone(),
      prop: this.cur.prop.clone(),
    };
    this.ratio = { bush: 1, rock: 1, crystal: 0 };
    this.tRatio = { bush: 1, rock: 1, crystal: 0 };
    this.bushN = BUSH_N;
    this.rockN = ROCK_N;
    this.crystalN = CRYSTAL_N;
  }

  reset() {
    this._dropCd = 0;
    for (const p of this.props) p.broken = false;
  }

  /**
   * 换主题：instant 为 true 时立刻生效（开局重置）；否则约 1 秒平滑过渡。
   * 地面贴图由 game.js 负责，这里只管氛围层（萤火虫/光域/道具）。
   */
  setTheme(theme, instant = false) {
    if (!theme) return;
    this.tgt.dust.set(theme.dust);
    this.tgt.pool.set(theme.pool);
    this.tgt.prop.set(theme.propTint == null ? 0xffffff : theme.propTint);
    this.tRatio.bush = clamp01(theme.bush == null ? 1 : theme.bush);
    this.tRatio.rock = clamp01(theme.rock == null ? 1 : theme.rock);
    this.tRatio.crystal = clamp01(theme.crystal == null ? 0 : theme.crystal);
    if (instant) {
      this.cur.dust.copy(this.tgt.dust);
      this.cur.pool.copy(this.tgt.pool);
      this.cur.prop.copy(this.tgt.prop);
      this.ratio.bush = this.tRatio.bush;
      this.ratio.rock = this.tRatio.rock;
      this.ratio.crystal = this.tRatio.crystal;
      const vb = Math.round(BUSH_N * this.ratio.bush);
      const vr = Math.round(ROCK_N * this.ratio.rock);
      const vc = Math.round(CRYSTAL_N * this.ratio.crystal);
      for (const p of this.props) {
        p.broken = false;
        const lim = p.type === 'bush' ? vb : p.type === 'rock' ? vr : vc;
        p.vis = p.idx < lim ? 1 : 0;
      }
    }
  }

  /** 伪物理破坏：爆炸/陨石/冲撞扫过灌木/石头/水晶时爆碎成粒，并在回绕到视野外时复原 */
  damageArea(x, z, r, fx, pickups = null, player = null, audio = null) {
    const PROP_COL = { bush: 0x55d678, rock: 0x9aa8b8, crystal: 0xd87aff };
    let hitAny = false;
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i];
      if (p.broken || p.vis <= 0.35) continue;
      const dx = p.bx - x, dz = p.bz - z;
      const rr = r + p.s * 0.5;
      if (dx * dx + dz * dz > rr * rr) continue;
      p.broken = true;
      p.vis = 0;
      hitAny = true;
      if (fx) {
        const col = PROP_COL[p.type] || 0x9aa8b8;
        fx.burst(p.bx, 0.55, p.bz, col, 7, 7.5, 11);
        if (p.type === 'crystal') fx.spark(p.bx, 0.85, p.bz, 0xf2b6ff, 1.3, 0.22);
      }
      if (pickups && this._dropCd <= 0) {
        if (p.type === 'crystal') {
          const roll = Math.random();
          if (player && player.hp < player.maxHp * 0.72 && roll < 0.07) {
            pickups.dropHeart(p.bx, p.bz);
            this._dropCd = 4.0;
          } else if (roll < 0.25) {
            pickups.dropXP(p.bx, p.bz, 8);
            this._dropCd = 4.0;
          }
        } else if (Math.random() < 0.08) {
          pickups.dropXP(p.bx, p.bz, 3);
          this._dropCd = 2.5;
        }
      }
    }
    if (hitAny && audio) audio.play('shatter');
    return hitAny;
  }

  update(dt, player) {
    this.t += dt;
    if (this._dropCd > 0) this._dropCd = Math.max(0, this._dropCd - dt);
    const px = player.x, pz = player.z;
    const half = TILE / 2;

    // 主题过渡：颜色约 0.6 秒插值到位，道具密度再快一点
    const kc = Math.min(1, dt * 1.6);
    this.cur.dust.lerp(this.tgt.dust, kc);
    this.cur.pool.lerp(this.tgt.pool, kc);
    this.cur.prop.lerp(this.tgt.prop, kc);
    this.dust.material.color.copy(this.cur.dust);
    this.pool.material.color.copy(this.cur.pool);
    if (this.propMeshes.bush) this.propMeshes.bush.material.color.copy(this.cur.prop);
    if (this.propMeshes.rock) this.propMeshes.rock.material.color.copy(this.cur.prop);
    this.ratio.bush += (this.tRatio.bush - this.ratio.bush) * Math.min(1, dt * 3);
    this.ratio.rock += (this.tRatio.rock - this.ratio.rock) * Math.min(1, dt * 3);
    this.ratio.crystal += (this.tRatio.crystal - this.ratio.crystal) * Math.min(1, dt * 3);
    const visBush = Math.round(BUSH_N * this.ratio.bush);
    const visRock = Math.round(ROCK_N * this.ratio.rock);
    const visCrystal = Math.round(CRYSTAL_N * this.ratio.crystal);

    // 萤火虫：上浮 + 平铺回绕
    const attr = this.dust.geometry.attributes.position;
    const arr = attr.array;
    for (let i = 0; i < DUST_N; i++) {
      const j = i * 3;
      let x = arr[j], y = arr[j + 1], z = arr[j + 2];
      y += dt * (0.12 + (i % 5) * 0.05);
      if (y > 7.5) y = 0.2;
      if (x - px > half) x -= TILE; else if (x - px < -half) x += TILE;
      if (z - pz > half) z -= TILE; else if (z - pz < -half) z += TILE;
      arr[j] = x; arr[j + 1] = y; arr[j + 2] = z;
    }
    attr.needsUpdate = true;

    // 灌木 / 石头 / 水晶：回绕 + 灌木随风轻摆 / 水晶呼吸；按主题比例缩放淡出
    for (const p of this.props) {
      let x = p.bx, z = p.bz;
      let wrapped = false;
      if (x - px > half) { x -= TILE; p.bx = x; wrapped = true; } else if (x - px < -half) { x += TILE; p.bx = x; wrapped = true; }
      if (z - pz > half) { z -= TILE; p.bz = z; wrapped = true; } else if (z - pz < -half) { z += TILE; p.bz = z; wrapped = true; }
      if (wrapped) p.broken = false;
      const inTheme = (p.type === 'bush' ? p.idx < visBush : p.type === 'rock' ? p.idx < visRock : p.idx < visCrystal);
      const want = (!p.broken && inTheme) ? 1 : 0;
      if (p.broken) {
        p.vis = 0;
      } else {
        p.vis += (want - p.vis) * Math.min(1, dt * 4);
        if (p.vis < 0.02) p.vis = 0;
      }
      const sway = p.type === 'bush' ? Math.sin(this.t * 1.2 + p.phase) * 0.035 : 0;
      const pulse = p.type === 'crystal' ? 1 + Math.sin(this.t * 2 + p.phase) * 0.04 : 1;
      const sc = p.s * p.vis * pulse;
      poseSprite(this._d, x, z, sc, sc, false, 0, sway);
      this.propMeshes[p.type].setMatrixAt(p.idx, this._d.matrix);
    }
    this.propMeshes.bush.instanceMatrix.needsUpdate = true;
    this.propMeshes.rock.instanceMatrix.needsUpdate = true;
    this.propMeshes.crystal.instanceMatrix.needsUpdate = true;

    // 光域跟随
    this.pool.position.x = px;
    this.pool.position.z = pz;
    this.pool.material.opacity = 0.28 + Math.sin(this.t * 1.4) * 0.04;
  }
}
