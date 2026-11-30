import * as THREE from '../vendor/three.min.js';
import { rand, TAU } from './util.js';

// ---------- 共享贴图 ----------
let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

// 弹体拖尾条：v=0 一端最亮，向 v=1 衰减；u 方向两侧收边
let _streakTex = null;
export function streakTexture() {
  if (_streakTex) return _streakTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  const linV = g.createLinearGradient(0, 0, 0, 64);
  linV.addColorStop(0, 'rgba(255,255,255,1)');
  linV.addColorStop(0.22, 'rgba(255,255,255,0.92)');
  linV.addColorStop(0.55, 'rgba(255,255,255,0.42)');
  linV.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = linV;
  g.fillRect(0, 0, 128, 64);
  const linU = g.createLinearGradient(0, 0, 128, 0);
  linU.addColorStop(0, 'rgba(255,255,255,0)');
  linU.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  linU.addColorStop(0.5, 'rgba(255,255,255,1)');
  linU.addColorStop(0.75, 'rgba(255,255,255,0.55)');
  linU.addColorStop(1, 'rgba(255,255,255,0)');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = linU;
  g.fillRect(0, 0, 128, 64);
  g.globalCompositeOperation = 'source-over';
  _streakTex = new THREE.CanvasTexture(c);
  _streakTex.colorSpace = THREE.SRGBColorSpace;
  return _streakTex;
}

// 光刃：竖向拉长的椭圆光斑
let _bladeTex = null;
export function bladeTexture() {
  if (_bladeTex) return _bladeTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  g.save();
  g.translate(32, 64);
  g.scale(1, 2.4);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 28);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.45, 'rgba(255,255,255,0.62)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.beginPath();
  g.arc(0, 0, 28, 0, Math.PI * 2);
  g.fill();
  g.restore();
  _bladeTex = new THREE.CanvasTexture(c);
  _bladeTex.colorSpace = THREE.SRGBColorSpace;
  return _bladeTex;
}

// 光刃刀身：硬边菱形 + 外柔光
let _shardTex = null;
export function shardTexture() {
  if (_shardTex) return _shardTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  g.save();
  g.translate(32, 64);
  g.scale(1, 2.3);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 30);
  rg.addColorStop(0, 'rgba(255,255,255,0.85)');
  rg.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.beginPath();
  g.arc(0, 0, 30, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // 刀身（菱形）
  g.beginPath();
  g.moveTo(32, 8);
  g.lineTo(47, 60);
  g.lineTo(32, 120);
  g.lineTo(17, 60);
  g.closePath();
  const lin = g.createLinearGradient(0, 8, 0, 120);
  lin.addColorStop(0, 'rgba(255,255,255,0.55)');
  lin.addColorStop(0.35, 'rgba(255,255,255,1)');
  lin.addColorStop(0.6, 'rgba(255,255,255,1)');
  lin.addColorStop(1, 'rgba(255,255,255,0.6)');
  g.fillStyle = lin;
  g.fill();
  _shardTex = new THREE.CanvasTexture(c);
  _shardTex.colorSpace = THREE.SRGBColorSpace;
  return _shardTex;
}

// 冲击波环带：细亮环 + 内外柔光
let _ringTex = null;
export function ringTexture() {
  if (_ringTex) return _ringTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,255,255,0.05)');
  rg.addColorStop(0.62, 'rgba(255,255,255,0.10)');
  rg.addColorStop(0.80, 'rgba(255,255,255,0.70)');
  rg.addColorStop(0.885, 'rgba(255,255,255,1)');
  rg.addColorStop(0.945, 'rgba(255,255,255,0.55)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  _ringTex = new THREE.CanvasTexture(c);
  _ringTex.colorSpace = THREE.SRGBColorSpace;
  return _ringTex;
}


// ---------- 技能细节贴图（全部程序化生成，无外部资源） ----------

// 彗尾飞弹：v=0 是弹头、v=1 是尾迹末端；两侧收边，尾巴逐渐变细
let _cometTex = null;
export function cometTexture() {
  if (_cometTex) return _cometTex;
  const W = 64, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const half = 3 + 24 * Math.pow(1 - v, 1.4);          // 尾迹收窄
    const body = Math.pow(1 - v, 1.15);                   // 纵向衰减
    for (let x = 0; x < W; x++) {
      const u = (x - W / 2 + 0.5);
      const d = Math.abs(u) / half;
      let a = d >= 1 ? 0 : Math.pow(1 - d, 1.5) * body;
      // 弹头顶部再加一团亮核
      const hx = u / 15, hy = (y - 12) / 15;
      const hd = hx * hx + hy * hy;
      if (hd < 1) a = Math.min(1, a + Math.pow(1 - hd, 1.6) * 0.95);
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  _cometTex = new THREE.CanvasTexture(c);
  _cometTex.colorSpace = THREE.SRGBColorSpace;
  return _cometTex;
}

// 月牙刀光：弯月形硬边刀身 + 外弧亮刃口 + 内侧柔光
let _crescentTex = null;
export function crescentTexture() {
  if (_crescentTex) return _crescentTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const a0 = -1.25, a1 = 1.25;
  // 外侧柔光
  const halo = g.createRadialGradient(10, 0, 6, 10, 0, 62);
  halo.addColorStop(0, 'rgba(255,255,255,0.16)');
  halo.addColorStop(0.6, 'rgba(255,255,255,0.05)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo;
  g.fillRect(-S / 2, -S / 2, S, S);
  // 刀身：外弧 R58、内弧 R42（圆心内移，形成中间厚两头尖的弯月）
  g.beginPath();
  g.arc(0, 0, 56, a0, a1);
  g.arc(-8, 0, 44, a1, a0, true);
  g.closePath();
  const body = g.createLinearGradient(-20, 0, 56, 0);
  body.addColorStop(0, 'rgba(255,255,255,0.10)');
  body.addColorStop(0.55, 'rgba(255,255,255,0.72)');
  body.addColorStop(0.9, 'rgba(255,255,255,0.98)');
  body.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = body;
  g.fill();
  // 刃口亮线
  g.beginPath();
  g.arc(0, 0, 54.5, a0 + 0.03, a1 - 0.03);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 2.4;
  g.stroke();
  // 内侧一道细亮线，让刀身有"开刃"的层次
  g.beginPath();
  g.arc(-8, 0, 45.5, a1 - 0.25, a0 + 0.25, true);
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 1.2;
  g.stroke();
  _crescentTex = new THREE.CanvasTexture(c);
  _crescentTex.colorSpace = THREE.SRGBColorSpace;
  return _crescentTex;
}

// 符文法阵：双外环 + 刻度 + 12 个符文 + 内环 + 五芒星
let _runeTex = null;
export function runeTexture() {
  if (_runeTex) return _runeTex;
  const S = 256, C = S / 2;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  g.translate(C, C);
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  g.lineWidth = 2.4;
  g.beginPath(); g.arc(0, 0, 120, 0, TAU); g.stroke();
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.beginPath(); g.arc(0, 0, 113, 0, TAU); g.stroke();
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.beginPath(); g.arc(0, 0, 86, 0, TAU); g.stroke();
  // 刻度
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const long = i % 5 === 0;
    const r0 = long ? 104 : 108, r1 = 111;
    g.strokeStyle = `rgba(255,255,255,${long ? 0.75 : 0.35})`;
    g.lineWidth = long ? 2 : 1;
    g.beginPath();
    g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    g.stroke();
  }
  // 符文：每个象限 3 个，用固定伪随机画出"象形"笔画
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    g.save();
    g.rotate(a);
    g.translate(97, 0);
    g.rotate(Math.PI / 2);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(-4, -6); g.lineTo(-4, 6);            // 主干
    for (let k = 0; k < 3; k++) {
      const y = -6 + k * 5 + rnd() * 2;
      g.moveTo(-4, y);
      g.lineTo(2 + rnd() * 4, y + (rnd() - 0.5) * 5);
      if (rnd() > 0.5) { g.lineTo(3 + rnd() * 3, y + 3); }
    }
    g.stroke();
    g.restore();
  }
  // 五芒星 + 内圈
  g.strokeStyle = 'rgba(255,255,255,0.34)';
  g.lineWidth = 1.4;
  g.beginPath();
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + ((i * 2) % 5) * (TAU / 5);
    const x = Math.cos(a) * 62, y = Math.sin(a) * 62;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.beginPath(); g.arc(0, 0, 26, 0, TAU); g.stroke();
  g.beginPath(); g.arc(0, 0, 7, 0, TAU); g.stroke();
  _runeTex = new THREE.CanvasTexture(c);
  _runeTex.colorSpace = THREE.SRGBColorSpace;
  return _runeTex;
}

// 四角星芒：细十字 + 中心亮核，命中/施法瞬间的"硬闪"
let _sparkTex = null;
export function sparkTexture() {
  if (_sparkTex) return _sparkTex;
  const S = 64, C = S / 2;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(C, C, 0, C, C, 14);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.4, 'rgba(255,255,255,0.7)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(C, C);
    g.rotate((i * Math.PI) / 2);
    const lg = g.createLinearGradient(0, 0, 0, -30);
    lg.addColorStop(0, 'rgba(255,255,255,0.95)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(-2.6, 0); g.lineTo(0, -30); g.lineTo(2.6, 0);
    g.closePath(); g.fill();
    g.restore();
  }
  _sparkTex = new THREE.CanvasTexture(c);
  _sparkTex.colorSpace = THREE.SRGBColorSpace;
  return _sparkTex;
}

// 灼痕：新星过后留在地上的暗色烧蚀圈（正常混合，压暗草地）
let _scorchTex = null;
export function scorchTexture() {
  if (_scorchTex) return _scorchTex;
  const S = 128, C = S / 2;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(C, C, 0, C, C, C);
  rg.addColorStop(0, 'rgba(6,3,12,0.42)');
  rg.addColorStop(0.55, 'rgba(8,4,14,0.30)');
  rg.addColorStop(0.82, 'rgba(10,4,16,0.52)');
  rg.addColorStop(0.94, 'rgba(8,3,12,0.28)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  let seed = 13;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 46; i++) {
    const a = rnd() * TAU, r = 30 + rnd() * 30;
    g.fillStyle = `rgba(4,2,8,${0.10 + rnd() * 0.22})`;
    g.beginPath();
    g.ellipse(C + Math.cos(a) * r, C + Math.sin(a) * r, 2 + rnd() * 7, 2 + rnd() * 5, a, 0, TAU);
    g.fill();
  }
  _scorchTex = new THREE.CanvasTexture(c);
  _scorchTex.colorSpace = THREE.SRGBColorSpace;
  return _scorchTex;
}

// 刀光带：沿角度 u 衰减、沿半径 v 收边的扇形拖尾
let _arcTex = null;
export function arcTexture() {
  if (_arcTex) return _arcTex;
  const S = 64;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    const v = y / (S - 1);
    const edge = Math.pow(Math.sin(Math.PI * v), 0.8);
    for (let x = 0; x < S; x++) {
      const u = x / (S - 1);
      const a = Math.pow(1 - u, 1.7) * edge;
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  _arcTex = new THREE.CanvasTexture(c);
  _arcTex.colorSpace = THREE.SRGBColorSpace;
  return _arcTex;
}

// 能量弹本体（俯视）：蛋形亮核 + 内层环带 + 收细尾焰
let _boltBodyTex = null;
export function boltBodyTexture() {
  if (_boltBodyTex) return _boltBodyTex;
  const W = 64, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);                       // 0 = 弹头
    const u = W / 2;
    const headY = 0.0;
    const bodyR = 15 * Math.pow(Math.max(0, 1 - Math.pow(v * 1.05, 2.2)), 0.55);
    const tailR = 5.5 * Math.pow(Math.max(0, 1 - v), 1.6);
    const r = Math.max(bodyR, tailR);
    // 内层环带：三道沿弹体均匀分布的能量环，越靠尾部越淡
    const ring = 0.5 + 0.5 * Math.sin(v * Math.PI * 5.2 + 0.6);
    for (let x = 0; x < W; x++) {
      const dx = Math.abs(x - u + 0.5) / Math.max(0.001, r);
      let a = 0;
      if (dx < 1) {
        const core = Math.pow(1 - dx, 1.9);
        a = core * (1 - v * 0.55);
        // 中心白热细线
        if (dx < 0.28) a = Math.max(a, (1 - v * 0.7) * (0.85 + ring * 0.15));
        // 环带压暗缝
        a *= 0.72 + 0.28 * Math.abs(Math.cos(v * Math.PI * 5.2));
      }
      // 弹头亮核
      const hy = (y - 10) / 17, hx = (x - u) / 17;
      const hd = hx * hx + hy * hy;
      if (hd < 1) a = Math.min(1, a + Math.pow(1 - hd, 1.7) * 0.9);
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  _boltBodyTex = new THREE.CanvasTexture(c);
  _boltBodyTex.colorSpace = THREE.SRGBColorSpace;
  return _boltBodyTex;
}

// 薄冲击环：只有一圈亮环 + 内侧极薄的裙边（不要整片填充，否则会糊住整个屏幕）
let _shockTex = null;
export function shockRingTexture() {
  if (_shockTex) return _shockTex;
  const S = 256, C = S / 2;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(C, C, 0, C, C, C);
  rg.addColorStop(0, 'rgba(255,255,255,0.004)');
  rg.addColorStop(0.70, 'rgba(255,255,255,0.012)');
  rg.addColorStop(0.855, 'rgba(255,255,255,0.22)');
  rg.addColorStop(0.905, 'rgba(255,255,255,0.92)');
  rg.addColorStop(0.936, 'rgba(255,255,255,1)');
  rg.addColorStop(0.972, 'rgba(255,255,255,0.36)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  // 环上再叠一圈细碎的能量刻度，让环看起来"有材质"
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const w = i % 3 === 0 ? 2.4 : 1.1;
    g.strokeStyle = `rgba(255,255,255,${i % 3 === 0 ? 0.5 : 0.22})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(C + Math.cos(a) * 112, C + Math.sin(a) * 112);
    g.lineTo(C + Math.cos(a) * 120, C + Math.sin(a) * 120);
    g.stroke();
  }
  _shockTex = new THREE.CanvasTexture(c);
  _shockTex.colorSpace = THREE.SRGBColorSpace;
  return _shockTex;
}

// 地面裂纹：从圆心放射的碎裂线，新星过后留在草地上
let _crackTex = null;
export function crackTexture() {
  if (_crackTex) return _crackTex;
  const S = 256, C = S / 2;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  let seed = 31;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 22; i++) {
    const a = rnd() * TAU;
    const len = 60 + rnd() * 60;
    let r = 8 + rnd() * 10;
    let x = C + Math.cos(a) * r, y = C + Math.sin(a) * r;
    g.strokeStyle = `rgba(255,255,255,${0.22 + rnd() * 0.5})`;
    g.lineWidth = 1.1 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    let aa = a;
    while (r < len) {
      r += 6 + rnd() * 12;
      aa += (rnd() - 0.5) * 0.6;
      x = C + Math.cos(aa) * r; y = C + Math.sin(aa) * r;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  _crackTex = new THREE.CanvasTexture(c);
  _crackTex.colorSpace = THREE.SRGBColorSpace;
  return _crackTex;
}

// 细刀光带：窄带 + 前沿一条硬亮线（环绕刃用，避免糊成一片云）
let _slimArcTex = null;
export function slimArcTexture() {
  if (_slimArcTex) return _slimArcTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    const v = y / (S - 1);              // 0 = 内圈, 1 = 外圈
    const center = 0.62;                 // 亮线所在半径位置
    const d = Math.abs(v - center) / 0.30;
    const band = d >= 1 ? 0 : Math.pow(1 - d, 2.2);
    for (let x = 0; x < S; x++) {
      const u = x / (S - 1);            // 0 = 刀口，1 = 尾端
      const fade = Math.pow(1 - u, 1.5);
      const edge = Math.pow(1 - Math.abs(d), 6) * (u < 0.25 ? 1 : 0.8);
      const a = Math.min(1, (band * 0.55 + edge * 0.85) * fade);
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  _slimArcTex = new THREE.CanvasTexture(c);
  _slimArcTex.colorSpace = THREE.SRGBColorSpace;
  return _slimArcTex;
}

// ---------- 粒子 ----------
const P_CAP = 1100;

class Particles {
  constructor(scene) {
    this.cap = P_CAP;
    this.pos = new Float32Array(P_CAP * 3);
    this.col = new Float32Array(P_CAP * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setDrawRange(0, 0);

    const mat = new THREE.PointsMaterial({
      size: 0.5,
      map: glowTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);

    this.data = [];
    for (let i = 0; i < P_CAP; i++) {
      this.data.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, g: 0, c: new THREE.Color(0, 0, 0) });
    }
    this.count = 0;
    this._c = new THREE.Color();
  }

  burst(x, y, z, color, n = 8, speed = 6, gravity = 12) {
    for (let i = 0; i < n; i++) {
      if (this.count >= this.cap) break;
      const p = this.data[this.count++];
      p.x = x; p.y = y; p.z = z;
      const a = Math.random() * TAU;
      const s = speed * (0.35 + Math.random() * 0.85);
      p.vx = Math.cos(a) * s;
      p.vz = Math.sin(a) * s;
      p.vy = rand(1.2, 4.5);
      p.max = rand(0.22, 0.5);
      p.life = p.max;
      p.g = gravity;
      this._c.setHex(color);
      p.c.copy(this._c);
    }
  }

  burstDir(x, y, z, color, n, speed, gravity, dx, dz, spread = 0.55) {
    const base = Math.atan2(dz, dx);
    for (let i = 0; i < n; i++) {
      if (this.count >= this.cap) break;
      const p = this.data[this.count++];
      p.x = x; p.y = y; p.z = z;
      const a = base + (Math.random() - 0.5) * 2 * spread;
      const s = speed * (0.35 + Math.random() * 0.9);
      p.vx = Math.cos(a) * s;
      p.vz = Math.sin(a) * s;
      p.vy = rand(0.6, 3.2);
      p.max = rand(0.16, 0.4);
      p.life = p.max;
      p.g = gravity;
      this._c.setHex(color);
      p.c.copy(this._c);
    }
  }

  /** 拖尾：低速度、短寿命、无重力的单粒子 */
  trail(x, y, z, color, life = 0.2, size = 1) {
    if (this.count >= this.cap) return;
    const p = this.data[this.count++];
    p.x = x; p.y = y; p.z = z;
    p.vx = rand(-0.3, 0.3); p.vz = rand(-0.3, 0.3); p.vy = rand(0, 0.4);
    p.max = life * rand(0.8, 1.2);
    p.life = p.max;
    p.g = 0;
    this._c.setHex(color);
    p.c.copy(this._c).multiplyScalar(size);
  }

  update(dt) {
    let w = 0;
    for (let i = 0; i < this.count; i++) {
      const p = this.data[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; }
      p.vx *= 0.94;
      p.vz *= 0.94;

      const k = p.life / p.max;
      this.pos[w * 3] = p.x;
      this.pos[w * 3 + 1] = p.y;
      this.pos[w * 3 + 2] = p.z;
      this.col[w * 3] = p.c.r * k;
      this.col[w * 3 + 1] = p.c.g * k;
      this.col[w * 3 + 2] = p.c.b * k;
      if (w !== i) this.data[w] = p;
      w++;
    }
    this.count = w;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.setDrawRange(0, w);
  }

  clear() {
    this.count = 0;
    this.geo.setDrawRange(0, 0);
  }
}

// ---------- 伤害数字 ----------
const DN_CAP = 28;

function makeDigitTexture(text, color, crit) {
  const fontSize = crit ? 54 : 44;
  const pad = crit ? 22 : 14;
  const label = crit ? text + '!' : text;
  const probe = document.createElement('canvas');
  const pg = probe.getContext('2d');
  const font = `900 ${fontSize}px "PingFang SC", "Arial Black", sans-serif`;
  pg.font = font;
  const tw = Math.ceil(pg.measureText(label).width);
  const c = document.createElement('canvas');
  c.width = Math.min(320, tw + pad * 2);
  c.height = crit ? 88 : 68;
  const g = c.getContext('2d');
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const cy = c.height / 2 + 2;
  // 外黑描边：怪海里始终清晰
  g.lineWidth = crit ? 11 : 7;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(0,0,0,0.9)';
  g.strokeText(label, c.width / 2, cy);
  if (crit) {
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, '#fff6c0');
    grad.addColorStop(0.45, '#ffb03a');
    grad.addColorStop(1, '#ff3b2f');
    g.fillStyle = grad;
  } else {
    g.fillStyle = color;
  }
  g.fillText(label, c.width / 2, cy);
  if (crit) {
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.strokeText(label, c.width / 2, cy);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  return { tex: t, aspect: c.width / c.height };
}

class DamageNumbers {
  constructor(scene) {
    this.scene = scene;
    this.pool = [];
    this.cache = new Map();
    for (let i = 0; i < DN_CAP; i++) {
      const mat = new THREE.SpriteMaterial({
        transparent: true, depthTest: false, depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 8;
      scene.add(sp);
      this.pool.push({ sp, life: 0, max: 1, vy: 0, vx: 0, rot: 0, base: 1, crit: false });
    }
    this.idx = 0;
  }

  _tex(text, colorHex, crit) {
    const key = text + '|' + colorHex + '|' + (crit ? 1 : 0);
    let e = this.cache.get(key);
    if (e) return e;
    if (this.cache.size > 120) {
      const first = this.cache.keys().next().value;
      this.cache.get(first).tex.dispose();
      this.cache.delete(first);
    }
    e = makeDigitTexture(text, colorHex, crit);
    this.cache.set(key, e);
    return e;
  }

  spawn(x, y, z, text, colorHex = '#ffffff', scale = 1, crit = false) {
    const item = this.pool[this.idx];
    this.idx = (this.idx + 1) % DN_CAP;
    const e = this._tex(text, colorHex, crit);
    item.sp.material.map = e.tex;
    item.sp.material.needsUpdate = true;
    item.sp.material.opacity = 1;
    item.sp.material.rotation = 0;
    item.base = 0.74 * scale * (crit ? 1.35 : 1);
    item.sp.scale.set(item.base * e.aspect * 0.35, item.base * 0.35, 1);
    item.sp.position.set(x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3));
    item.sp.visible = true;
    item.life = crit ? 0.95 : 0.72;
    item.max = item.life;
    item.vy = crit ? 3.6 : 2.7;
    item.vx = rand(-1.0, 1.0);
    item.rot = rand(-0.18, 0.18);
    item.crit = crit;
    item.aspect = e.aspect;
  }

  update(dt) {
    for (let i = 0; i < this.pool.length; i++) {
      const it = this.pool[i];
      if (!it.sp.visible) continue;
      it.life -= dt;
      if (it.life <= 0) { it.sp.visible = false; continue; }
      const k = it.life / it.max;
      const age = 1 - k;
      it.sp.position.y += it.vy * dt;
      it.sp.position.x += it.vx * dt;
      it.vy *= 0.9;
      it.vx *= 0.92;
      // 弹性出生：0.35 → 1.4 → 1.0，暴击弹得更狠
      let pop;
      if (age < 0.16) {
        const t = age / 0.16;
        pop = 0.35 + (it.crit ? 1.25 : 1.05) * (1 - Math.pow(1 - t, 3));
      } else {
        const t = Math.min(1, (age - 0.16) / 0.24);
        pop = (it.crit ? 1.6 : 1.4) - (it.crit ? 0.6 : 0.4) * t;
      }
      it.sp.material.rotation = it.rot * Math.min(1, age * 4);
      it.sp.material.opacity = age < 0.55 ? 1 : (1 - age) / 0.45;
      const s = it.base * pop;
      it.sp.scale.set(s * it.aspect, s, 1);
    }
  }

  clear() {
    for (const it of this.pool) { it.sp.visible = false; it.life = 0; }
  }
}

// ---------- 冲击环 ----------
const RING_CAP = 12;
class Rings {
  constructor(scene) {
    this.pool = [];
    const geo = new THREE.RingGeometry(0.82, 1.0, 56);
    for (let i = 0; i < RING_CAP; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      this.pool.push({ mesh, life: 0, max: 1, r0: 1, r1: 2 });
    }
    this.idx = 0;
  }

  spawn(x, y, z, color, r0, r1, life = 0.34) {
    const it = this.pool[this.idx];
    this.idx = (this.idx + 1) % RING_CAP;
    it.mesh.visible = true;
    it.mesh.position.set(x, y, z);
    it.mesh.material.color.setHex(color);
    it.mesh.material.opacity = 0.9;
    it.mesh.scale.setScalar(r0);
    it.life = life;
    it.max = life;
    it.r0 = r0;
    it.r1 = r1;
  }

  update(dt) {
    for (const it of this.pool) {
      if (!it.mesh.visible) continue;
      it.life -= dt;
      if (it.life <= 0) { it.mesh.visible = false; continue; }
      const k = 1 - it.life / it.max;
      const ease = 1 - Math.pow(1 - k, 2.4);
      it.mesh.scale.setScalar(it.r0 + (it.r1 - it.r0) * ease);
      it.mesh.material.opacity = 0.9 * Math.pow(1 - k, 1.5);
    }
  }

  clear() {
    for (const it of this.pool) { it.mesh.visible = false; it.life = 0; }
  }
}

// ---------- 闪光 ----------
const FLASH_CAP = 14;
class Flashes {
  constructor(scene) {
    this.pool = [];
    for (let i = 0; i < FLASH_CAP; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 5;
      scene.add(sp);
      this.pool.push({ sp, life: 0, max: 1, size: 1 });
    }
    this.idx = 0;
  }

  spawn(x, y, z, color, size, life = 0.22) {
    const it = this.pool[this.idx];
    this.idx = (this.idx + 1) % FLASH_CAP;
    it.sp.visible = true;
    it.sp.position.set(x, y, z);
    it.sp.material.color.setHex(color);
    it.sp.material.opacity = 0.95;
    it.sp.scale.setScalar(size * 0.5);
    it.life = life;
    it.max = life;
    it.size = size;
  }

  update(dt) {
    for (const it of this.pool) {
      if (!it.sp.visible) continue;
      it.life -= dt;
      if (it.life <= 0) { it.sp.visible = false; continue; }
      const k = 1 - it.life / it.max;
      it.sp.scale.setScalar(it.size * (0.5 + k * 0.9));
      it.sp.material.opacity = 0.95 * (1 - k);
    }
  }

  clear() {
    for (const it of this.pool) { it.sp.visible = false; it.life = 0; }
  }
}


// ---------- 星芒（命中/施法的硬闪） ----------
const SPARK_CAP = 26;
class Sparks {
  constructor(scene) {
    this.pool = [];
    for (let i = 0; i < SPARK_CAP; i++) {
      const mat = new THREE.SpriteMaterial({
        map: sparkTexture(), color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 6;
      scene.add(sp);
      this.pool.push({ sp, life: 0, max: 1, size: 1, spin: 0 });
    }
    this.idx = 0;
  }
  spawn(x, y, z, color, size = 1, life = 0.18) {
    const it = this.pool[this.idx];
    this.idx = (this.idx + 1) % SPARK_CAP;
    it.sp.visible = true;
    it.sp.position.set(x, y, z);
    it.sp.material.color.setHex(color);
    it.sp.material.opacity = 1;
    it.sp.material.rotation = rand(0, TAU);
    it.sp.scale.setScalar(size * 0.6);
    it.size = size; it.life = life; it.max = life;
    it.spin = rand(-7, 7);
  }
  update(dt) {
    for (const it of this.pool) {
      if (!it.sp.visible) continue;
      it.life -= dt;
      if (it.life <= 0) { it.sp.visible = false; continue; }
      const k = 1 - it.life / it.max;
      it.sp.scale.setScalar(it.size * (0.55 + k * 0.95));
      it.sp.material.opacity = Math.pow(1 - k, 1.35);
      it.sp.material.rotation += it.spin * dt;
    }
  }
  clear() { for (const it of this.pool) { it.sp.visible = false; it.life = 0; } }
}

// ---------- 符文法阵（贴地、扩张 + 旋转 + 淡出） ----------
const RUNE_CAP = 10;
class Runes {
  constructor(scene) {
    this.pool = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < RUNE_CAP; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: runeTexture(), color: 0xffffff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 3;
      scene.add(mesh);
      this.pool.push({ mesh, life: 0, max: 1, r0: 1, r1: 2, spin: 1, rot: 0 });
    }
    this.idx = 0;
  }
  /** r0/r1 是法阵外圈半径（世界单位），贴图外圈约占平面 0.47，所以平面尺寸要换算 */
  spawn(x, y, z, color, r0, r1, life = 0.4, spin = 1.6) {
    const it = this.pool[this.idx];
    this.idx = (this.idx + 1) % RUNE_CAP;
    it.mesh.visible = true;
    it.mesh.position.set(x, y, z);
    it.mesh.material.color.setHex(color);
    it.mesh.material.opacity = 0.9;
    it.r0 = r0 / 0.47; it.r1 = r1 / 0.47;
    it.mesh.scale.setScalar(it.r0);
    it.rot = rand(0, TAU);
    it.mesh.rotation.z = it.rot;
    it.life = life; it.max = life; it.spin = spin;
  }
  update(dt) {
    for (const it of this.pool) {
      if (!it.mesh.visible) continue;
      it.life -= dt;
      if (it.life <= 0) { it.mesh.visible = false; continue; }
      const k = 1 - it.life / it.max;
      const ease = 1 - Math.pow(1 - k, 2.2);
      it.mesh.scale.setScalar(it.r0 + (it.r1 - it.r0) * ease);
      it.rot += it.spin * dt;
      it.mesh.rotation.z = it.rot;
      it.mesh.material.opacity = 0.9 * Math.pow(1 - k, 1.25);
    }
  }
  clear() { for (const it of this.pool) { it.mesh.visible = false; it.life = 0; } }
}

// ---------- FX 总控 ----------
export class FX {
  constructor(scene) {
    this.particles = new Particles(scene);
    this.dmg = new DamageNumbers(scene);
    this.rings = new Rings(scene);
    this.flashes = new Flashes(scene);
    this.sparks = new Sparks(scene);
    this.runes = new Runes(scene);
    this.hitstop = 0;
    this.hitstopCd = 0;
    this.shake = 0;
  }

  /** 顿帧：命中/击杀时短暂"卡住"世界，是打击感的核心 */
  addHitstop(dur) {
    if (this.hitstopCd > 0) return;
    this.hitstop = Math.max(this.hitstop, dur);
    this.hitstopCd = 0.28;
  }

  addShake(v) {
    this.shake = Math.min(1.6, this.shake + v);
  }

  burst(x, y, z, color, n, speed, gravity) {
    this.particles.burst(x, y, z, color, n, speed, gravity);
  }

  /** 定向喷散：沿 (dx,dz) 锥形飞出，用于命中火花 / 碎片 */
  burstDir(x, y, z, color, n, speed, gravity, dx, dz, spread = 0.55) {
    this.particles.burstDir(x, y, z, color, n, speed, gravity, dx, dz, spread);
  }

  trail(x, y, z, color, life, size) {
    this.particles.trail(x, y, z, color, life, size);
  }

  ring(x, y, z, color, r0, r1, life) {
    this.rings.spawn(x, y, z, color, r0, r1, life);
  }

  flash(x, y, z, color, size, life) {
    this.flashes.spawn(x, y, z, color, size, life);
  }

  /** 四角星芒硬闪 */
  spark(x, y, z, color, size, life) {
    this.sparks.spawn(x, y, z, color, size, life);
  }

  /** 贴地符文法阵 */
  rune(x, y, z, color, r0, r1, life, spin) {
    this.runes.spawn(x, y, z, color, r0, r1, life, spin);
  }

  number(x, y, z, text, color, scale, crit) {
    this.dmg.spawn(x, y, z, text, color, scale, crit);
  }

  update(dt, realDt) {
    this.hitstop = Math.max(0, this.hitstop - realDt);
    this.hitstopCd = Math.max(0, this.hitstopCd - realDt);
    this.shake *= Math.pow(0.0025, realDt);
    if (this.shake < 0.002) this.shake = 0;
    this.particles.update(dt);
    this.dmg.update(realDt);
    this.rings.update(realDt);
    this.flashes.update(realDt);
    this.sparks.update(realDt);
    this.runes.update(realDt);
  }

  clear() {
    this.particles.clear();
    this.dmg.clear();
    this.rings.clear();
    this.flashes.clear();
    this.sparks.clear();
    this.runes.clear();
    this.hitstop = 0;
    this.shake = 0;
  }
}
