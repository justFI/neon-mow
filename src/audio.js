import { Platform } from './platform.js';

// ============================================================
// 音频（第十三轮重做）
// - 浏览器：WebAudio 程序化合成 SFX + 分层 BGM（lookahead 调度）
// - 抖音小游戏：播放 minigame/audio/*.wav（由 tools/gen-audio.mjs 用同一套合成代码离线渲染）
// 合成函数只依赖 (ctx, out, t0)，实时与离线（OfflineAudioContext）共用。
// ============================================================

export const SFX_NAMES = ['shoot', 'hit', 'kill', 'nova', 'bolt', 'hurt', 'levelup', 'chest',
  'click', 'crit', 'pick', 'boss', 'death', 'revive', 'dash', 'meteor', 'magnet', 'bomb'];

const SOUND_FILES = {};
for (const n of SFX_NAMES) SOUND_FILES[n] = `audio/${n}.wav`;
const BGM_FILES = { calm: 'audio/bgm_calm.wav', boss: 'audio/bgm_boss.wav' };
const HAS_AUDIO_FILES = true;
// 小游戏里同一音效的并发实例数（高频音效多开几个，避免互相截断）
const POOL = { shoot: 2, hit: 2, kill: 2, pick: 2, crit: 2, meteor: 2 };
// 新音效在小游戏端的音频文件回退映射（无需新增 .wav 资产）
const MINI_FALLBACK = { parry: 'crit', gaze: 'nova', shatter: 'kill', slam: 'boss', blackhole: 'bomb' };
// 高频音效最小间隔（秒）。浏览器与小游戏共用；小游戏有下限 MINI_GAP_FLOOR
const MIN_GAP = {
  shoot: 0.055, hit: 0.05, kill: 0.04, crit: 0.08, pick: 0.06, meteor: 0.06,
  shatter: 0.08, gaze: 0.12, parry: 0.10, slam: 0.12, blackhole: 0.25,
};
const MINI_GAP_FLOOR = 0.06;
const SFX_VOL_MINI = 0.7;
const BGM_VOL_MINI = 0.45;

// ---------- BGM 参数：A 小调，124 BPM，8 小节 I-VI-III-VII 循环（每和弦 2 小节）----------
export const BGM_BPM = 124;
export const BGM_BARS = 8;
const STEP = 60 / BGM_BPM / 4;            // 十六分音符
const BAR = STEP * 16;
const LOOP_STEPS = BGM_BARS * 16;
const LAYERS = ['base', 'drums', 'lead', 'boss'];

const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);
const CHORDS = [
  { bass: 45, pad: [57, 60, 64] },  // Am
  { bass: 41, pad: [53, 57, 60] },  // F
  { bass: 48, pad: [55, 60, 64] },  // C
  { bass: 43, pad: [55, 59, 62] },  // G
];
const LEAD = [
  [76, 72, 69, 72], [79, 76, 72, 69], [77, 76, 72, 69], [74, 72, 69, 67],
  [76, 79, 76, 72], [74, 76, 79, 84], [83, 79, 74, 71], [74, 71, 67, 74],
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

// ---------- 合成原语（ctx/out/t0 由调用方给出）----------
// 单个振荡器音：可选 pitch 滑动、低通、detune；指数包络
function voice(ctx, out, t0, o) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.f, t0);
  if (o.f2 && o.f2 !== o.f) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + o.dur);
  if (o.detune) osc.detune.value = o.detune;
  let node = osc;
  if (o.lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    f.Q.value = o.q || 0.7;
    osc.connect(f);
    node = f;
  }
  const atk = Math.min(o.atk || 0.006, o.dur * 0.5);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(o.peak, t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  node.connect(g);
  g.connect(out);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.03);
}

// 噪声击打（bandpass / lowpass / highpass）
function hitNoise(ctx, out, noise, t0, o) {
  if (!noise) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = o.type || 'bandpass';
  f.frequency.value = o.f;
  f.Q.value = o.q || 1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(o.peak, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(t0);
  src.stop(t0 + o.dur + 0.03);
}

// 铃声：正弦 + 一个轻微失谐的 2 倍泛音，快衰减
function bell(ctx, out, t0, f, dur, peak) {
  voice(ctx, out, t0, { type: 'sine', f, dur, peak, atk: 0.003 });
  voice(ctx, out, t0, { type: 'sine', f: f * 2, detune: 7, dur: dur * 0.45, peak: peak * 0.22, atk: 0.002 });
}

// 白噪声缓冲（固定种子：离线导出可复现）
export function makeNoise(ctx, seed = 1234) {
  const len = Math.floor(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = seed >>> 0;
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = s / 2147483648 - 1;
  }
  return buf;
}

// ---------- SFX：圆润可爱的卡通魔法风 ----------
export function synthSfx(name, ctx, out, t, noise) {
  switch (name) {
    case 'shoot': // 柔和的“咻”：三角波下扫 + 轻微二次泛音
      voice(ctx, out, t, { type: 'triangle', f: 1046, f2: 620, dur: 0.09, peak: 0.07, atk: 0.004, lp: 3200 });
      voice(ctx, out, t, { type: 'sine', f: 2093, f2: 1240, dur: 0.04, peak: 0.012, atk: 0.002 });
      break;
    case 'hit': // 短促的啪嗒
      hitNoise(ctx, out, noise, t, { type: 'bandpass', f: 2400, q: 2, dur: 0.04, peak: 0.07 });
      voice(ctx, out, t, { type: 'sine', f: 300, f2: 180, dur: 0.05, peak: 0.05, atk: 0.002 });
      break;
    case 'kill': // 有力的“噗”：正弦快速降调 + 一点咔嗒
      voice(ctx, out, t, { type: 'sine', f: 520, f2: 170, dur: 0.12, peak: 0.22, atk: 0.002 });
      hitNoise(ctx, out, noise, t, { type: 'bandpass', f: 1800, q: 1, dur: 0.02, peak: 0.12 });
      break;
    case 'nova': // 冲击波：低频正弦下扫 + 低通噪声 + 闪光铃
      voice(ctx, out, t, { type: 'sine', f: 330, f2: 90, dur: 0.4, peak: 0.22, atk: 0.01 });
      hitNoise(ctx, out, noise, t, { type: 'lowpass', f: 1200, q: 0.7, dur: 0.3, peak: 0.12 });
      bell(ctx, out, t + 0.03, 1046, 0.35, 0.05);
      break;
    case 'bolt': // 电弧“滋”
      voice(ctx, out, t, { type: 'triangle', f: 1500, f2: 300, dur: 0.12, peak: 0.09, atk: 0.002 });
      hitNoise(ctx, out, noise, t, { type: 'highpass', f: 3000, q: 0.7, dur: 0.08, peak: 0.06 });
      break;
    case 'hurt': // 软的“哼”
      voice(ctx, out, t, { type: 'triangle', f: 300, f2: 120, dur: 0.2, peak: 0.16, atk: 0.003, lp: 1500 });
      break;
    case 'levelup': // 上行琶音铃
      [523, 659, 784, 1047].forEach((f, i) => bell(ctx, out, t + i * 0.07, f, 0.5, 0.12));
      break;
    case 'chest': // 宝箱叮咚
      [784, 1047, 1319].forEach((f, i) => bell(ctx, out, t + i * 0.06, f, 0.45, 0.1));
      break;
    case 'click': // 小圆点
      voice(ctx, out, t, { type: 'sine', f: 1100, f2: 800, dur: 0.04, peak: 0.12, atk: 0.001 });
      break;
    case 'crit': // 暴击：三角冲击 + 闪亮铃 + 噪声
      voice(ctx, out, t, { type: 'triangle', f: 1200, f2: 300, dur: 0.14, peak: 0.16, atk: 0.002, lp: 3000 });
      bell(ctx, out, t + 0.01, 1568, 0.3, 0.07);
      hitNoise(ctx, out, noise, t, { type: 'highpass', f: 2600, q: 0.7, dur: 0.05, peak: 0.08 });
      break;
    case 'pick': // 拾取：两颗亮铃
      bell(ctx, out, t, 1319, 0.22, 0.09);
      bell(ctx, out, t + 0.04, 1976, 0.18, 0.05);
      break;
    case 'boss': // Boss 出场：厚重低音轰 + 低频噪声
      voice(ctx, out, t, { type: 'sine', f: 90, f2: 35, dur: 0.9, peak: 0.4, atk: 0.01 });
      voice(ctx, out, t, { type: 'triangle', f: 140, f2: 70, dur: 0.8, peak: 0.15, atk: 0.01, lp: 600 });
      hitNoise(ctx, out, noise, t, { type: 'lowpass', f: 450, q: 0.7, dur: 0.5, peak: 0.15 });
      break;
    case 'death': // 下行的哀伤音
      voice(ctx, out, t, { type: 'sine', f: 392, f2: 147, dur: 0.9, peak: 0.22, atk: 0.01 });
      hitNoise(ctx, out, noise, t, { type: 'lowpass', f: 600, q: 0.7, dur: 0.6, peak: 0.1 });
      break;
    case 'revive': // 复活：上行四音铃
      [392, 523, 659, 784].forEach((f, i) => bell(ctx, out, t + i * 0.06, f, 0.35, 0.1));
      break;
    case 'dash': // 魔力闪现：高频滤波风声扫频 + 清脆高音滑音
      hitNoise(ctx, out, noise, t, { type: 'bandpass', f: 3400, q: 1.4, dur: 0.14, peak: 0.14 });
      voice(ctx, out, t, { type: 'sine', f: 680, f2: 1480, dur: 0.15, peak: 0.11, atk: 0.004 });
      voice(ctx, out, t + 0.02, { type: 'triangle', f: 1120, f2: 1860, dur: 0.12, peak: 0.05, atk: 0.003, lp: 4200 });
      break;
    case 'meteor': // 秘法陨石：低沉火球轰击 + 低通爆裂噪声 + 金属火星泛音
      voice(ctx, out, t, { type: 'sine', f: 170, f2: 46, dur: 0.38, peak: 0.28, atk: 0.005 });
      voice(ctx, out, t, { type: 'triangle', f: 240, f2: 72, dur: 0.28, peak: 0.14, atk: 0.004, lp: 900 });
      hitNoise(ctx, out, noise, t, { type: 'lowpass', f: 1400, q: 0.8, dur: 0.36, peak: 0.18 });
      bell(ctx, out, t + 0.02, 880, 0.28, 0.055);
      break;
    case 'magnet': // 全屏磁铁：快速上行梦幻电子铃琶音
      [587, 740, 880, 1175, 1480].forEach((f, i) => bell(ctx, out, t + i * 0.045, f, 0.20, 0.095));
      voice(ctx, out, t, { type: 'sine', f: 440, f2: 1320, dur: 0.34, peak: 0.06, atk: 0.02 });
      break;
    case 'bomb': // 秘法核爆：超低频震爆下扫 + 宽频冲击波噪声 + 亮铃余韵
      voice(ctx, out, t, { type: 'sine', f: 140, f2: 32, dur: 0.52, peak: 0.34, atk: 0.004 });
      voice(ctx, out, t, { type: 'sawtooth', f: 220, f2: 52, dur: 0.42, peak: 0.12, atk: 0.004, lp: 850 });
      hitNoise(ctx, out, noise, t, { type: 'lowpass', f: 2400, q: 0.6, dur: 0.45, peak: 0.22 });
      bell(ctx, out, t + 0.04, 1047, 0.48, 0.08);
      bell(ctx, out, t + 0.09, 1568, 0.44, 0.06);
      break;
    case 'parry': // 魔核斩断 / 极限闪避：清脆金属钟鸣和弦 + 高频斩空风声
      bell(ctx, out, t, 1175, 0.28, 0.14);
      bell(ctx, out, t + 0.02, 1760, 0.30, 0.11);
      bell(ctx, out, t + 0.04, 2349, 0.32, 0.08);
      hitNoise(ctx, out, noise, t, { type: 'highpass', f: 2800, q: 1.2, dur: 0.12, peak: 0.14 });
      break;
    case 'gaze': // 虚空凝视节拍重压：深沉低频叩击 + 幽冥共振音
      voice(ctx, out, t, { type: 'sine', f: 130, f2: 52, dur: 0.24, peak: 0.24, atk: 0.005 });
      voice(ctx, out, t, { type: 'triangle', f: 660, f2: 540, dur: 0.22, peak: 0.08, atk: 0.008, lp: 2200 });
      break;
    case 'shatter': // 道具碎裂：清脆短碎响 + 高音微铃
      hitNoise(ctx, out, noise, t, { type: 'bandpass', f: 1900, q: 1.6, dur: 0.07, peak: 0.11 });
      voice(ctx, out, t, { type: 'sine', f: 1600, f2: 900, dur: 0.08, peak: 0.05, atk: 0.002 });
      break;
    case 'slam': // 震地砸击 / 裂地爆：厚重低音重锤 + 低通闷响
      voice(ctx, out, t, { type: 'sine', f: 110, f2: 38, dur: 0.38, peak: 0.30, atk: 0.004 });
      hitNoise(ctx, out, noise, t, { type: 'lowpass', f: 750, q: 0.8, dur: 0.28, peak: 0.18 });
      break;
    case 'blackhole': // 引力黑洞坍缩：暗色下行扫频 + 宽频吸扯噪声
      voice(ctx, out, t, { type: 'sawtooth', f: 260, f2: 48, dur: 0.65, peak: 0.16, atk: 0.02, lp: 720 });
      voice(ctx, out, t, { type: 'sine', f: 120, f2: 34, dur: 0.65, peak: 0.28, atk: 0.01 });
      hitNoise(ctx, out, noise, t, { type: 'bandpass', f: 620, q: 0.9, dur: 0.55, peak: 0.16 });
      break;
    default:
      break;
  }
}

// ---------- BGM 分层 ----------
// 各层目标增益。mood: calm | frenzy | boss；x: 强度 0..1
export function bgmLayerTargets(mood, x) {
  const xi = clamp(+x || 0, 0, 1);
  const floor = mood === 'boss' ? 0.8 : mood === 'frenzy' ? 0.6 : 0;
  return {
    base: 0.9,
    drums: 0.55 * Math.max(xi, floor),
    lead: mood === 'calm' ? 0 : 0.5 * (0.4 + 0.6 * xi),
    boss: mood === 'boss' ? 0.8 : 0,
  };
}

export function makeLayers(ctx, dest, targets) {
  const layers = {};
  for (const k of LAYERS) {
    const g = ctx.createGain();
    g.gain.value = targets[k];
    g.connect(dest);
    layers[k] = g;
  }
  return layers;
}

// 调度一个十六分音符步（step 取 0..LOOP_STEPS-1，t 为绝对时间）
export function scheduleBgmStep(ctx, L, step, t, noise) {
  const bar = (step >> 4) & 7;
  const six = step & 15;
  const ch = CHORDS[bar >> 1];
  const bass = ch.bass;

  // base：低音 + 柔和垫音 + 三角琶音
  if (six % 4 === 0) voice(ctx, L.base, t, { type: 'triangle', f: NOTE(bass), dur: 0.22, peak: 0.32, atk: 0.006 });
  else if (six % 4 === 2) voice(ctx, L.base, t, { type: 'triangle', f: NOTE(bass + 12), dur: 0.16, peak: 0.12, atk: 0.005 });
  if (six === 0) {
    for (const m of ch.pad) voice(ctx, L.base, t, { type: 'sine', f: NOTE(m), dur: BAR * 0.98, peak: 0.035, atk: 0.12 });
  }
  if (six % 2 === 1) {
    const m = ch.pad[(step >> 1) % 3] + 12;
    voice(ctx, L.base, t, { type: 'triangle', f: NOTE(m), dur: 0.12, peak: 0.045, atk: 0.005 });
  }

  // drums：底鼓 / 军鼓 / 踩镲
  if (six === 0 || six === 8 || ((bar & 1) && six === 10)) {
    voice(ctx, L.drums, t, { type: 'sine', f: 150, f2: 42, dur: 0.2, peak: 0.8, atk: 0.002 });
  }
  if (six === 4 || six === 12) {
    hitNoise(ctx, L.drums, noise, t, { type: 'bandpass', f: 1800, q: 0.8, dur: 0.14, peak: 0.4 });
    voice(ctx, L.drums, t, { type: 'triangle', f: 190, f2: 160, dur: 0.1, peak: 0.16, atk: 0.002 });
  }
  if (six % 2 === 0) hitNoise(ctx, L.drums, noise, t, { type: 'highpass', f: 7000, dur: 0.035, peak: 0.1 });
  else hitNoise(ctx, L.drums, noise, t, { type: 'highpass', f: 7000, dur: 0.02, peak: 0.035 });

  // lead：四分音符旋律（方波经低通，柔和）
  if (six % 4 === 0) {
    const m = LEAD[bar][six >> 2];
    voice(ctx, L.lead, t, { type: 'square', f: NOTE(m), dur: 0.42, peak: 0.05, atk: 0.012, lp: 2400, q: 0.5 });
  }

  // boss：暗色低频脉冲 + 三全音持续音（紧张感）
  if (six % 2 === 0) {
    voice(ctx, L.boss, t, { type: 'sawtooth', f: NOTE(bass - 12), dur: 0.11, peak: 0.16, atk: 0.004, lp: 360, q: 3 });
  }
  if (six === 0) {
    voice(ctx, L.boss, t, { type: 'sine', f: NOTE(bass - 12), dur: BAR * 0.98, peak: 0.08, atk: 0.1 });
    voice(ctx, L.boss, t, { type: 'sine', f: NOTE(bass - 6), dur: BAR * 0.98, peak: 0.05, atk: 0.1 });
  }
}

// ---------- 离线渲染（供 tools/gen-audio.mjs 调用，返回 float 数组）----------
export async function renderSfxPcm(name, sr = 22050) {
  const TAIL = 1.2;
  const ctx = new OfflineAudioContext(1, Math.ceil(TAIL * sr), sr);
  synthSfx(name, ctx, ctx.destination, 0, makeNoise(ctx, 777));
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  let last = d.length - 1;
  while (last > 0 && Math.abs(d[last]) < 1e-4) last--;
  const n = Math.min(d.length, last + Math.round(0.03 * sr));
  return Array.from(d.subarray(0, n));
}

// 渲染一个完整的 8 小节循环。尾音折回开头，保证无缝循环。
export async function renderBgmPcm(mood, x, sr = 16000) {
  const L = LOOP_STEPS * STEP;
  const N = Math.round(L * sr);
  const TAIL = Math.round(0.5 * sr);
  const ctx = new OfflineAudioContext(1, N + TAIL, sr);
  const noise = makeNoise(ctx, 4242);
  const layers = makeLayers(ctx, ctx.destination, bgmLayerTargets(mood, x));
  for (let s = 0; s < LOOP_STEPS; s++) scheduleBgmStep(ctx, layers, s, s * STEP, noise);
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  const out = new Array(N);
  for (let i = 0; i < N; i++) out[i] = d[i] + (i < TAIL ? d[i + N] : 0);
  return out;
}

// ---------- 运行时 ----------
export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.last = {};
    this.vol = 0.85;
    this.muted = false;
    // BGM（浏览器）
    this.bgmBus = null;
    this.duckNode = null;
    this.layers = null;
    this.bgmTimer = null;
    this.bgmOn = false;
    this.bgmStep = 0;
    this.bgmNext = 0;
    this.mood = 'calm';
    this.intensity = 0;
    // 小游戏
    this.inner = {};
    this.poolIdx = {};
    this.miniBgm = null;
    this.miniBgmOn = false;
    this.miniVol = { calm: 0, boss: 0 };
    this.miniTarget = 'calm';
    this.miniTimer = null;
    this.duckF = 1;
    this._duckT = null;
  }

  init() {
    if (Platform.isMini) { this._miniInit(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.vol;
      this.master.connect(this.ctx.destination);
      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.value = 0.2;
      this.duckNode = this.ctx.createGain();
      this.bgmBus.connect(this.duckNode);
      this.duckNode.connect(this.master);
      this.layers = makeLayers(this.ctx, this.bgmBus, bgmLayerTargets('calm', 0));
      this.noiseBuf = makeNoise(this.ctx);
      this.ctx.onstatechange = () => {
        if (!this.ctx) return;
        if (this.ctx.state === 'running') this._onRunning();
        else this._pauseBgmTimer();
      };
    } catch (e) { this.ctx = null; }
    // 浏览器自动播放策略：开局直进战斗时 AudioContext 处于 suspended，
    // 挂起期间不创建音频节点，等首次真实用户交互再解锁并拉起 BGM。
    try {
      const unlock = () => {
        if (this._adHold || !this.ctx) return;
        if (this.ctx.state === 'running') { this._cleanupUnlock(); return; }
        this.resume();
      };
      this._cleanupUnlock = () => {
        try {
          window.removeEventListener('pointerdown', unlock, true);
          window.removeEventListener('touchstart', unlock, true);
          window.removeEventListener('keydown', unlock, true);
        } catch (e) { /* 静默 */ }
        this._cleanupUnlock = null;
      };
      if (this.ctx && this.ctx.state !== 'running') {
        window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
        window.addEventListener('touchstart', unlock, { capture: true, passive: true });
        window.addEventListener('keydown', unlock, { capture: true, passive: true });
      }
    } catch (e) { /* 静默 */ }
    // 海外门户广告期间必须静音：webads.js 发 'nm-ad-start' / 'nm-ad-end'，这里挂起/恢复 AudioContext
    try {
      window.addEventListener('nm-ad-start', () => {
        this._adHold = true;
        this._pauseBgmTimer();
        if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
      });
      window.addEventListener('nm-ad-end', () => {
        this._adHold = false;
        if (this.ctx && this.ctx.state === 'suspended') {
          const p = this.ctx.resume();
          if (p && p.then) p.then(() => this._onRunning()).catch(() => {});
        } else {
          this._onRunning();
        }
      });
    } catch (e) { /* 静默 */ }
  }

  _onRunning() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this._cleanupUnlock) this._cleanupUnlock();
    this._applyMix(0.05);
    if (this.bgmOn) this._startBgmTimer();
  }

  _startBgmTimer() {
    if (!this.ctx || !this.bgmOn || this.bgmTimer || this.ctx.state !== 'running') return;
    this.bgmNext = this.ctx.currentTime + 0.08;
    this.bgmTimer = setInterval(() => this._bgmPump(), 25);
    this._bgmPump();
  }

  _pauseBgmTimer() {
    if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; }
  }

  resume() {
    if (this._adHold || !this.ctx) return; // 广告播放中不要被点击恢复
    if (this.ctx.state === 'suspended') {
      const p = this.ctx.resume();
      if (p && p.then) p.then(() => this._onRunning()).catch(() => {});
    } else if (this.ctx.state === 'running') {
      this._onRunning();
    }
  }

  _can(name, gap) {
    const t = nowMs();
    if (this.last[name] && t - this.last[name] < gap * 1000) return false;
    this.last[name] = t;
    return true;
  }

  play(name) {
    if (this.muted) return;
    if (Platform.isMini) { this._miniPlay(name); return; }
    if (!this.ctx || this.ctx.state !== 'running') return;
    const gap = MIN_GAP[name];
    if (gap && !this._can(name, gap)) return;
    synthSfx(name, this.ctx, this.master, this.ctx.currentTime, this.noiseBuf);
  }

  // ---------- BGM 公共 API ----------
  startBGM() {
    if (Platform.isMini) { this._miniStartBgm(); return; }
    if (!this.ctx || this.bgmOn) return;
    this.bgmOn = true;
    this.bgmStep = 0;
    if (this.ctx.state === 'running') this._startBgmTimer();
  }

  stopBGM() {
    if (Platform.isMini) { this._miniStopBgm(); return; }
    this._pauseBgmTimer();
    this.bgmOn = false;
  }

  // 强度 0..1：平滑推拉 drums / lead 增益
  setIntensity(x) {
    this.intensity = clamp(+x || 0, 0, 1);
    if (Platform.isMini) return;
    this._applyMix(0.25);
  }

  // 'calm' | 'frenzy' | 'boss'：约 1 秒交叉淡化各层
  setMood(m) {
    if (m !== 'calm' && m !== 'frenzy' && m !== 'boss') return;
    this.mood = m;
    if (Platform.isMini) { this.miniTarget = m === 'boss' ? 'boss' : 'calm'; return; }
    this._applyMix(0.3);
  }

  // 短暂压低 BGM（boss 音效 / 升级时用）。amount 0..0.95，sec 秒
  duck(amount = 0.5, sec = 0.6) {
    const a = clamp(+amount || 0, 0, 0.95);
    if (Platform.isMini) {
      this.duckF = 1 - a;
      clearTimeout(this._duckT);
      this._duckT = setTimeout(() => { this.duckF = 1; }, sec * 1000);
      return;
    }
    if (!this.ctx || !this.duckNode || this.ctx.state !== 'running') return;
    const g = this.duckNode.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(1 - a, now, 0.02);
    g.setTargetAtTime(1, now + sec, 0.12);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.vol;
    return this.muted;
  }

  // ---------- 浏览器 BGM 内部 ----------
  _applyMix(tc) {
    if (!this.layers || !this.ctx || this.ctx.state !== 'running') return;
    const t = bgmLayerTargets(this.mood, this.intensity);
    const now = this.ctx.currentTime;
    for (const k of LAYERS) {
      const p = this.layers[k].gain;
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.setTargetAtTime(t[k], now, tc);
    }
  }

  _bgmPump() {
    const ctx = this.ctx;
    if (!ctx || !this.layers || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.muted) { this.bgmNext = now + 0.08; return; }
    if (this.bgmNext < now) this.bgmNext = now + 0.03;
    let guard = 0;
    while (this.bgmNext < now + 0.12 && guard++ < 16) {
      scheduleBgmStep(ctx, this.layers, this.bgmStep % LOOP_STEPS, this.bgmNext, this.noiseBuf);
      this.bgmNext += STEP;
      this.bgmStep++;
    }
  }

  // ---------- 小游戏（tt.createInnerAudioContext）----------
  _miniInit() {
    if (!HAS_AUDIO_FILES) return;
    for (const k of SFX_NAMES) {
      const list = [];
      const n = POOL[k] || 1;
      for (let i = 0; i < n; i++) {
        try {
          const a = tt.createInnerAudioContext();
          a.src = SOUND_FILES[k];
          a.volume = (MIN_GAP[k] ? 0.5 : SFX_VOL_MINI);
          list.push(a);
        } catch (e) { /* 静默 */ }
      }
      this.inner[k] = list;
    }
  }

  _miniPlay(name) {
    const key = this.inner[name] ? name : MINI_FALLBACK[name];
    const list = key ? this.inner[key] : null;
    if (!list || !list.length) return;
    const gap = MIN_GAP[name] || MIN_GAP[key];
    if (gap && !this._can(name, Math.max(gap, MINI_GAP_FLOOR))) return;
    const idx = this.poolIdx[key] || 0;
    this.poolIdx[key] = (idx + 1) % list.length;
    try { list[idx].stop(); list[idx].play(); } catch (e) { /* 静默 */ }
  }

  _miniStartBgm() {
    if (this.miniBgmOn) return;
    try {
      if (!this.miniBgm) {
        this.miniBgm = {};
        for (const k of ['calm', 'boss']) {
          const a = tt.createInnerAudioContext();
          a.src = BGM_FILES[k];
          a.loop = true;
          a.volume = 0;
          this.miniBgm[k] = a;
        }
      }
      this.miniVol = { calm: 0, boss: 0 };
      for (const k of ['calm', 'boss']) {
        try { this.miniBgm[k].stop(); } catch (e) { /* 静默 */ }
        this.miniBgm[k].play();
      }
      this.miniBgmOn = true;
      this.miniTimer = setInterval(() => this._miniTick(), 80);
      this._miniTick();
    } catch (e) { /* 静默 */ }
  }

  _miniStopBgm() {
    if (this.miniTimer) { clearInterval(this.miniTimer); this.miniTimer = null; }
    if (this.miniBgm) {
      for (const k of ['calm', 'boss']) { try { this.miniBgm[k].pause(); } catch (e) { /* 静默 */ } }
    }
    this.miniBgmOn = false;
  }

  // 每 80ms 把两条轨道的音量朝目标推进一步（约 1 秒完成交叉淡化）
  _miniTick() {
    if (!this.miniBgm) return;
    const step = BGM_VOL_MINI * 0.08 / 0.9;
    for (const k of ['calm', 'boss']) {
      const want = (!this.muted && this.miniTarget === k) ? BGM_VOL_MINI * this.duckF : 0;
      let v = this.miniVol[k];
      v += clamp(want - v, -step, step);
      this.miniVol[k] = v;
      try { this.miniBgm[k].volume = clamp(v, 0, 1); } catch (e) { /* 静默 */ }
    }
  }
}
