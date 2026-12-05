// ============================================================
// 平台适配层：同一套代码跑「浏览器预览」「抖音小游戏」「海外 H5 门户」。
// 上层只依赖这个对象，不直接碰 tt.* / window.* / PokiSDK / CrazyGames
// ============================================================
import { WebAds } from './webads.js';

const hasTT = typeof tt !== 'undefined' && tt && typeof tt.createCanvas === 'function';

export const Platform = {
  isMini: hasTT,
  canvas: null,
  w: 0,
  h: 0,
  dpr: 1,
  isTouch: false,

  _down: null,
  _move: null,
  _up: null,
  _adInstance: null,

  init() {
    if (hasTT) {
      this.canvas = tt.createCanvas();
      const si = tt.getSystemInfoSync();
      this.w = si.windowWidth;
      this.h = si.windowHeight;
      this.dpr = Math.min(si.pixelRatio || 1, 2.5);
      this.isTouch = true;

      tt.onTouchStart((e) => this._emit('down', e));
      tt.onTouchMove((e) => this._emit('move', e));
      tt.onTouchEnd((e) => this._emit('up', e));
      tt.onTouchCancel((e) => this._emit('up', e));
    } else {
      this.canvas = document.getElementById('game');
      this.w = this.canvas.clientWidth || window.innerWidth || 1;
      this.h = this.canvas.clientHeight || window.innerHeight || 1;
      this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
      this.dpr = Math.min(window.devicePixelRatio || 1, this.isTouch ? 1.5 : 2);
      WebAds.init(); // 海外门户 SDK 初始化（异步、失败降级）

      const rel = (e) => {
        const r = this.canvas.getBoundingClientRect();
        const rw = r.width || this.w || 1;
        const rh = r.height || this.h || 1;
        return { x: (e.clientX - r.left) * (this.w / rw), y: (e.clientY - r.top) * (this.h / rh) };
      };
      const down = (e) => {
        e.preventDefault();
        const p = rel(e);
        this._emitXY('down', p.x, p.y, e.pointerId);
      };
      const move = (e) => {
        if (!this._downActive) return;
        e.preventDefault();
        const p = rel(e);
        this._emitXY('move', p.x, p.y, e.pointerId);
      };
      const up = (e) => {
        e.preventDefault();
        const p = rel(e);
        this._emitXY('up', p.x, p.y, e.pointerId);
      };
      this.canvas.addEventListener('pointerdown', down, { passive: false });
      this.canvas.addEventListener('pointermove', move, { passive: false });
      this.canvas.addEventListener('pointerup', up, { passive: false });
      this.canvas.addEventListener('pointercancel', up, { passive: false });
      window.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  },

  _downActive: false,
  _userActivated: false,

  onDown(cb) { this._down = cb; },
  onMove(cb) { this._move = cb; },
  onUp(cb) { this._up = cb; },

  _emit(type, e) {
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!t) return;
    this._emitXY(type, t.clientX, t.clientY, t.identifier);
  },

  _emitXY(type, x, y, id) {
    if (type === 'down') { this._downActive = true; this._userActivated = true; }
    if (type === 'up') this._downActive = false;
    const cb = type === 'down' ? this._down : type === 'move' ? this._move : this._up;
    if (cb) cb(x, y, id);
  },

  resize() {
    if (hasTT) return;
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
  },

  createCanvas() {
    return hasTT ? tt.createCanvas() : document.createElement('canvas');
  },

  // ---------- 激励视频 ----------
  /**
   * @returns {Promise<boolean>} 是否完整看完
   */
  async showRewarded() {
    if (hasTT) {
      const adId = this._adUnitId;
      if (!adId) return Promise.resolve(false);
      // 官方要求：创建前检查能力可用性，不可用则降级不阻塞主流程
      if (!(tt.canIUse && tt.canIUse('createRewardedVideoAd'))) return Promise.resolve(false);
      return new Promise((resolve) => {
        let done = false;
        let shown = false;
        let timer = 0;
        const finish = (v) => {
          if (done) return;
          done = true;
          if (timer) clearTimeout(timer);
          resolve(v);
        };
        try {
          if (!this._adInstance) {
            this._adInstance = tt.createRewardedVideoAd({ adUnitId: adId });
            // 奖励以 onClose 完成态为准：优先 count（激励再得），否则 isEnded
            this._adInstance.onClose((res) => {
              const n = typeof res?.count === 'number' ? res.count : (res?.isEnded === true ? 1 : 0);
              this._adClosed = true;
              finish(n > 0);
            });
            this._adInstance.onError(() => finish(false));
          }
          const ad = this._adInstance;
          // 仅对"拉取/拉起"阶段设超时；一旦展示成功就等 onClose，不提前拒发
          timer = setTimeout(() => { if (!shown) finish(false); }, 15000);
          ad.load()
            .then(() => ad.show())
            .then(() => { shown = true; })
            .catch(() => finish(false));
        } catch (err) {
          finish(false);
        }
      });
    }
    // 海外 H5 门户：有 SDK 走真实广告，无 SDK 回退浏览器模拟
    const web = await WebAds.showRewarded();
    if (web !== null) return web;
    return new Promise((resolve) => setTimeout(() => resolve(true), 2200));
  },

  loadingStart() { if (!hasTT) WebAds.loadingStart(); },
  loadingFinished() { if (!hasTT) WebAds.loadingFinished(); },
  gameplayStart() { WebAds.gameplayStart(); },
  gameplayStop() { WebAds.gameplayStop(); },
  commercialBreak() { return WebAds.commercialBreak(); },
  adsAvailable() {
    if (hasTT) return !!this._adUnitId && !!(tt.canIUse && tt.canIUse('createRewardedVideoAd'));
    return WebAds.adsAvailable;
  },
  onAdsChange(cb) { if (!hasTT) WebAds.onAdsChange(cb); },
  onCloudReady(cb) { if (!hasTT) WebAds.onReady(cb); },

  setAdUnitId(id) { this._adUnitId = id; },

  // ---------- 分享 ----------
  share(kills) {
    const p = { title: '', desc: '', channel: 'video' };
    const cfg = this._shareCfg || {};
    p.title = (cfg.title || '').replace('__KILLS__', String(kills));
    p.desc = cfg.desc || '';
    if (hasTT) {
      try { tt.shareAppMessage(p); } catch (e) { /* 静默 */ }
    } else {
      try {
        if (navigator.share) { navigator.share({ title: p.title, text: p.desc }); }
        else { console.log('[share]', p.title); }
      } catch (e) { /* 静默 */ }
    }
  },

  setShareCfg(cfg) { this._shareCfg = cfg; },

  // ---------- 其它 ----------
  vibrate(ms = 20, strong = false) {
    if (hasTT) {
      try { tt.vibrateShort({ type: strong ? 'heavy' : 'light' }); } catch (e) { /* 静默 */ }
    } else if (navigator.vibrate) {
      if (navigator.userActivation ? !navigator.userActivation.hasBeenActive : !this._userActivated) return;
      try { navigator.vibrate(ms); } catch (e) { /* 静默 */ }
    }
  },

  toast(msg) {
    if (hasTT) {
      try { tt.showToast({ title: msg, icon: 'none', duration: 1800 }); } catch (e) { /* 静默 */ }
    } else {
      console.log('[toast]', msg);
    }
  },

  loadSave(key) {
    try {
      if (hasTT) {
        const v = tt.getStorageSync(key);
        return v ? JSON.parse(v) : null;
      }
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
      const cloud = WebAds.getData(key);
      return cloud ? JSON.parse(cloud) : null;
    } catch (e) { return null; }
  },

  loadCloudSave(key) {
    if (hasTT) return null;
    try {
      const cloud = WebAds.getData(key);
      return cloud ? JSON.parse(cloud) : null;
    } catch (e) { return null; }
  },

  save(key, obj) {
    try {
      const s = JSON.stringify(obj);
      if (hasTT) {
        tt.setStorageSync(key, s);
      } else {
        try { localStorage.setItem(key, s); } catch (e) {}
        WebAds.setData(key, s);
      }
    } catch (e) { /* 静默 */ }
  },
};
