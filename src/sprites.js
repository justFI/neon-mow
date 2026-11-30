import * as THREE from '../vendor/three.min.js';
import { Platform } from './platform.js';
import { SPRITE_DATA } from './sprites-data.js';

// ============================================================
// 精灵素材加载与 2.5D 立绘工具
// 素材来源：tools/studio（three.js 程序化建模 → 卡通渲染 → 透明 PNG）
// 浏览器端用内联 dataURL；小游戏端用包内文件 assets/sprites/*.png
// ============================================================

export const SPRITE_FILES = [
  // 法师八方向：5 个朝向，左侧靠镜像
  'mage-front', 'mage-frontside', 'mage-side', 'mage-backside', 'mage-back',
  'mage-cast-front', 'mage-cast-frontside', 'mage-cast-side', 'mage-cast-backside', 'mage-cast-back',
  'demon-front', 'bat-front', 'golem-front',
  'brute-front', 'shaman-front', 'boss-front',
  'bush-front', 'rock-front', 'tile-grass', 'tile-stone', 'tile-void',
  'chest-front', 'heart-front', 'magnet-front', 'bomb-front', 'crystal-front',
];

// 相机 height 22 / back 12.5 的俯角 ≈ 60.4°，立绘平面要后仰同样角度才不变形
export const SPRITE_TILT = -Math.atan2(22, 12.5);
export const TILT_COS = Math.cos(SPRITE_TILT); // ≈0.493
export const TILT_SIN = Math.sin(SPRITE_TILT); // ≈-0.870（平面 +y 轴旋转后指向 -z）

const cache = new Map();
let ready = false;

export function spritesReady() { return ready; }

export function loadSprites() {
  if (ready) return Promise.resolve();
  const jobs = SPRITE_FILES.map((name) => new Promise((resolve) => {
    let img;
    try { img = Platform.isMini ? tt.createImage() : new Image(); }
    catch (e) { console.warn('[sprite] create fail', name); resolve(); return; }
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
      cache.set(name, tex);
      resolve();
    };
    img.onerror = (err) => { console.warn('[sprite] load fail', name, err && err.errMsg); resolve(); };
    img.src = Platform.isMini ? `assets/sprites/${name}.png` : SPRITE_DATA[name];
  }));
  return Promise.all(jobs).then(() => { ready = true; });
}

export function getTex(name) { return cache.get(name) || null; }

/** 立绘平面：cutout 渲染（alphaTest），深度正常写入，不用透明排序 */
export function makeSpriteMaterial(name) {
  return new THREE.MeshBasicMaterial({
    map: getTex(name),
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    toneMapped: false, // 素材已经是成品颜色，不再过 ACES，避免发灰
  });
}

/**
 * 立绘摆放：平面后仰对准相机，底边落在 (x, z) 地面位置。
 * @param {THREE.Object3D} dummy 复用的 Object3D
 * @param {number} h 平面高度（世界单位）
 */
export function poseSprite(dummy, x, z, h, w, flip, extraY = 0, roll = 0) {
  dummy.position.set(
    x,
    extraY + (h * TILT_COS) / 2,
    z + (h * TILT_SIN) / 2
  );
  dummy.rotation.set(SPRITE_TILT, 0, roll);
  // flip 支持布尔（兼容旧调用）与 -1~1 连续值：连续值用于左右转身的平滑镜像
  const sx = typeof flip === 'number' ? flip : (flip ? -1 : 1);
  dummy.scale.set(sx * w, h, 1);
  dummy.updateMatrix();
  return dummy;
}
