// 海外英文模式 i18n 残留中文探测脚本
// 注入 window.__WEB_PLATFORM__='poki' 并 hook fillText/strokeText 记录所有含 CJK 的渲染文本
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const pokiHtml = 'file://' + encodeURI(path.join(root, 'web-dist/poki/index.html'));
const CJK_RE = /[\u3400-\u9fff\uff00-\uffef]/;

// 1) 静态检查：枚举 src/game.js, src/hud.js, src/weapons.js, src/pickups.js 里所有 toast(...) 中的中文字面量，核对 src/i18n.js DICT
const i18nSrc = fs.readFileSync(path.join(root, 'src/i18n.js'), 'utf8');
const dictKeys = new Set();
for (const m of i18nSrc.matchAll(/'([^'\\]*(?:\\.[^'\\]*)*)'\s*:/g)) {
  dictKeys.add(m[1]);
}

const toastMissing = [];
for (const rel of ['src/game.js', 'src/hud.js', 'src/weapons.js', 'src/pickups.js']) {
  const code = fs.readFileSync(path.join(root, rel), 'utf8');
  for (const m of code.matchAll(/(?:\bhud\.|\b)toast\(([^;)]+)\)/g)) {
    const arg = m[1];
    for (const sm of arg.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)) {
      const lit = sm[2];
      if (!CJK_RE.test(lit)) continue;
      // 若是模板字符串含 ${...}，去掉 ${...} 看看是否有固定串，或直接报告
      if (sm[1] === '`' && lit.includes('${')) {
        toastMissing.push({ file: rel, text: lit, reason: 'template literal with interpolation' });
      } else if (!dictKeys.has(lit)) {
        toastMissing.push({ file: rel, text: lit, reason: 'missing in DICT' });
      }
    }
  }
}

// 2) 实机浏览器探测：覆盖所有状态与竖屏/横屏
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});

const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
await page.addInitScript(() => {
  window.__WEB_PLATFORM__ = 'poki';
  const re = /[\u3400-\u9fff\uff00-\uffef]/;
  window.__CJK__ = new Set();
  const wrap = (proto, name) => {
    const orig = proto[name];
    proto[name] = function (text, ...rest) {
      const s = String(text);
      if (re.test(s)) window.__CJK__.add(s);
      return orig.call(this, text, ...rest);
    };
  };
  wrap(CanvasRenderingContext2D.prototype, 'fillText');
  wrap(CanvasRenderingContext2D.prototype, 'strokeText');
});

const pageErrs = [];
page.on('pageerror', (e) => pageErrs.push(e.message));
await page.goto(pokiHtml, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForFunction(() => !!globalThis.__NEON_MOW__, { timeout: 30000 });
await page.waitForTimeout(300);

const runStates = async (tag) => {
  return page.evaluate((viewTag) => {
    const g = globalThis.__NEON_MOW__;
    cancelAnimationFrame(g._raf);
    const step = (n, dt = 1 / 60) => {
      for (let i = 0; i < n; i++) {
        g.update(dt);
        g.hud.update(dt, g);
      }
    };

    // A) ready（含 best 与每日任务未完成/可领取/已领取三种状态）
    g.state = 'ready';
    g.best = { time: 185, kills: 1234 };
    const daily = g.meta.ensureDaily();
    if (daily.tasks[0]) { daily.tasks[0].prog = daily.tasks[0].goal; daily.tasks[0].done = true; daily.tasks[0].claimed = false; }
    if (daily.tasks[1]) { daily.tasks[1].prog = daily.tasks[1].goal; daily.tasks[1].done = true; daily.tasks[1].claimed = true; }
    g.hud.dirty = true;
    g.hud.paint(g);

    // B) shop（含 lv=0、lv>0、maxed）
    g.state = 'shop';
    g.meta.s.cores = 500;
    g.meta.s.up.hp = 2;
    g.meta.s.up.dmg = g.meta.maxLv();
    g.hud.dirty = true;
    g.hud.paint(g);

    // C) playing + 各类 toast + BOSS 血条 + 暴走 + 连击
    g._startRun();
    step(2);
    // 触发各种 toast 与状态
    g.stats.combo = 100;
    g.stats.comboTime = 0.75;
    g.frenzy = 8;
    // 触发所有游戏内事件 toast
    g.hud.toast('自动攻击已开启'); g.hud.paint(g);
    g.hud.toast('暴走！出怪翻倍'); g.hud.paint(g);
    g.hud.toast('宝箱：额外强化'); g.hud.paint(g);
    g.hud.toast('宝箱出现在附近'); g.hud.paint(g);
    g.hud.toast('磁铁出现在附近'); g.hud.paint(g);
    g.hud.toast('秘法核爆出现在附近'); g.hud.paint(g);
    g.hud.toast('精英怪来袭'); g.hud.paint(g);
    g.hud.toast('BOSS 击破！大量经验 + 宝箱'); g.hud.paint(g);
    g.hud.toast('拉取广告中…'); g.hud.paint(g);
    g.hud.toast('复活成功 · 2 秒无敌'); g.hud.paint(g);
    g.hud.toast('广告位未配置'); g.hud.paint(g);
    g.hud.toast('未看完广告，无法复活'); g.hud.paint(g);
    g.hud.toast('未看完广告，无法翻倍'); g.hud.paint(g);
    g.hud.toast('已自动切换流畅画质'); g.hud.paint(g);
    g.hud.toast('强化成功'); g.hud.paint(g);
    g.hud.toast('晶核不足'); g.hud.paint(g);
    g.hud.toast('已满级'); g.hud.paint(g);
    g.hud.toast('已静音'); g.hud.paint(g);
    g.hud.toast('声音开启'); g.hud.paint(g);
    g.hud.toast('第一章 · 翠原'); g.hud.paint(g);
    g.hud.toast('第二章 · 石廊'); g.hud.paint(g);
    g.hud.toast('第三章 · 深渊'); g.hud.paint(g);
    g.hud.toast('终章 · 深渊核心'); g.hud.paint(g);
    g.pickups.dropXP(g.player.x + 6, g.player.z, 10);
    g.onPickupMagnet(); g.hud.paint(g);
    g.onPickupBomb(); g.hud.paint(g);
    g._doDash(); g.hud.paint(g);
    // 模拟 100 连击里程碑
    g.stats.combo = 99;
    g.onEnemyKilled({ x: g.player.x + 2, z: g.player.z, xp: 1, cfg: {} });
    g.hud.paint(g);
    // 模拟 BOSS 登场 + 阶段切换 + 狂暴/冲撞
    g._spawnBoss({ at: 70, name: '恶魔领主 · 先锋', hpMul: 1.0, size: 2.1, speedRatio: 0.55 });
    if (g.boss) {
      g.boss.bossPhase = 1; g.hud.paint(g);
      g.boss.hp = g.boss.maxHp * 0.5;
      g._updateBoss(1 / 60); g.hud.paint(g);
      g.boss.hp = g.boss.maxHp * 0.2;
      g.boss.chargeT = 0.001;
      g._updateBoss(1 / 60); g.hud.paint(g);
      g.boss.chargeWarn = 0.001;
      g._updateBoss(1 / 60); g.hud.paint(g);
    }

    // D) levelup（覆盖 new / lv / evo / passive / heal + 重随按钮）
    g.state = 'levelup';
    g.rerollLeft = 2;
    g.player.wp = { pulse: 4, orbit: 8, nova: 0, bolt: 1, meteor: 1 };
    g.player.passive = { dmg: 1, rate: 0, speed: 0, hp: 0, magnet: 0 };
    g.offers = [
      g._offerView({ type: 'new', id: 'nova' }),
      g._offerView({ type: 'lv', id: 'pulse' }),
      g._offerView({ type: 'evo', id: 'orbit' }),
    ];
    g.hud.dirty = true;
    g.hud.paint(g);
    g.offers = [
      g._offerView({ type: 'passive', id: 'dmg' }),
      g._offerView({ type: 'heal', id: 'heal' }),
      g._offerView({ type: 'lv', id: 'meteor' }),
    ];
    g.hud.paint(g);

    // E) dead（复活可用 + 复活机会已用完）
    g.state = 'dead';
    g.player.evolved.orbit = true;
    g.runAward = { total: 42, pay: 42, parts: { kills: 12, secs: 10, boss: 20, win: 0 }, doneNow: ['run_kills'] };
    g.reviveLeft = 1;
    g.runDoubled = false;
    g.hud.dirty = true;
    g.hud.paint(g);
    g.reviveLeft = 0;
    g.runDoubled = true;
    g.hud.paint(g);

    // F) win（未翻倍 + 已翻倍 + 每日任务完成）
    g.state = 'win';
    g.runAward = { total: 102, pay: 102, parts: { kills: 12, secs: 30, boss: 25, win: 60 }, doneNow: ['boss'] };
    g.runDoubled = false;
    g.hud.dirty = true;
    g.hud.paint(g);
    g.runDoubled = true;
    g.hud.paint(g);

    return { view: viewTag, cjk: [...window.__CJK__] };
  }, tag);
};

const r1 = await runStates('portrait-390x844');
await page.setViewportSize({ width: 1280, height: 720 });
await page.evaluate(() => globalThis.__NEON_MOW__.onResize());
await page.waitForTimeout(200);
const r2 = await runStates('landscape-1280x720');

const allCjk = [...new Set([...r1.cjk, ...r2.cjk])];
const docTitle = await page.title();
await browser.close();

console.log('=== STATIC TOAST CHECK ===');
console.log(toastMissing.length ? JSON.stringify(toastMissing, null, 2) : 'NONE');
console.log('\n=== RUNTIME CANVAS CJK (en mode) ===');
console.log(allCjk.length ? JSON.stringify(allCjk, null, 2) : 'NONE');
console.log('\n=== DOCUMENT TITLE ===', JSON.stringify(docTitle));
console.log('=== PAGE ERRORS ===', pageErrs.length ? pageErrs : 'none');

if (toastMissing.length || allCjk.length) {
  process.exitCode = 1;
}
