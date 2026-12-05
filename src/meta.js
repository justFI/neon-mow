// ============================================================
// 局外成长：晶核货币 / 永久强化 / 每日任务
// 存档 key: 'neon_mow_meta_v1'
// { cores, up: {hp,dmg,speed,crit,magnet,xp}, daily: {date, tasks:[{id,goal,prog,done,claimed}]}, totalRuns }
// 全部数值在 config.js 的 META_CORE / META_UP / DAILY。
// 全新存档（所有强化 0）时对局数值与改动前完全一致。
// ============================================================
import { Platform } from './platform.js';
import { CRIT, META_CORE, META_UP, DAILY, BOSS_RUSH } from './config.js';

export const META_KEY = 'neon_mow_meta_v1';
export const UP_KEYS = ['hp', 'dmg', 'speed', 'crit', 'magnet', 'xp'];
const CRIT_BASE = CRIT.chance; // 基础暴击率（meta 改 CRIT.chance 时以此为基准）

export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 日期种子：FNV-1a 哈希 + mulberry32，同一天结果一致
function seedOf(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickDailyTasks(date) {
  const rnd = mulberry32(seedOf('neon-mow-daily|' + date));
  const pool = DAILY.pool.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out = [];
  const used = new Set();
  for (const d of pool) {
    const key = d.stat + '|' + d.mode;
    if (used.has(key)) continue;
    used.add(key);
    out.push({ id: d.id, goal: d.goal, prog: 0, done: false, claimed: false });
    if (out.length >= DAILY.pick) break;
  }
  return { date, tasks: out };
}

export function taskDef(id) {
  return DAILY.pool.find((d) => d.id === id) || null;
}

function freshState() {
  const up = {};
  for (const k of UP_KEYS) up[k] = 0;
  return { cores: 0, up, daily: { date: '', tasks: [] }, totalRuns: 0 };
}

function normalize(raw) {
  const s = freshState();
  if (!raw || typeof raw !== 'object') return s;
  s.cores = Math.max(0, Math.floor(+raw.cores || 0));
  for (const k of UP_KEYS) {
    s.up[k] = clampLv(raw.up && raw.up[k]);
  }
  if (raw.daily && typeof raw.daily.date === 'string' && Array.isArray(raw.daily.tasks)) {
    s.daily = {
      date: raw.daily.date,
      tasks: raw.daily.tasks.filter((x) => x && taskDef(x.id)).map((x) => ({
        id: x.id, goal: +x.goal || taskDef(x.id).goal, prog: +x.prog || 0,
        done: !!x.done, claimed: !!x.claimed,
      })),
    };
  }
  s.totalRuns = Math.max(0, Math.floor(+raw.totalRuns || 0));
  return s;
}

function clampLv(v) {
  return Math.max(0, Math.min(META_UP.costs.length, Math.floor(+v || 0)));
}

export class Meta {
  constructor() {
    this.s = normalize(Platform.loadSave(META_KEY));
    this.ensureDaily();
  }

  save() { Platform.save(META_KEY, this.s); }

  get cores() { return this.s.cores; }
  get totalRuns() { return this.s.totalRuns; }
  lv(key) { return this.s.up[key] || 0; }
  maxLv() { return META_UP.costs.length; }
  // 下一级价格；满级返回 null
  cost(key) {
    const l = this.lv(key);
    return l >= this.maxLv() ? null : META_UP.costs[l];
  }
  // 当前总加成描述值（数值形式，供 HUD 展示）
  bonus(key) {
    const l = this.lv(key);
    return l * META_UP[key].perLevel;
  }

  addCores(n) {
    this.s.cores += Math.max(0, Math.floor(n));
    this.save();
  }

  /** 购买一级强化。返回 'ok' | 'max' | 'poor' */
  buy(key) {
    const c = this.cost(key);
    if (c === null) return 'max';
    if (this.s.cores < c) return 'poor';
    this.s.cores -= c;
    this.s.up[key]++;
    this.save();
    return 'ok';
  }

  /** 每个本地日期重新抽取 3 个任务；日期变化后旧进度作废 */
  ensureDaily(now = new Date()) {
    const today = localDate(now);
    if (this.s.daily.date !== today || this.s.daily.tasks.length === 0) {
      this.s.daily = pickDailyTasks(today);
      this.save();
    }
    return this.s.daily;
  }

  /** 可立即购买的永久强化数量（用于结算页高亮引导） */
  affordableCount() {
    let n = 0;
    for (const k of UP_KEYS) {
      const c = this.cost(k);
      if (c !== null && this.s.cores >= c) n++;
    }
    return n;
  }

  /** 当前可领取奖励的每日任务数量 */
  claimableDailyCount() {
    this.ensureDaily();
    let n = 0;
    for (const tk of this.s.daily.tasks) {
      if (tk.done && !tk.claimed) n++;
    }
    return n;
  }

  /** 合并云端存档（仅向高进度合并，避免覆盖本地已产生的进度） */
  mergeCloud(raw) {
    if (!raw || typeof raw !== 'object') return false;
    const c = normalize(raw);
    let changed = false;
    if (c.cores > this.s.cores) { this.s.cores = c.cores; changed = true; }
    if (c.totalRuns > this.s.totalRuns) { this.s.totalRuns = c.totalRuns; changed = true; }
    for (const k of UP_KEYS) {
      if ((c.up[k] || 0) > (this.s.up[k] || 0)) {
        this.s.up[k] = c.up[k];
        changed = true;
      }
    }
    const today = localDate();
    if (c.daily && c.daily.date === today && this.s.daily.date === today) {
      for (const tk of this.s.daily.tasks) {
        const ct = c.daily.tasks.find((x) => x.id === tk.id);
        if (!ct) continue;
        if (ct.prog > tk.prog) { tk.prog = ct.prog; changed = true; }
        if (ct.done && !tk.done) { tk.done = true; changed = true; }
        if (ct.claimed && !tk.claimed) { tk.claimed = true; changed = true; }
      }
    }
    if (changed) this.save();
    return changed;
  }

  /** 领取已完成的每日任务奖励。返回获得的晶核（0 表示不可领） */
  claimDaily(i) {
    const tk = this.s.daily.tasks[i];
    if (!tk || !tk.done || tk.claimed) return 0;
    tk.claimed = true;
    this.s.cores += DAILY.reward;
    this.save();
    return DAILY.reward;
  }

  /** 计算一局的晶核奖励（纯函数，不落盘） */
  static rewardOf(run) {
    const kills = Math.floor(run.kills / META_CORE.perKills);
    const secs = Math.floor(run.time / META_CORE.perSec);
    const boss = META_CORE.perBoss * (run.bosses || 0);
    const win = run.win ? (run.bossRush ? BOSS_RUSH.clearBonusCores : META_CORE.win) : 0;
    const mul = run.coreMul || 1;
    const total = Math.round((kills + secs + boss + win) * mul);
    return { total, kills, secs, boss, win, mul };
  }

  /**
   * 一局结束（死亡或通关）时调用，只应调用一次。
   * 发放晶核、推进每日任务、累计局数并落盘。
   * 返回 { total, parts, doneNow: [labelId...] }
   */
  settle(run, prev = null) {
    // prev：同一局上一次结算时的快照（复活后再次结束时传入），只补发差额，不重复计数
    const reward = Meta.rewardOf(run);
    const paidBefore = prev ? Meta.rewardOf(prev).total : 0;
    const pay = Math.max(0, reward.total - paidBefore);
    this.ensureDaily();
    const doneNow = [];
    const valOf = (r) => ({
      kills: r.kills, time: Math.floor(r.time), boss: r.bosses || 0,
      level: r.level, maxCombo: r.maxCombo,
    });
    const values = valOf(run);
    const before = prev ? valOf(prev) : null;
    for (const tk of this.s.daily.tasks) {
      const def = taskDef(tk.id);
      if (!def || tk.done) continue;
      const v = values[def.stat] || 0;
      if (def.mode === 'sum') tk.prog += Math.max(0, v - (before ? before[def.stat] || 0 : 0));
      else tk.prog = Math.max(tk.prog, v);
      if (tk.prog >= tk.goal) { tk.done = true; doneNow.push(tk.id); }
    }
    this.s.cores += pay;
    if (!prev) this.s.totalRuns++;
    this.save();
    // total：本局累计应得（结算页展示）；pay：本次实际入账
    return { total: reward.total, pay, parts: reward, doneNow };
  }

  /** 把强化应用到刚 reset 的 player 上；返回经验倍率 */
  applyToPlayer(player) {
    const L = (k) => this.lv(k);
    if (L('hp')) {
      player.maxHp += META_UP.hp.perLevel * L('hp');
      player.hp = player.maxHp;
    }
    if (L('dmg')) player.st.dmgMul *= 1 + this.bonus('dmg');
    if (L('speed')) {
      player.st.speedMul *= 1 + this.bonus('speed');
      if (L('speed') >= this.maxLv()) player.addMaxDashCharge();
    }
    if (L('magnet')) player.st.magnet *= 1 + this.bonus('magnet');
    CRIT.chance = CRIT_BASE + this.bonus('crit');
    return 1 + this.bonus('xp');
  }
}

