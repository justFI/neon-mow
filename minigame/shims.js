// ============================================================
// 抖音小游戏运行环境垫片（必须在 three.js 之前执行）
// 只补 three.js 真正会碰到的几个全局对象，不模拟整个 DOM。
// ============================================================

const g = globalThis;

g.window = g;
g.self = g;

if (typeof g.performance === 'undefined') {
  const t0 = Date.now();
  g.performance = { now: () => Date.now() - t0 };
}

if (typeof g.requestAnimationFrame !== 'function') {
  g.requestAnimationFrame = (cb) => setTimeout(() => cb(g.performance.now()), 16);
  g.cancelAnimationFrame = (id) => clearTimeout(id);
}

// ---------- canvas 兜底 ----------
// three.js 的 WebGLRenderer 会对传入的 canvas 调用
// addEventListener('webglcontextlost' / 'webglcontextrestored')，
// 还会读 canvas.style / clientWidth。小游戏的 canvas 没有这些，必须补。
// 注意：tt.createCanvas() 第一次调用返回上屏画布，所以主画布必须最先取。
function wrapCanvas(c) {
  if (!c || c.__shimmed) return c;
  c.__shimmed = true;
  if (typeof c.addEventListener !== 'function') c.addEventListener = () => {};
  if (typeof c.removeEventListener !== 'function') c.removeEventListener = () => {};
  if (typeof c.dispatchEvent !== 'function') c.dispatchEvent = () => false;
  if (typeof c.getBoundingClientRect !== 'function') {
    c.getBoundingClientRect = () => ({
      x: 0, y: 0, left: 0, top: 0,
      width: c.width || 0, height: c.height || 0,
      right: c.width || 0, bottom: c.height || 0,
    });
  }
  if (!c.style) c.style = {};
  if (typeof c.clientWidth !== 'number') {
    Object.defineProperty(c, 'clientWidth', { get: () => c.width, configurable: true });
    Object.defineProperty(c, 'clientHeight', { get: () => c.height, configurable: true });
  }
  if (typeof c.focus !== 'function') c.focus = () => {};
  return c;
}

const _createCanvas = tt.createCanvas.bind(tt);
tt.createCanvas = () => wrapCanvas(_createCanvas());
g.__TT_CREATE_CANVAS__ = _createCanvas;

if (typeof g.document === 'undefined') {
  g.document = {
    createElement(tag) {
      if (tag === 'canvas') return wrapCanvas(_createCanvas());
      if (tag === 'img') return tt.createImage();
      return { style: {}, getContext: () => null, addEventListener() {} };
    },
    createElementNS(ns, tag) {
      return g.document.createElement(tag);
    },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    getElementById() { return null; },
    body: { appendChild() {}, style: {} },
    documentElement: { style: {} },
    hidden: false,
    visibilityState: 'visible',
  };
}

if (typeof g.devicePixelRatio === 'undefined') {
  try { g.devicePixelRatio = tt.getSystemInfoSync().pixelRatio || 1; } catch (e) { g.devicePixelRatio = 1; }
}

if (typeof g.innerWidth === 'undefined') {
  try {
    const si = tt.getSystemInfoSync();
    g.innerWidth = si.windowWidth;
    g.innerHeight = si.windowHeight;
  } catch (e) { g.innerWidth = 375; g.innerHeight = 667; }
}

// 小游戏里没有 Web Audio，统一走 tt.createInnerAudioContext（见 audio.js）
if (typeof g.AudioContext === 'undefined') g.AudioContext = undefined;

// 横竖屏尺寸变化时同步（个别机型首次 windowWidth 拿到 0）
try {
  const si = tt.getSystemInfoSync();
  if (!si.windowWidth || !si.windowHeight) {
    tt.onWindowResize && tt.onWindowResize((r) => {
      g.innerWidth = r.windowWidth;
      g.innerHeight = r.windowHeight;
    });
  }
} catch (e) { /* 静默 */ }

// 禁止右滑退出等误触
try { tt.setKeepScreenOn({ keepScreenOn: true }); } catch (e) { /* 静默 */ }
