// ============================================================
// 海外 H5 门户广告适配：Poki / CrazyGames。
// 由 window.__WEB_PLATFORM__（构建注入）或全局 SDK 自动识别；
// 无任何门户标记时 showRewarded 返回 null，交回浏览器模拟，保证本地可玩。
// 所有调用 try/catch 降级：广告失败绝不阻塞游戏。
//
// 广告期间必须静音并暂停交互（两家门户的 QA 硬性要求）：
// 这里通过 window 事件 'nm-ad-start' / 'nm-ad-end' 通知 audio.js 挂起/恢复 AudioContext。
//
// CrazyGames SDK v3：requestAd(type, { adStarted, adFinished, adError })，基于回调、不返回 Promise。
// Poki SDK：commercialBreak(onStart) / rewardedBreak(onStart) 返回 Promise；rewardedBreak resolve(true) = 完整看完。
// ============================================================
const g = (typeof window !== 'undefined') ? window : null;
const mode = g ? (g.__WEB_PLATFORM__ || (g.PokiSDK ? 'poki' : (g.CrazyGames ? 'crazygames' : null))) : null;
let ready = false;
let initP = null;
let adBusy = false;
let adsDisabled = !!(g && g.__DISABLE_ADS__);
let loadDone = false;
let loadingStarted = false;
let loadingStopped = false;
let wantGameplay = false;
let sentGameplay = false;
const readyCbs = [];
const adsChangeCbs = [];

const AD_TIMEOUT_MS = 120000; // 回调丢失时的兜底，避免游戏永远卡在“广告中”

function emit(name) {
  try { if (g && g.dispatchEvent) g.dispatchEvent(new Event(name)); } catch (e) { /* 静默 */ }
}
function adStart() { adBusy = true; emit('nm-ad-start'); }
function adEnd() { adBusy = false; emit('nm-ad-end'); }
function disableAds() {
  if (adsDisabled) return;
  adsDisabled = true;
  for (let i = 0; i < adsChangeCbs.length; i++) {
    try { adsChangeCbs[i](false); } catch (e) {}
  }
}

function flushLifecycle() {
  if (!ready || !g) return;
  if (mode === 'crazygames' && g.CrazyGames && g.CrazyGames.SDK && g.CrazyGames.SDK.game) {
    const gameSdk = g.CrazyGames.SDK.game;
    if (!loadingStarted) {
      loadingStarted = true;
      try { gameSdk.loadingStart(); } catch (e) {}
    }
    if (loadDone && !loadingStopped) {
      loadingStopped = true;
      try { gameSdk.loadingStop(); } catch (e) {}
    }
    if (wantGameplay && !sentGameplay && loadingStopped) {
      sentGameplay = true;
      try { gameSdk.gameplayStart(); } catch (e) {}
    } else if (!wantGameplay && sentGameplay) {
      sentGameplay = false;
      try { gameSdk.gameplayStop(); } catch (e) {}
    }
  } else if (mode === 'poki' && g.PokiSDK) {
    if (loadDone && !loadingStopped) {
      loadingStopped = true;
      try { g.PokiSDK.gameLoadingFinished(); } catch (e) {}
    }
    if (wantGameplay && !sentGameplay && loadingStopped) {
      sentGameplay = true;
      try { g.PokiSDK.gameplayStart(); } catch (e) {}
    } else if (!wantGameplay && sentGameplay) {
      sentGameplay = false;
      try { g.PokiSDK.gameplayStop(); } catch (e) {}
    }
  }
}

// CrazyGames 视频广告 → Promise<boolean>（true = 完整播放结束；false = 出错/无填充）
function cgRequestAd(type) {
  if (adsDisabled) return Promise.resolve(false);
  return new Promise((resolve) => {
    let done = false;
    let timer = 0;
    const finish = (ok) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      adEnd();
      resolve(ok);
    };
    try {
      timer = setTimeout(() => finish(false), AD_TIMEOUT_MS);
      g.CrazyGames.SDK.ad.requestAd(type, {
        adStarted: () => adStart(),
        adFinished: () => finish(true),
        adError: (err) => {
          const code = err && (err.code || err.error || err.reason);
          if (code === 'adsDisabled' || code === 'adsDisabledBasicLaunch' || code === 'adblock' || code === 'sdkDisabled') {
            disableAds();
          }
          finish(false);
        },
      });
    } catch (e) {
      finish(false);
    }
  });
}

export const WebAds = {
  mode,
  get busy() { return adBusy; },
  get ready() { return ready; },
  get adsAvailable() { return !adsDisabled; },
  onAdsChange(cb) {
    if (cb) adsChangeCbs.push(cb);
  },
  init() {
    if (!g || initP) return initP;
    initP = (async () => {
      if (mode === 'poki' && g.PokiSDK) {
        if (!loadingStarted) {
          loadingStarted = true;
          try { g.PokiSDK.gameLoadingStart && g.PokiSDK.gameLoadingStart(); } catch (e) {}
        }
        try { await g.PokiSDK.init(); } catch (e) { /* 降级 */ }
        ready = true;
        flushLifecycle();
      } else if (mode === 'crazygames' && g.CrazyGames && g.CrazyGames.SDK) {
        try { await g.CrazyGames.SDK.init(); } catch (e) {}
        ready = true;
        flushLifecycle();
        try {
          if (g.CrazyGames.SDK.environment === 'disabled') disableAds();
          else if (!adsDisabled && g.CrazyGames.SDK.ad && typeof g.CrazyGames.SDK.ad.hasAdblock === 'function') {
            const blocked = await g.CrazyGames.SDK.ad.hasAdblock();
            if (blocked) disableAds();
          }
        } catch (e) {}
      }
      if (ready) {
        while (readyCbs.length) {
          const cb = readyCbs.shift();
          try { cb(); } catch (e) {}
        }
      }
    })();
    return initP;
  },
  onReady(cb) {
    if (!cb) return;
    if (ready) { try { cb(); } catch (e) {} return; }
    readyCbs.push(cb);
  },
  loadingStart() {
    this.init();
  },
  loadingFinished() {
    loadDone = true;
    flushLifecycle();
  },
  gameplayStart() {
    wantGameplay = true;
    flushLifecycle();
  },
  gameplayStop() {
    wantGameplay = false;
    flushLifecycle();
  },
  // CrazyGames 云存档（SDK v3 data 模块，同步读/写，失败静默回退本地）
  getData(key) {
    if (!ready || mode !== 'crazygames') return null;
    try {
      const d = g && g.CrazyGames && g.CrazyGames.SDK && g.CrazyGames.SDK.data;
      return d && typeof d.getItem === 'function' ? d.getItem(key) : null;
    } catch (e) { return null; }
  },
  setData(key, value) {
    if (!ready || mode !== 'crazygames') return;
    try {
      const d = g && g.CrazyGames && g.CrazyGames.SDK && g.CrazyGames.SDK.data;
      if (d && typeof d.setItem === 'function') d.setItem(key, value);
    } catch (e) {}
  },
  // 插屏/中段广告：死亡结算等 gameplay 间隙调用（不一定会真的出广告，由门户决定）
  async commercialBreak() {
    if (initP) await initP;
    if (!ready || adBusy || adsDisabled) return;
    try {
      if (mode === 'poki') {
        await g.PokiSDK.commercialBreak(() => adStart());
        adEnd();
      } else if (mode === 'crazygames') {
        await cgRequestAd('midgame');
      }
    } catch (e) { adEnd(); }
  },
  // 激励视频：返回 true=完整看完发奖；false=跳过/失败不发奖；null=非门户环境，交回模拟
  async showRewarded() {
    if (initP) await initP;
    if (!mode) return adsDisabled ? false : null;
    if (!ready || adBusy || adsDisabled) return false; // 门户环境下 SDK 不可用或 Basic Launch 禁广告：不伪造奖励
    if (mode === 'poki') {
      try {
        const ok = await g.PokiSDK.rewardedBreak(() => adStart());
        adEnd();
        return !!ok;
      } catch (e) { adEnd(); return false; }
    }
    return cgRequestAd('rewarded');
  },
};
