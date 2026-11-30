import * as THREE from '../vendor/three.min.js';
import { EffectComposer } from '../vendor/post/EffectComposer.js';
import { RenderPass } from '../vendor/post/RenderPass.js';
import { UnrealBloomPass } from '../vendor/post/UnrealBloomPass.js';
import { OutputPass } from '../vendor/post/OutputPass.js';

/**
 * 泛光后期管线：RenderPass → UnrealBloom → OutputPass(ACES 色调映射 + sRGB)
 * 阈值以下的暗部不参与泛光，只有高亮核心/弹体/粒子会发光，
 * 这是"霓虹感"的关键：亮部溢出光晕，暗部保持干净。
 *
 * 小游戏端（抖音）的 WebGL 后端对浮点渲染目标支持不完整，
 * 泛光强度会被截断、整体也会偏暗，所以这里按平台给两套标定。
 */
export function createPostFX(renderer, scene, camera, w, h, dpr, opts = {}) {
  const exposure = opts.exposure != null ? opts.exposure : 1.12;
  const strength = opts.strength != null ? opts.strength : 0.85;
  const threshold = opts.threshold != null ? opts.threshold : 0.62;
  const radius = opts.radius != null ? opts.radius : 0.55;

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;

  const composer = new EffectComposer(renderer);
  // 泛光管线像素比封顶 2，低端机省一半填充率
  composer.setPixelRatio(Math.min(dpr, 2));
  composer.setSize(w, h);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(Math.max(64, w >> 1), Math.max(64, h >> 1)),
    strength,
    radius,
    threshold
  );
  composer.addPass(bloom);

  const output = new OutputPass();
  composer.addPass(output);

  // 诊断：浮点渲染目标是否可用（不可用时泛光只会剩一点点）
  let rtType = 'unknown';
  try {
    const rt = composer.renderTarget1;
    rtType = rt && rt.texture ? String(rt.texture.type) : 'none';
  } catch (e) { /* 静默 */ }

  return {
    composer,
    bloom,
    enabled: true,
    exposure,
    diag: {
      rtType,
      isWebGL2: !!(renderer.capabilities && renderer.capabilities.isWebGL2),
      floatRT: !!(renderer.extensions &&
        (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))),
      outputColorSpace: renderer.outputColorSpace,
    },
    setSize(nw, nh, ndpr) {
      composer.setPixelRatio(Math.min(ndpr, 2));
      composer.setSize(nw, nh);
    },
  };
}
