import * as THREE from '../../vendor/three.min.js';

// ============================================================
// 素材工坊：用 three.js 程序化建 Q 版低模，卡通渲染（描边 + Toon），
// 按 2.5D 割草常用的 50° 俯角渲成透明背景精灵图。
// ============================================================

const INK = 0x241a33; // 描边色（深紫黑，比纯黑柔和）

function toon(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, ...opts });
}

// 卡通描边：给网格套一层放大的背面壳
function addOutline(mesh, thickness = 1.07) {
  const shell = new THREE.Mesh(
    mesh.geometry,
    new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide })
  );
  shell.scale.setScalar(thickness);
  shell.position.copy(mesh.position);
  shell.rotation.copy(mesh.rotation);
  shell.scale.multiply(mesh.scale);
  shell.renderOrder = -1;
  mesh.parent.add(shell);
  return shell;
}

// 把 group 里所有 mesh 加描边（先收集，避免遍历中改动）
function outlineGroup(group, thickness = 1.07) {
  const list = [];
  group.traverse((o) => { if (o.isMesh && !o.userData.noInk) list.push(o); });
  for (const m of list) addOutline(m, thickness);
}

function ball(r, color, x = 0, y = 0, z = 0, seg = 12) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 4)), toon(color));
  m.position.set(x, y, z);
  return m;
}
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
  m.position.set(x, y, z);
  return m;
}
function cone(r, h, color, x = 0, y = 0, z = 0, seg = 10) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), toon(color));
  m.position.set(x, y, z);
  return m;
}
function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), toon(color));
  m.position.set(x, y, z);
  return m;
}

// 眼睛：白底 + 黑瞳 + 高光白点，朝 +z（面向镜头）
function eyes(group, spread, y, z, r = 0.055) {
  for (const s of [-1, 1]) {
    const w = ball(r * 1.35, 0xffffff, s * spread, y, z, 8);
    w.userData.noInk = true;
    group.add(w);
    const p = ball(r * 0.8, INK, s * spread, y, z + r * 0.9, 8);
    p.userData.noInk = true;
    group.add(p);
    const h = ball(r * 0.28, 0xffffff, s * spread + r * 0.28, y + r * 0.28, z + r * 1.56, 6);
    h.userData.noInk = true;
    group.add(h);
  }
}

// ---------------- 主角：小法师 ----------------
export function buildMage(pose = 'idle') {
  const g = new THREE.Group();
  const ROBE = 0x4a7dff, ROBE_D = 0x3358c9, CLOAK = 0x243b8c,
        SKIN = 0xffd9b3, HAT = 0x355fd9, TRIM = 0xffd166,
        HAIR = 0xddeaff, HAIR_S = 0xb8d4ff;
  const cast = pose === 'cast';

  // 长袍（圆锥台，下摆宽；施法时下摆张开一点）+ 下摆金色饰边
  g.add(cyl(0.20, cast ? 0.47 : 0.42, cast ? 0.60 : 0.62, ROBE, 0, cast ? 0.33 : 0.34, 0, 14));
  g.add(cyl(cast ? 0.452 : 0.402, cast ? 0.478 : 0.428, 0.06, TRIM, 0, 0.055, 0, 14));
  // 腰带
  g.add(cyl(0.255, 0.27, 0.07, TRIM, 0, 0.44, 0, 14));
  // 肩膀 + 深蓝斗篷领口层次 + 胸口金扣
  g.add(ball(0.20, ROBE_D, 0, 0.62, 0, 10));
  g.add(cyl(0.20, 0.34, 0.13, CLOAK, 0, 0.60, -0.02, 14));
  const cape = cyl(0.24, 0.39, 0.22, CLOAK, 0, 0.53, -0.03, 14);
  cape.scale.set(1.02, 1.0, 0.78);
  g.add(cape);
  g.add(ball(0.045, TRIM, 0, 0.62, 0.23, 8));

  // 头（大头，Q 版比例）
  g.add(ball(0.30, SKIN, 0, 0.92, 0, 14));
  // 眼睛：稍微外移 + 大一点，正侧面（90°）也能看到靠近镜头的那只眼，
  // 否则八方向立绘切到正侧时会变成"无脸"
  eyes(g, 0.148, 0.94, 0.258, 0.056);
  // 腮红
  for (const s of [-1, 1]) {
    const c = ball(0.045, 0xff9f9f, s * 0.20, 0.86, 0.20, 8);
    c.userData.noInk = true;
    g.add(c);
  }

  // 银白头发层次（刘海 + 两侧发簇 + 后脑发丝，告别光头感）
  const hairCap = ball(0.312, HAIR_S, 0, 0.94, -0.075, 14);
  hairCap.scale.set(1.03, 0.94, 0.86);
  g.add(hairCap);
  const addLock = (x, y, z, rx, rz, r, len, col, sz = 1) => {
    const m = cone(r, len, col, x, y, z, 6);
    m.rotation.set(rx, 0, rz);
    if (sz !== 1) m.scale.z = sz;
    g.add(m);
  };
  // 前额刘海（保持在眼睛上方，不遮挡表情）
  addLock(0, 1.07, 0.27, Math.PI - 0.28, 0, 0.065, 0.16, HAIR, 0.65);
  for (const s of [-1, 1]) {
    addLock(s * 0.10, 1.06, 0.25, Math.PI - 0.25, s * 0.28, 0.068, 0.18, HAIR_S, 0.7);
    addLock(s * 0.20, 1.04, 0.20, Math.PI - 0.18, s * 0.42, 0.072, 0.20, HAIR, 0.75);
    // 两侧垂落发簇
    addLock(s * 0.28, 0.96, 0.08, Math.PI - 0.05, s * 0.38, 0.085, 0.25, HAIR);
    addLock(s * 0.29, 0.92, -0.05, Math.PI + 0.10, s * 0.34, 0.090, 0.28, HAIR_S);
    addLock(s * 0.25, 0.84, 0.13, Math.PI - 0.12, s * 0.24, 0.065, 0.20, HAIR);
    // 后侧发簇
    addLock(s * 0.13, 0.89, -0.25, Math.PI + 0.30, s * 0.22, 0.10, 0.29, HAIR_S);
    addLock(s * 0.24, 0.90, -0.18, Math.PI + 0.22, s * 0.35, 0.095, 0.27, HAIR);
  }
  addLock(0, 0.88, -0.27, Math.PI + 0.32, 0, 0.11, 0.30, HAIR);

  // 尖顶巫师帽（宽帽檐 + 金色帽带 + 正前方金色方形帽扣）
  g.add(cyl(0.40, 0.43, 0.048, HAT, 0, 1.15, -0.02, 16));
  const crown = cone(0.26, 0.46, HAT, 0, 1.41, -0.04, 14);
  crown.rotation.x = -0.12;
  g.add(crown);
  g.add(cyl(0.275, 0.285, 0.065, TRIM, 0, 1.195, -0.02, 14));
  g.add(box(0.115, 0.09, 0.045, TRIM, 0, 1.198, 0.268));
  const buckleHole = box(0.062, 0.048, 0.052, HAT, 0, 1.198, 0.272);
  buckleHole.userData.noInk = true;
  g.add(buckleHole);
  // 帽尖小球
  g.add(ball(0.052, TRIM, 0, 1.64, -0.07, 8));

  // 双手：施法时右手抬到肩上方持杖
  g.add(ball(0.085, SKIN, -0.30, 0.52, 0.10, 8));
  // 右手：施法时握住法杖（抬到肩上方并向前包住杖身）
  g.add(ball(cast ? 0.095 : 0.085, SKIN, cast ? 0.425 : 0.32, cast ? 0.745 : 0.52, cast ? 0.175 : 0.10, 8));

  // 法杖（右手侧）
  const staff = new THREE.Group();
  staff.add(cyl(0.028, 0.028, cast ? 0.94 : 0.86, 0x8b5a2b, 0, 0, 0, 6));
  const gemY = cast ? 0.60 : 0.52;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(cast ? 0.125 : 0.11, 0), toon(cast ? 0x3fd8ff : 0x6fe6ff));
  gem.name = 'staffGem';
  gem.position.y = gemY;
  staff.add(gem);
  // 宝石下方金托（施法帧加四爪镶托）
  staff.add(cyl(0.085, 0.042, 0.075, TRIM, 0, gemY - 0.13, 0, 8));
  staff.add(cyl(0.095, 0.095, 0.024, TRIM, 0, gemY - 0.092, 0, 8));
  if (cast) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      const prong = cone(0.022, 0.085, TRIM, Math.cos(a) * 0.072, gemY - 0.052, Math.sin(a) * 0.072, 5);
      prong.rotation.z = -Math.cos(a) * 0.25;
      prong.rotation.x = Math.sin(a) * 0.25;
      staff.add(prong);
    }
  }
  staff.add(ball(0.05, 0xfff3b0, 0, 0.36, 0, 8));
  if (cast) {
    // 充能：宝石正面的白热核心（光晕交给运行时的杖头球，避免烘死成一团白气球）
    const core = ball(0.05, 0xffffff, 0, 0.60, 0.09, 8);
    core.userData.noInk = true;
    staff.add(core);
  }
  staff.position.set(cast ? 0.44 : 0.40, cast ? 0.58 : 0.55, cast ? 0.22 : 0.12);
  staff.rotation.z = cast ? -0.26 : -0.12;
  staff.rotation.x = cast ? -0.26 : 0;
  g.add(staff);

  outlineGroup(g, 1.12);
  g.userData.height = 1.7;
  return g;
}

// ---------------- 小怪：红色小恶魔 ----------------
export function buildDemon() {
  const g = new THREE.Group();
  const BODY = 0xff4d5e, DARK = 0xd63a4c, HORN = 0xffe0a3;
  g.add(ball(0.40, BODY, 0, 0.44, 0, 14));
  // 两只角
  for (const s of [-1, 1]) {
    const h = cone(0.10, 0.34, HORN, s * 0.24, 0.82, 0, 8);
    h.rotation.z = -s * 0.32;
    g.add(h);
  }
  // 眼睛（凶一点：大眼 + 小瞳）
  eyes(g, 0.15, 0.57, 0.325, 0.062);
  // 凶眉：两条斜压的黑条，恶魔要"凶"而不是"呆"
  for (const s of [-1, 1]) {
    const b = box(0.15, 0.045, 0.04, INK, s * 0.15, 0.665, 0.315);
    b.rotation.z = s * 0.42;
    b.userData.noInk = true;
    g.add(b);
  }
  // 嘴（黑色小块 + 两颗尖牙）
  const mouth = box(0.24, 0.075, 0.05, INK, 0, 0.33, 0.355);
  mouth.userData.noInk = true;
  g.add(mouth);
  for (const s of [-1, 1]) {
    const t = cone(0.032, 0.075, 0xffffff, s * 0.07, 0.30, 0.375, 4);
    t.rotation.x = Math.PI;
    t.userData.noInk = true;
    g.add(t);
  }
  // 小手
  g.add(ball(0.10, DARK, -0.40, 0.40, 0.05, 8));
  g.add(ball(0.10, DARK, 0.40, 0.40, 0.05, 8));
  // 小脚
  g.add(ball(0.11, DARK, -0.16, 0.09, 0.06, 8));
  g.add(ball(0.11, DARK, 0.16, 0.09, 0.06, 8));
  outlineGroup(g, 1.12);
  g.userData.height = 0.95;
  return g;
}

// ---------------- 小怪：橙色蝙蝠 ----------------
export function buildBat() {
  const g = new THREE.Group();
  const BODY = 0xffa63d, WING = 0xff7a2f, DARK = 0xd9741f;
  g.add(ball(0.26, BODY, 0, 0.55, 0, 12));
  // 耳朵
  for (const s of [-1, 1]) g.add(cone(0.075, 0.18, DARK, s * 0.13, 0.78, 0, 6));
  eyes(g, 0.10, 0.60, 0.215, 0.05);
  // 翅膀（三角片，往外张开）
  for (const s of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(s * 0.30, 0.24);
    shape.lineTo(s * 0.56, 0.30);
    shape.lineTo(s * 0.52, 0.10);
    shape.lineTo(s * 0.44, 0.02);
    shape.lineTo(s * 0.36, -0.10);
    shape.lineTo(s * 0.24, -0.04);
    shape.lineTo(s * 0.12, -0.14);
    shape.closePath();
    const w = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshToonMaterial({ color: WING, side: THREE.DoubleSide })
    );
    w.position.set(s * 0.16, 0.55, 0);
    g.add(w);
    // 深色翅骨线条
    for (const [x2, y2] of [[0.56, 0.30], [0.44, 0.02], [0.24, -0.04]]) {
      const dx = s * x2, dy = y2, len = Math.hypot(dx, dy);
      const bone = box(0.024, len, 0.024, 0x5c230c, s * 0.16 + dx * 0.5, 0.55 + dy * 0.5, 0.014);
      bone.rotation.z = Math.atan2(-dx, dy);
      bone.userData.noInk = true;
      g.add(bone);
    }
  }
  // 小脚
  g.add(ball(0.06, DARK, -0.07, 0.34, 0.04, 8));
  g.add(ball(0.06, DARK, 0.07, 0.34, 0.04, 8));
  outlineGroup(g, 1.12);
  g.userData.height = 0.95;
  return g;
}

// ---------------- 精英/坦克：紫色石头人 ----------------
export function buildGolem() {
  const g = new THREE.Group();
  const BODY = 0x8f7bd8, DARK = 0x6b53b4, CRACK = 0x40305f;
  g.add(box(0.66, 0.62, 0.50, BODY, 0, 0.52, 0));
  g.add(box(0.52, 0.40, 0.44, BODY, 0, 1.02, 0));
  // 眼睛
  eyes(g, 0.14, 1.04, 0.23, 0.06);
  // 眉（凶相）
  for (const s of [-1, 1]) {
    const b = box(0.14, 0.04, 0.04, CRACK, s * 0.14, 1.14, 0.235);
    b.rotation.z = s * 0.25;
    b.userData.noInk = true;
    g.add(b);
  }
  // 手臂（粗）
  g.add(box(0.20, 0.44, 0.22, DARK, -0.46, 0.52, 0));
  g.add(box(0.20, 0.44, 0.22, DARK, 0.46, 0.52, 0));
  g.add(ball(0.15, DARK, -0.46, 0.28, 0.02, 8));
  g.add(ball(0.15, DARK, 0.46, 0.28, 0.02, 8));
  // 腿
  g.add(box(0.22, 0.22, 0.24, DARK, -0.18, 0.11, 0));
  g.add(box(0.22, 0.22, 0.24, DARK, 0.18, 0.11, 0));
  // 裂纹（深色细条）
  for (const [x, y, rz] of [[-0.12, 0.55, 0.5], [0.16, 0.42, -0.4], [0.02, 0.72, 0.9]]) {
    const c = box(0.03, 0.20, 0.02, CRACK, x, y, 0.255);
    c.rotation.z = rz;
    c.userData.noInk = true;
    g.add(c);
  }
  // 头顶水晶（微亮发光色调）
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.12, 0),
    toon(0xdcc8ff, { emissive: 0x8a5cff, emissiveIntensity: 0.5 })
  );
  gem.position.set(0, 1.30, 0);
  g.add(gem);
  outlineGroup(g, 1.06);
  g.userData.height = 1.45;
  return g;
}

// ---------------- 进阶敌人：狂战恶魔 ----------------
export function buildBrute() {
  const g = new THREE.Group();
  const BODY = 0xc4324a, DARK = 0x8e2036, HORN = 0xffd9a0, ARMOR = 0x3a2340;
  g.add(ball(0.46, BODY, 0, 0.58, 0, 14));
  g.add(ball(0.34, BODY, 0, 1.06, 0, 14));
  for (const s of [-1, 1]) g.add(ball(0.20, ARMOR, s * 0.46, 0.80, 0, 10));
  for (const s of [-1, 1]) {
    const h = cone(0.11, 0.44, HORN, s * 0.26, 1.38, 0, 8);
    h.rotation.z = -s * 0.52; g.add(h);
  }
  eyes(g, 0.13, 1.10, 0.28, 0.062);
  for (const s of [-1, 1]) {
    const b = box(0.15, 0.05, 0.04, INK, s * 0.13, 1.20, 0.27);
    b.rotation.z = s * 0.45; b.userData.noInk = true; g.add(b);
  }
  const mouth = box(0.26, 0.10, 0.05, INK, 0, 0.93, 0.30);
  mouth.userData.noInk = true; g.add(mouth);
  for (const s of [-1, 1]) {
    const t = cone(0.04, 0.10, 0xffffff, s * 0.08, 0.89, 0.32, 4);
    t.rotation.x = Math.PI; t.userData.noInk = true; g.add(t);
  }
  g.add(ball(0.17, DARK, -0.54, 0.50, 0.05, 8));
  g.add(ball(0.17, DARK, 0.54, 0.50, 0.05, 8));
  g.add(ball(0.16, DARK, -0.20, 0.13, 0.06, 8));
  g.add(ball(0.16, DARK, 0.20, 0.13, 0.06, 8));
  outlineGroup(g, 1.10);
  g.userData.height = 1.62;
  return g;
}

// ---------------- 进阶敌人：骷髅萨满 ----------------
export function buildShaman() {
  const g = new THREE.Group();
  const ROBE = 0x6b3fa0, ROBE2 = 0x4e2b7a, BONE = 0xe8e2d0, GLOW = 0x7cff6a;
  g.add(cone(0.44, 0.92, ROBE, 0, 0.46, 0, 12));
  g.add(ball(0.26, BONE, 0, 1.06, 0, 12));
  for (const s of [-1, 1]) {
    const e = ball(0.078, INK, s * 0.11, 1.09, 0.20, 8); e.userData.noInk = true; g.add(e);
    const p = ball(0.042, GLOW, s * 0.11, 1.09, 0.25, 8); p.userData.noInk = true; g.add(p);
  }
  const jaw = box(0.17, 0.06, 0.05, INK, 0, 0.94, 0.22);
  jaw.userData.noInk = true; g.add(jaw);
  g.add(cone(0.34, 0.44, ROBE2, 0, 1.26, 0, 12));
  g.add(cyl(0.035, 0.035, 1.15, BONE, 0.44, 0.62, 0.10, 6));
  g.add(ball(0.12, BONE, 0.44, 1.24, 0.10, 10));
  const orb = ball(0.07, GLOW, 0.44, 1.38, 0.10, 8);
  orb.userData.noInk = true; g.add(orb);
  g.add(ball(0.10, ROBE2, -0.36, 0.62, 0.10, 8));
  outlineGroup(g, 1.09);
  g.userData.height = 1.52;
  return g;
}

// ---------------- BOSS：恶魔领主 ----------------
export function buildBoss() {
  const g = new THREE.Group();
  const SKIN = 0xc5212f, SKIN_D = 0x8f1423, ARMOR = 0x231625, ARMOR_L = 0x3c2539,
        GOLD = 0xe9b455, GOLD_L = 0xffd77e, WING = 0xa5111f, WING_D = 0x360914,
        GLOW = 0xff56d8;
  const diamond = (r, color, x, y, z, scaleY = 1) => {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), toon(color));
    m.position.set(x, y, z);
    m.scale.set(1, scaleY, 0.6);
    return m;
  };

  // ---- 蝙蝠翼：红膜 + 黑骨 + 翼尖金爪 ----
  const WING_PTS = [
    [0.00, 0.02], [0.44, 0.58], [0.80, 0.66], [0.97, 0.34],
    [0.92, 0.06], [1.26, -0.12], [1.04, -0.36], [0.78, -0.28],
    [0.66, -0.56], [0.44, -0.40], [0.24, -0.58], [0.02, -0.26],
  ];
  for (const s of [-1, 1]) {
    const shape = new THREE.Shape();
    WING_PTS.forEach(([px, py], i) => (i ? shape.lineTo(px, py) : shape.moveTo(px, py)));
    shape.closePath();
    const wing = new THREE.Mesh(new THREE.ShapeGeometry(shape),
      new THREE.MeshToonMaterial({ color: WING, side: THREE.DoubleSide }));
    wing.position.set(s * 0.34, 1.42, -0.46);
    wing.scale.set(s * 1.12, 1.12, 1);
    g.add(wing);
    for (const [x2, y2] of [[0.80, 0.66], [1.26, -0.12], [0.66, -0.56], [0.24, -0.58]]) {
      const dx = s * x2, dy = y2 - 0.02, len = Math.hypot(dx, dy);
      const b = box(0.06, len * 1.12, 0.06, 0x5c1320, s * 0.34 + s * x2 * 1.12 / 2, 1.42 + (0.02 + y2) * 1.12 / 2, -0.43);
      b.rotation.z = Math.atan2(-dx, dy);
      g.add(b);
    }
    const tip = cone(0.085, 0.26, GOLD, s * (0.34 + 1.26 * 1.12), 1.42 - 0.14, -0.42, 6);
    tip.rotation.z = -s * 0.95;
    g.add(tip);
  }

  // ---- 头（Q 版大头） ----
  const head = ball(0.66, SKIN, 0, 1.96, 0.06, 18);
  head.scale.set(1, 0.96, 0.95);
  g.add(head);
  g.add(ball(0.34, SKIN_D, 0, 1.66, 0.16, 12));
  for (const s of [-1, 1]) {
    const e = cone(0.15, 0.44, SKIN, s * 0.62, 2.04, -0.06, 6);
    e.rotation.z = s * 1.20; e.rotation.y = s * 0.25;
    g.add(e);
  }

  // 魔眼（黑眼窝 + 品红瞳 + 高光）
  for (const s of [-1, 1]) {
    const socket = ball(0.155, 0x180a16, s * 0.26, 1.99, 0.52, 10);
    socket.scale.set(1.2, 0.85, 0.55); socket.userData.noInk = true; g.add(socket);
    const iris = ball(0.115, GLOW, s * 0.26, 1.99, 0.565, 10);
    iris.scale.set(1.15, 0.8, 0.5); iris.userData.noInk = true; g.add(iris);
    const core = ball(0.05, 0xfff2ff, s * 0.29, 2.03, 0.60, 6);
    core.userData.noInk = true; g.add(core);
    const brow = box(0.30, 0.075, 0.07, 0x180a16, s * 0.26, 2.16, 0.50);
    brow.rotation.z = s * 0.46; brow.userData.noInk = true; g.add(brow);
  }

  // 嘴 + 獠牙 + 金冠额饰
  const mouth = ball(0.20, 0x2a0a12, 0, 1.73, 0.55, 10);
  mouth.scale.set(1.25, 0.5, 0.35); mouth.userData.noInk = true; g.add(mouth);
  for (const s of [-1, 1]) {
    const fang = cone(0.045, 0.13, 0xfff6f2, s * 0.10, 1.78, 0.62, 5);
    fang.rotation.x = Math.PI; fang.userData.noInk = true; g.add(fang);
  }
  const crest = diamond(0.15, GOLD, 0, 2.32, 0.38, 2.4);
  g.add(crest);
  for (const s of [-1, 1]) {
    const sp = cone(0.05, 0.24, GOLD, s * 0.18, 2.28, 0.36, 5);
    sp.rotation.z = -s * 0.55; g.add(sp);
  }

  // ---- 分段弯角（黑角 + 金环） ----
  for (const s of [-1, 1]) {
    const base = new THREE.Vector3(s * 0.46, 2.38, -0.02);
    const TILT = [0.30, 0.68, 1.10, 1.55];
    const RAD = [0.205, 0.165, 0.125, 0.08];
    const LEN = [0.30, 0.28, 0.26, 0.28];
    for (let i = 0; i < 4; i++) {
      const t = TILT[i];
      const dir = new THREE.Vector3(s * Math.sin(t), Math.cos(t), 0);
      const c = base.clone().addScaledVector(dir, LEN[i] / 2);
      const rTop = RAD[i + 1] == null ? 0.02 : RAD[i + 1];
      const seg = cyl(rTop, RAD[i], LEN[i], 0x2e1e2c, c.x, c.y, c.z, 10);
      seg.rotation.z = -s * t;
      g.add(seg);
      // 金环
      const band = cyl(RAD[i] * 1.06, RAD[i] * 1.10, 0.075, GOLD,
        base.x + dir.x * 0.04, base.y + dir.y * 0.04, base.z, 10);
      band.rotation.z = -s * t;
      g.add(band);
      base.addScaledVector(dir, LEN[i]);
    }
    // 角尖金刺
    const spike = cone(0.06, 0.18, GOLD_L, base.x + s * 0.06, base.y + 0.04, base.z, 5);
    spike.rotation.z = -s * 1.9;
    g.add(spike);
  }

  // ---- 躯干 / 黑金甲 ----
  g.add(ball(0.52, SKIN, 0, 0.92, 0.02, 14));
  const plate = ball(0.50, ARMOR_L, 0, 1.02, 0.16, 14);
  plate.scale.set(1.02, 0.76, 0.72);
  g.add(plate);
  for (const s of [-1, 1]) {
    const trim = box(0.05, 0.40, 0.05, GOLD, s * 0.30, 1.04, 0.44);
    trim.rotation.z = -s * 0.30; g.add(trim);
  }
  g.add(box(0.46, 0.05, 0.07, GOLD, 0, 0.84, 0.40));
  const gemRing = diamond(0.19, GOLD, 0, 1.06, 0.47, 1.5);
  gemRing.scale.z = 0.35; g.add(gemRing);
  const gem = diamond(0.13, GLOW, 0, 1.06, 0.52, 1.5);
  gem.userData.noInk = true; g.add(gem);

  // 肩甲 + 金刺
  for (const s of [-1, 1]) {
    const p = ball(0.27, ARMOR_L, s * 0.58, 1.30, 0.04, 12);
    p.scale.set(1.1, 0.8, 0.9); g.add(p);
    for (let k = 0; k < 2; k++) {
      const sp = cone(0.08, 0.28, GOLD, s * (0.60 + k * 0.07), 1.46 - k * 0.07, 0.02, 5);
      sp.rotation.z = -s * (0.55 + k * 0.30); g.add(sp);
    }
  }

  // 手臂 / 护腕 / 金爪
  for (const s of [-1, 1]) {
    g.add(ball(0.15, SKIN, s * 0.56, 1.10, 0.06, 10));
    const gaunt = ball(0.17, ARMOR_L, s * 0.60, 0.80, 0.12, 12);
    gaunt.scale.set(0.9, 1.0, 0.9); g.add(gaunt);
    g.add(box(0.22, 0.06, 0.22, GOLD, s * 0.60, 0.94, 0.12));
    for (let k = 0; k < 3; k++) {
      const cl = cone(0.045, 0.22, GOLD_L, s * (0.55 + k * 0.07), 0.62, 0.16 + k * 0.05, 5);
      cl.rotation.x = Math.PI; cl.rotation.z = s * 0.24; g.add(cl);
    }
  }

  // 腰甲 / 战裙
  g.add(cyl(0.32, 0.54, 0.40, ARMOR_L, 0, 0.62, 0.06, 12));
  g.add(cyl(0.36, 0.36, 0.09, GOLD, 0, 0.87, 0.06, 12));
  const tabard = box(0.24, 0.46, 0.07, 0xb2121f, 0, 0.56, 0.38);
  tabard.rotation.x = -0.08; g.add(tabard);
  g.add(box(0.26, 0.06, 0.07, GOLD, 0, 0.33, 0.37));

  // 腿 / 金趾
  for (const s of [-1, 1]) {
    g.add(ball(0.20, SKIN_D, s * 0.28, 0.34, 0.05, 10));
    const foot = ball(0.21, ARMOR_L, s * 0.30, 0.12, 0.12, 10);
    foot.scale.set(1.0, 0.68, 1.3); g.add(foot);
    const toe = cone(0.06, 0.22, GOLD, s * 0.30, 0.06, 0.36, 5);
    toe.rotation.x = 1.4; g.add(toe);
  }

  // 尾巴 + 尖刺
  const tail1 = cyl(0.07, 0.13, 0.34, SKIN_D, 0, 0.55, -0.44, 8);
  tail1.rotation.x = -0.55; g.add(tail1);
  const tail2 = cyl(0.04, 0.07, 0.30, SKIN_D, 0, 0.34, -0.72, 8);
  tail2.rotation.x = -1.0; g.add(tail2);
  const spade = cone(0.13, 0.24, SKIN, 0, 0.20, -0.88, 4);
  spade.rotation.x = -1.55; spade.scale.z = 0.35; g.add(spade);

  outlineGroup(g, 1.07);
  // 建到 3.05 高再整体收到 0.9，游戏里看到的体型和旧版基本一致
  g.userData.height = 2.75;
  g.scale.setScalar(0.9);
  return g;
}

// ---------------- 场景装饰：灌木 / 石头 / 水晶 ----------------
export function buildBush() {
  const g = new THREE.Group();
  g.add(ball(0.42, 0x55a043, -0.36, 0.45, 0, 12));
  g.add(ball(0.46, 0x3f7a34, 0.36, 0.48, 0.04, 12));
  g.add(ball(0.44, 0x55a043, 0, 0.69, -0.06, 12));
  const b1 = ball(0.075, 0xd8504a, -0.27, 0.62, 0.34, 8); b1.userData.noInk = true; g.add(b1);
  const b2 = ball(0.065, 0xd8504a, 0.29, 0.71, 0.29, 8); b2.userData.noInk = true; g.add(b2);
  outlineGroup(g, 1.09);
  g.userData.height = 1.0;
  return g;
}

export function buildRock() {
  const g = new THREE.Group();
  const main = ball(0.55, 0x8a8d96, -0.06, 0.40, 0, 7);
  main.scale.set(1.08, 0.70, 0.95);
  g.add(main);
  const small = ball(0.28, 0x6a6e78, 0.44, 0.23, 0.20, 6);
  small.scale.set(1, 0.75, 0.9);
  g.add(small);
  outlineGroup(g, 1.07);
  g.userData.height = 0.78;
  return g;
}

// ---------------- 道具与深渊装饰：宝箱 / 红心 / 磁铁 / 炸弹 / 水晶 ----------------
export function buildChest() {
  const g = new THREE.Group();
  const WOOD = 0x734226, WOOD_D = 0x562f19, GOLD = 0xffd166, LOCK = 0x38f2ff;
  // 深棕木盒身
  g.add(box(0.86, 0.44, 0.60, WOOD, 0, 0.22, 0));
  // 弧形盖（横向圆柱，下半沉入盒身无缺口）
  const lid = cyl(0.30, 0.30, 0.86, WOOD_D, 0, 0.44, 0, 14);
  lid.rotation.z = Math.PI / 2;
  g.add(lid);
  // 金色包边与竖带
  g.add(box(0.90, 0.06, 0.64, GOLD, 0, 0.44, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.085, 0.46, 0.63, GOLD, s * 0.28, 0.23, 0));
    const band = cyl(0.318, 0.318, 0.085, GOLD, s * 0.28, 0.44, 0, 14);
    band.rotation.z = Math.PI / 2;
    g.add(band);
  }
  // 正面金色锁座 + 发光青色魔法锁扣
  g.add(box(0.22, 0.22, 0.06, GOLD, 0, 0.40, 0.31));
  const lockGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.075, 0),
    toon(LOCK, { emissive: 0x12c8ff, emissiveIntensity: 0.6 })
  );
  lockGem.position.set(0, 0.40, 0.35);
  lockGem.userData.noInk = true;
  g.add(lockGem);
  outlineGroup(g, 1.08);
  g.userData.height = 0.95;
  return g;
}

export function buildHeart() {
  const g = new THREE.Group();
  const RUBY = 0xff3358, EMISSIVE = 0x550618, GOLD = 0xffd166;
  const heartMat = () => toon(RUBY, { emissive: EMISSIVE, emissiveIntensity: 0.45 });
  for (const s of [-1, 1]) {
    const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10), heartMat());
    lobe.position.set(s * 0.18, 0.56, 0);
    lobe.scale.set(1.0, 1.0, 0.72);
    g.add(lobe);
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), heartMat());
  core.position.set(0, 0.47, 0);
  core.scale.set(1.12, 0.95, 0.72);
  g.add(core);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.37, 0.52, 14), heartMat());
  tip.position.set(0, 0.27, 0);
  tip.rotation.x = Math.PI;
  tip.scale.set(1.05, 1.0, 0.70);
  g.add(tip);
  // 白色反光高光点
  const spec = ball(0.065, 0xffffff, -0.19, 0.66, 0.145, 8);
  spec.scale.set(1.2, 0.75, 0.5);
  spec.rotation.z = 0.5;
  spec.userData.noInk = true;
  g.add(spec);
  const spec2 = ball(0.032, 0xffffff, -0.09, 0.72, 0.145, 6);
  spec2.userData.noInk = true;
  g.add(spec2);
  // 金色顶部光环
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.036, 8, 20),
    toon(GOLD, { emissive: 0x664400, emissiveIntensity: 0.3 })
  );
  halo.position.set(0, 0.94, 0);
  halo.rotation.x = Math.PI / 2;
  g.add(halo);
  outlineGroup(g, 1.08);
  g.userData.height = 1.08;
  return g;
}

export function buildMagnet() {
  const g = new THREE.Group();
  const BODY = 0x2d4e9e, RED = 0xff4258, CYAN = 0x2ee6ff, TRIM = 0xc8dcff;
  // U 形深金属蓝弯身
  const bend = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.115, 10, 18, Math.PI), toon(BODY));
  bend.position.set(0, 0.38, 0);
  bend.rotation.z = Math.PI;
  g.add(bend);
  // 两臂与亮红/亮青两极尖端
  for (const [s, col] of [[-1, RED], [1, CYAN]]) {
    g.add(cyl(0.115, 0.115, 0.20, BODY, s * 0.26, 0.48, 0, 12));
    g.add(cyl(0.122, 0.122, 0.04, TRIM, s * 0.26, 0.59, 0, 12));
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.118, 0.20, 12),
      toon(col, { emissive: col, emissiveIntensity: 0.25 })
    );
    tip.position.set(s * 0.26, 0.71, 0);
    g.add(tip);
    g.add(ball(0.118, col, s * 0.26, 0.81, 0, 10));
  }
  // 两极间微发光青色电弧球
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x7df5ff })
  );
  orb.position.set(0, 0.74, 0.02);
  orb.userData.noInk = true;
  g.add(orb);
  const arcRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.145, 0.018, 6, 16),
    new THREE.MeshBasicMaterial({ color: 0xc2fbff })
  );
  arcRing.position.set(0, 0.74, 0.02);
  arcRing.rotation.x = 0.5;
  arcRing.userData.noInk = true;
  g.add(arcRing);
  outlineGroup(g, 1.09);
  g.userData.height = 1.0;
  return g;
}

export function buildBomb() {
  const g = new THREE.Group();
  const OBSIDIAN = 0x262134, CAP = 0x483f5e, GOLD = 0xffd166, FUSE = 0xc9b186;
  // 暗黑曜石圆球
  g.add(ball(0.40, OBSIDIAN, 0, 0.42, 0, 16));
  // 金色符文腰带 + 发光符文点
  g.add(cyl(0.415, 0.415, 0.085, GOLD, 0, 0.42, 0, 16));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rune = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.042, 0),
      toon(i % 2 === 0 ? 0xff4fd8 : 0x38f2ff, { emissive: i % 2 === 0 ? 0xff22bb : 0x18d4ff, emissiveIntensity: 0.6 })
    );
    rune.position.set(Math.sin(a) * 0.425, 0.42, Math.cos(a) * 0.425);
    rune.userData.noInk = true;
    g.add(rune);
  }
  // 顶部引信帽与短引信
  g.add(cyl(0.14, 0.18, 0.11, CAP, 0, 0.81, 0, 10));
  g.add(cyl(0.155, 0.155, 0.03, GOLD, 0, 0.86, 0, 10));
  const fuse = cyl(0.036, 0.042, 0.16, FUSE, 0.04, 0.94, 0.02, 8);
  fuse.rotation.z = -0.45;
  g.add(fuse);
  // 亮品红/炽白火星
  const sparkOuter = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshBasicMaterial({ color: 0xff45d6 })
  );
  sparkOuter.position.set(0.09, 1.03, 0.03);
  sparkOuter.rotation.set(0.4, 0.3, 0.6);
  sparkOuter.userData.noInk = true;
  g.add(sparkOuter);
  const sparkInner = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  sparkInner.position.set(0.09, 1.03, 0.03);
  sparkInner.userData.noInk = true;
  g.add(sparkInner);
  outlineGroup(g, 1.08);
  g.userData.height = 1.15;
  return g;
}

export function buildCrystal() {
  const g = new THREE.Group();
  const ROCK = 0x322a44, ROCK_D = 0x241d33;
  // 暗岩底座
  const r1 = ball(0.46, ROCK, 0, 0.20, 0, 7);
  r1.scale.set(1.12, 0.55, 1.0);
  g.add(r1);
  const r2 = ball(0.28, ROCK_D, -0.32, 0.15, 0.18, 6);
  r2.scale.set(1.0, 0.55, 0.9);
  g.add(r2);
  const r3 = ball(0.24, ROCK_D, 0.34, 0.14, -0.12, 6);
  r3.scale.set(1.0, 0.55, 0.9);
  g.add(r3);
  // 3 根错落斜插的半透明感亮紫/品红棱柱水晶簇
  const shards = [
    { x: 0.00, y: 0.56, z: 0.00, rx: 0.06, rz: -0.08, r: 0.20, h: 0.72, col: 0xd94cff, em: 0x8a1cff },
    { x: -0.23, y: 0.44, z: 0.12, rx: 0.18, rz: 0.38, r: 0.15, h: 0.54, col: 0xff5ce8, em: 0xb8189c },
    { x: 0.24, y: 0.42, z: -0.06, rx: -0.14, rz: -0.40, r: 0.14, h: 0.50, col: 0xa764ff, em: 0x5c22cc },
  ];
  for (const s of shards) {
    const sg = new THREE.Group();
    const mat = toon(s.col, { emissive: s.em, emissiveIntensity: 0.52 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.78, s.r, s.h * 0.65, 6), mat);
    sg.add(body);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(s.r * 0.78, s.h * 0.38, 6), mat);
    tip.position.y = s.h * 0.515;
    sg.add(tip);
    const glint = new THREE.Mesh(
      new THREE.OctahedronGeometry(s.r * 0.42, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd2ff })
    );
    glint.position.set(-s.r * 0.18, s.h * 0.12, s.r * 0.58);
    glint.scale.set(0.45, 1.5, 0.35);
    glint.userData.noInk = true;
    sg.add(glint);
    sg.position.set(s.x, s.y, s.z);
    sg.rotation.set(s.rx, 0.3, s.rz);
    g.add(sg);
  }
  outlineGroup(g, 1.07);
  g.userData.height = 1.1;
  return g;
}

// ---------------- 渲染 ----------------
let _sharedRenderer = null;
function getRenderer(size) {
  if (!_sharedRenderer) {
    _sharedRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    _sharedRenderer.setClearColor(0x000000, 0);
    _sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  _sharedRenderer.setSize(size, size);
  return _sharedRenderer;
}

export function renderChar(builder, { size = 256, angle = 35, yaw = 0, frame = 0, anchorName = null, planeH = 2.5 } = {}) {
  const scene = new THREE.Scene();
  const model = builder();
  model.rotation.y = yaw;
  if (frame === 1) model.rotation.z = 0.04; // 待机呼吸帧的轻微倾斜
  scene.add(model);

  model.updateMatrixWorld(true);
  const bSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(model).getSize(bSize);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f86b0, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(-2, 4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd8ff, 0.55);
  rim.position.set(2, 2, -3);
  scene.add(rim);

  const baseH = (model.userData.height || 1.2) * 1.35;
  const H = Math.max(baseH, bSize.x * 1.24, bSize.y * 1.25);
  const cam = new THREE.OrthographicCamera(-H / 2, H / 2, H / 2, -H / 2, 0.1, 60);
  const rad = (angle * Math.PI) / 180;
  const dist = 8;
  const targetY = (model.userData.height || 1.2) * 0.48;
  cam.position.set(0, targetY + Math.sin(rad) * dist, Math.cos(rad) * dist);
  cam.lookAt(0, targetY, 0);

  const renderer = getRenderer(size);
  renderer.render(scene, cam);
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  canvas.getContext('2d').drawImage(renderer.domElement, 0, 0);
  const url = canvas.toDataURL('image/png');
  // 锚点：把模型上某个命名节点（如杖头宝石）投影成立绘平面局部坐标
  // x = 平面横向偏移（世界单位），u = 距平面底边的高度；与 player.js 的 ORB_AT 约定一致
  let anchor = null;
  if (anchorName) {
    model.updateMatrixWorld(true);
    const node = model.getObjectByName(anchorName);
    if (node) {
      const wp = new THREE.Vector3();
      node.getWorldPosition(wp);
      wp.project(cam);
      anchor = [wp.x * planeH * 0.5, planeH * 0.5 + wp.y * planeH * 0.5];
    }
  }
  return { canvas, url, anchor };
}

/**
 * 法师八方向立绘：5 个朝向（0/45/90/135/180°）× 待机/施法，左侧由镜像得到。
 * 同时导出每张施法帧的杖头宝石锚点，运行时充能球才能一直贴在杖尖上。
 */
export function renderMage8() {
  const yaws = [
    ['front', 0],
    ['frontside', Math.PI * 0.25],
    ['side', Math.PI * 0.5],
    ['backside', Math.PI * 0.75],
    ['back', Math.PI],
  ];
  const frames = {};
  const anchors = {};
  for (const [name, yaw] of yaws) {
    for (const pose of ['idle', 'cast']) {
      const key = pose === 'cast' ? `mage-cast-${name}` : `mage-${name}`;
      const r = renderChar(() => buildMage(pose), { yaw, anchorName: 'staffGem' });
      frames[key] = r.url;
      if (pose === 'cast') anchors[key] = r.anchor;
    }
  }
  return { frames, anchors };
}

// ---------------- 地面地块（2D 程序化纹理） ----------------
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function makeGrassTile(size = 256, seed = 7) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const rnd = seeded(seed);

  // 秘境夜光草地：深翡翠青绿底色
  x.fillStyle = '#1c3f34';
  x.fillRect(0, 0, size, size);

  const wrap = (fn) => {
    for (let dx = -size; dx <= size; dx += size) {
      for (let dy = -size; dy <= size; dy += size) {
        x.save(); x.translate(dx, dy); fn(); x.restore();
      }
    }
  };

  // 大块深青 / 暗翠苔藓斑块（3×3 无缝）
  for (let i = 0; i < 28; i++) {
    const px = rnd() * size, py = rnd() * size;
    const rx = 16 + rnd() * 34, ry = rx * (0.62 + rnd() * 0.35), rot = rnd() * Math.PI;
    const palettes = [
      `rgba(${18 + (rnd() * 14) | 0},${48 + (rnd() * 20) | 0},${44 + (rnd() * 16) | 0},0.55)`,
      `rgba(${24 + (rnd() * 18) | 0},${70 + (rnd() * 26) | 0},${54 + (rnd() * 18) | 0},0.48)`,
      `rgba(${20 + (rnd() * 14) | 0},${58 + (rnd() * 18) | 0},${64 + (rnd() * 18) | 0},0.40)`,
    ];
    const col = palettes[i % palettes.length];
    wrap(() => {
      x.fillStyle = col;
      x.beginPath();
      x.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
      x.fill();
    });
  }

  // 细微噪点
  for (let i = 0; i < 1800; i++) {
    const v = rnd();
    x.fillStyle = v > 0.5 ? 'rgba(180,255,235,0.035)' : 'rgba(6,16,14,0.085)';
    x.fillRect((rnd() * size) | 0, (rnd() * size) | 0, 1.5, 1.5);
  }

  // 柔和的青翠与淡荧光薄荷色草叶丛（3×3 无缝）
  for (let i = 0; i < 72; i++) {
    const px = rnd() * size, py = rnd() * size;
    const glow = i % 5 === 0;
    const col = glow
      ? `rgba(${96 + (rnd() * 40) | 0},${215 + (rnd() * 35) | 0},${178 + (rnd() * 35) | 0},0.46)`
      : `rgba(${42 + (rnd() * 28) | 0},${118 + (rnd() * 38) | 0},${88 + (rnd() * 28) | 0},0.72)`;
    const blades = [];
    for (let k = 0; k < 3; k++) {
      blades.push([
        (rnd() - 0.5) * 8, -5 - rnd() * 3,
        (rnd() - 0.5) * 14, -9 - rnd() * 6,
      ]);
    }
    wrap(() => {
      x.strokeStyle = col;
      x.lineWidth = glow ? 1.5 : 1.3;
      for (const [cx, cy, ex, ey] of blades) {
        x.beginPath();
        x.moveTo(px, py);
        x.quadraticCurveTo(px + cx, py + cy, px + ex, py + ey);
        x.stroke();
      }
    });
  }

  // 少量发光冰蓝 / 浅紫 / 暖金星点小花（克制明度，3×3 无缝）
  const flowerCols = [
    { petal: 'rgba(130,235,255,0.82)', glow: 'rgba(90,220,255,0.22)', core: '#e6fbff' },
    { petal: 'rgba(206,156,255,0.78)', glow: 'rgba(185,110,255,0.20)', core: '#f6e8ff' },
    { petal: 'rgba(255,216,130,0.76)', glow: 'rgba(255,196,80,0.18)', core: '#fff5d6' },
  ];
  for (let i = 0; i < 9; i++) {
    const px = rnd() * size, py = rnd() * size;
    const fc = flowerCols[i % flowerCols.length];
    const rot = rnd() * Math.PI;
    wrap(() => {
      const rg = x.createRadialGradient(px, py, 0, px, py, 7.5);
      rg.addColorStop(0, fc.glow);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = rg;
      x.beginPath(); x.arc(px, py, 7.5, 0, Math.PI * 2); x.fill();

      x.fillStyle = fc.petal;
      for (let k = 0; k < 5; k++) {
        const a = rot + (k / 5) * Math.PI * 2;
        x.beginPath();
        x.arc(px + Math.cos(a) * 2.2, py + Math.sin(a) * 2.2, 1.35, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = fc.core;
      x.beginPath(); x.arc(px, py, 1.15, 0, Math.PI * 2); x.fill();
    });
  }
  return c;
}

export function makeStoneTile(size = 256, seed = 11) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const rnd = seeded(seed);

  // 深色砖缝底色
  x.fillStyle = '#1b2231';
  x.fillRect(0, 0, size, size);

  const wrap = (fn) => {
    for (let dx = -size; dx <= size; dx += size) {
      for (let dy = -size; dy <= size; dy += size) {
        x.save(); x.translate(dx, dy); fn(); x.restore();
      }
    }
  };

  // 错缝排列的多种尺寸青灰石板（#333f54 ~ #45546e）
  const rowH = size / 4;
  const rows = [
    { off: 0, widths: [92, 68, 96] },
    { off: 44, widths: [72, 108, 76] },
    { off: 16, widths: [104, 64, 88] },
    { off: 58, widths: [68, 96, 92] },
  ];
  const gap = 3;
  const corners = [];

  for (let r = 0; r < rows.length; r++) {
    const py = r * rowH;
    let cx = rows[r].off;
    for (const w of rows[r].widths) {
      const px = cx % size;
      const t = rnd();
      const baseR = 51 + (t * 18) | 0;
      const baseG = 63 + (t * 21) | 0;
      const baseB = 84 + (t * 26) | 0;
      const col = `rgb(${baseR},${baseG},${baseB})`;
      corners.push([px, py]);
      wrap(() => {
        // 砖缝淡青色魔法微光
        x.strokeStyle = 'rgba(84,218,255,0.08)';
        x.lineWidth = 3;
        x.strokeRect(px + gap / 2, py + gap / 2, w - gap, rowH - gap);

        // 石板主体
        x.fillStyle = col;
        x.fillRect(px + gap / 2, py + gap / 2, w - gap, rowH - gap);

        // 轻微倒角高光（左上）与暗边（右下）
        x.strokeStyle = 'rgba(185,212,255,0.12)';
        x.lineWidth = 1.4;
        x.beginPath();
        x.moveTo(px + gap / 2 + 1, py + rowH - gap / 2 - 1);
        x.lineTo(px + gap / 2 + 1, py + gap / 2 + 1);
        x.lineTo(px + w - gap / 2 - 1, py + gap / 2 + 1);
        x.stroke();

        x.strokeStyle = 'rgba(10,14,24,0.36)';
        x.beginPath();
        x.moveTo(px + w - gap / 2 - 1, py + gap / 2 + 1);
        x.lineTo(px + w - gap / 2 - 1, py + rowH - gap / 2 - 1);
        x.lineTo(px + gap / 2 + 1, py + rowH - gap / 2 - 1);
        x.stroke();
      });
      cx += w;
    }
  }

  // 砖缝交汇处极细微的魔法微光点
  for (let i = 0; i < corners.length; i += 3) {
    const [px, py] = corners[i];
    wrap(() => {
      const rg = x.createRadialGradient(px, py, 0, px, py, 8);
      rg.addColorStop(0, 'rgba(95,225,255,0.16)');
      rg.addColorStop(1, 'rgba(95,225,255,0)');
      x.fillStyle = rg;
      x.beginPath(); x.arc(px, py, 8, 0, Math.PI * 2); x.fill();
    });
  }

  // 石材颗粒噪点
  for (let i = 0; i < 1400; i++) {
    x.fillStyle = rnd() > 0.5 ? 'rgba(220,235,255,0.035)' : 'rgba(8,12,20,0.075)';
    x.fillRect((rnd() * size) | 0, (rnd() * size) | 0, 1.8, 1.8);
  }

  // 风化裂纹（3×3 无缝）
  for (let i = 0; i < 7; i++) {
    let px = rnd() * size, py = rnd() * size;
    const pts = [[px, py]];
    for (let k = 0; k < 4; k++) {
      px += (rnd() - 0.5) * 26;
      py += (rnd() - 0.2) * 16;
      pts.push([px, py]);
    }
    wrap(() => {
      x.strokeStyle = 'rgba(18,22,34,0.56)';
      x.lineWidth = 1.3;
      x.beginPath();
      x.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) x.lineTo(pts[k][0], pts[k][1]);
      x.stroke();
    });
  }
  return c;
}

// ---------------- 展示板 ----------------
const chars = [
  ['小法师 · 正面', () => renderChar(buildMage)],
  ['小法师 · 侧面', () => renderChar(buildMage, { yaw: Math.PI * 0.34 })],
  ['小法师 · 背面', () => renderChar(buildMage, { yaw: Math.PI })],
  ['小法师 · 施法正', () => renderChar(() => buildMage('cast'))],
  ['小法师 · 施法侧', () => renderChar(() => buildMage('cast'), { yaw: Math.PI * 0.34 })],
  ['小法师 · 施法背', () => renderChar(() => buildMage('cast'), { yaw: Math.PI })],
  ['小恶魔（追击）', () => renderChar(buildDemon)],
  ['蝙蝠（快速）', () => renderChar(buildBat)],
  ['石头人（坦克/精英）', () => renderChar(buildGolem)],
  ['灌木', () => renderChar(buildBush)],
  ['石头', () => renderChar(buildRock)],
  ['狂战恶魔', () => renderChar(buildBrute)],
  ['骷髅萨满', () => renderChar(buildShaman)],
  ['恶魔领主', () => renderChar(buildBoss)],
  ['宝箱', () => renderChar(buildChest, { size: 128 })],
  ['红心', () => renderChar(buildHeart, { size: 128 })],
  ['磁铁', () => renderChar(buildMagnet, { size: 128 })],
  ['炸弹', () => renderChar(buildBomb, { size: 128 })],
  ['水晶', () => renderChar(buildCrystal, { size: 128 })],
];
const charBox = document.getElementById('chars');
globalThis.__SPRITES__ = {};
// 只有素材工坊整页（index.html）才渲染 showcase；mage8.html 等只复用建模/渲染函数
for (const [name, fn] of charBox ? chars : []) {
  const { canvas, url } = fn();
  globalThis.__SPRITES__[name] = url;
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.appendChild(canvas);
  const label = document.createElement('span');
  label.textContent = name;
  cell.appendChild(label);
  charBox.appendChild(cell);
}

const tileBox = document.getElementById('tiles');
for (const [name, fn] of tileBox ? [['草地', makeGrassTile], ['石板', makeStoneTile]] : []) {
  const c = fn(256);
  globalThis.__SPRITES__[name] = c.toDataURL('image/png');
  const cell = document.createElement('div');
  cell.className = 'cell';
  c.style.width = '128px'; c.style.height = '128px';
  cell.appendChild(c);
  const label = document.createElement('span');
  label.textContent = name;
  cell.appendChild(label);
  tileBox.appendChild(cell);
}

globalThis.__STUDIO_READY__ = true;
