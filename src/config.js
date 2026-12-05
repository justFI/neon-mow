// ============================================================
// 《霓虹割草 / NEON MOW》全局平衡配置
// 所有数值集中在此文件，调手感只需要改这里，不改逻辑代码。
// ============================================================

export const META = {
  title: '霓虹割草',
  en: 'NEON SWARM',
  tagline: '一个法师，一片怪海，一条命。',
};

// 抖音流量主激励视频广告位 ID。留空时线上不会伪造奖励，只会提示未配置。
export const CRIT = {
  chance: 0.16,
  evolvedBonus: 0.08,
  mul: 2.2,
};

export const ADS = {
  rewardedUnitId: '',
};

export const SHARE = {
  title: '我在《霓虹割草》里割了 __KILLS__ 只怪，你行你上？',
  desc: '3D 俯视割草，越割越强，5 分钟一局。',
};

// 单局时长（秒）。到点即视为通关。
export const RUN = { duration: 300 };

export const PLAYER = {
  speed: 5.2,
  radius: 0.5,
  maxHp: 100,
  invuln: 0.70,
  magnet: 4.4,
};

export const DASH = {
  cd: 2.8,
  charges: 2,
  maxChargesCap: 3,
  duration: 0.22,
  speedMul: 3.1,
  invuln: 0.34,
  perfectRefund: 0.5,
};

export const CAMERA = {
  height: 22,
  back: 12.5,
  fov: 60,
};

// ---------------- 敌人 ----------------
// speedRatio = 相对"主角当前实际速度"的倍率（含疾行靴加成）。
// 手感原则：所有小怪都慢于主角（0.5~0.9），玩家永远能靠走位脱身，
// "压迫感"由同屏数量提供，而不是靠跑得比你快——这样才割得爽。
// 蝙蝠略慢于主角但明显快于其他小怪，负责从侧面猬上来制造紧张感。
// 重装/召唤/BOSS 更慢，靠体积、召唤和技能制造威胁。
// hp 为 t=0 时的基础血量，实际血量随波次缩放
// 2026-11-26：怪物对主角的伤害整体 ×2（含 BOSS 接触 22→44、弹幕 6→12）
export const ENEMY_TYPES = {
  chaser: {
    key: 'chaser', name: '小恶魔', hp: 12, speedRatio: 0.74, speed: 3.7,
    size: 0.55, radius: 0.5, dmg: 6, xp: 1,
    color: 0xff2d6f, emissive: 0xff0a53,
    cap: 900, unlockAt: 0, weight: 1.0, spin: 2.4,
  },
  runner: {
    key: 'runner', name: '蝙蝠', hp: 8, speedRatio: 0.90, speed: 4.5,
    size: 0.4, radius: 0.36, dmg: 6, xp: 1,
    color: 0xffb03a, emissive: 0xff7a00,
    cap: 420, unlockAt: 30, weight: 0.6, spin: 5.0,
  },
  tank: {
    key: 'tank', name: '石头人', hp: 58, speedRatio: 0.52, speed: 2.6,
    size: 1.05, radius: 0.95, dmg: 18, xp: 4,
    color: 0x9a5cff, emissive: 0x5a12ff,
    cap: 220, unlockAt: 60, weight: 0.34, spin: 1.2,
  },
  // 进阶：狂战恶魔（血厚、撞进来很疼，但跑不过主角）
  brute: {
    key: 'brute', name: '狂战恶魔', hp: 130, speedRatio: 0.70, speed: 3.6,
    size: 0.95, radius: 0.8, dmg: 24, xp: 7,
    color: 0xc4324a, emissive: 0x8e2036,
    cap: 170, unlockAt: 85, weight: 0.42, spin: 1.6,
  },
  // 进阶：骷髅萨满（会召唤小怪，优先清掉）
  shaman: {
    key: 'shaman', name: '骷髅萨满', hp: 100, speedRatio: 0.58, speed: 2.9,
    size: 0.85, radius: 0.7, dmg: 16, xp: 9,
    color: 0x7cff6a, emissive: 0x2f8f2a,
    cap: 80, unlockAt: 130, weight: 0.26, spin: 1.0,
    summon: true,
  },
  elite: {
    key: 'elite', name: '精英石头人', hp: 170, speedRatio: 0.50, speed: 2.5,
    size: 1.4, radius: 1.15, dmg: 26, xp: 14,
    color: 0xffe14d, emissive: 0xffb300,
    cap: 24, unlockAt: 9999, weight: 0, spin: 0.8,
    isElite: true,
  },
  // BOSS：恶魔领主，按时间轴登场，分三阶段
  boss: {
    key: 'boss', name: '恶魔领主', hp: 5200, speedRatio: 0.62, speed: 2.4,
    size: 1.0, radius: 0.8, dmg: 44, xp: 200,
    color: 0xff5a3c, emissive: 0xff2d55,
    cap: 3, unlockAt: 9999, weight: 0, spin: 0.5,
    isElite: true, isBoss: true,
  },
};

// ---------------- 武器 ----------------
// 每个武器 8 级，满级后可进化一次（属性大幅提升 + 换色）
// 割草爽感的核心：一发子弹/一次冲击波要能"扫掉一片"，所以低等级就带穿透，
// 高等级靠 弹数 × 穿透 × 攻速 三重叠加，同屏 300+ 也能越打越薄。
export const WEAPON_PULSE = [
  { dmg: 16, cd: 0.22, n: 1, pierce: 1 },
  { dmg: 19, cd: 0.22, n: 2, pierce: 1 },
  { dmg: 23, cd: 0.21, n: 2, pierce: 2 },
  { dmg: 28, cd: 0.20, n: 3, pierce: 2 },
  { dmg: 35, cd: 0.18, n: 3, pierce: 3 },
  { dmg: 43, cd: 0.17, n: 4, pierce: 3 },
  { dmg: 53, cd: 0.15, n: 4, pierce: 4 },
  { dmg: 66, cd: 0.13, n: 5, pierce: 5 },
];

export const WEAPON_ORBIT = [
  { n: 1, dmg: 14, r: 2.25, cd: 0.42 },
  { n: 2, dmg: 18, r: 2.35, cd: 0.40 },
  { n: 2, dmg: 24, r: 2.45, cd: 0.38 },
  { n: 3, dmg: 30, r: 2.55, cd: 0.36 },
  { n: 3, dmg: 38, r: 2.70, cd: 0.34 },
  { n: 4, dmg: 48, r: 2.85, cd: 0.32 },
  { n: 5, dmg: 60, r: 3.00, cd: 0.30 },
  { n: 6, dmg: 74, r: 3.20, cd: 0.28 },
];

export const WEAPON_NOVA = [
  { dmg: 26, r: 3.7, cd: 1.9, knock: 2.0 },
  { dmg: 34, r: 3.9, cd: 1.8, knock: 2.3 },
  { dmg: 44, r: 4.1, cd: 1.7, knock: 2.6 },
  { dmg: 56, r: 4.4, cd: 1.6, knock: 2.9 },
  { dmg: 70, r: 4.7, cd: 1.5, knock: 3.2 },
  { dmg: 88, r: 5.0, cd: 1.35, knock: 3.5 },
  { dmg: 108, r: 5.3, cd: 1.2, knock: 3.8 },
  { dmg: 134, r: 5.7, cd: 1.05, knock: 4.2 },
];

export const WEAPON_BOLT = [
  { dmg: 22, chains: 2, cd: 1.5, range: 5.4 },
  { dmg: 28, chains: 2, cd: 1.4, range: 5.6 },
  { dmg: 36, chains: 3, cd: 1.3, range: 5.9 },
  { dmg: 46, chains: 3, cd: 1.2, range: 6.2 },
  { dmg: 58, chains: 4, cd: 1.1, range: 6.4 },
  { dmg: 73, chains: 4, cd: 1.0, range: 6.7 },
  { dmg: 90, chains: 5, cd: 0.9, range: 7.0 },
  { dmg: 112, chains: 6, cd: 0.8, range: 7.4 },
];

export const WEAPON_METEOR = [
  { dmg: 44,  n: 1, r: 2.20, cd: 3.40, burnDmg: 10, burnDur: 2.8 },
  { dmg: 56,  n: 1, r: 2.35, cd: 3.15, burnDmg: 13, burnDur: 2.9 },
  { dmg: 70,  n: 2, r: 2.45, cd: 2.95, burnDmg: 16, burnDur: 3.0 },
  { dmg: 88,  n: 2, r: 2.60, cd: 2.75, burnDmg: 20, burnDur: 3.1 },
  { dmg: 108, n: 3, r: 2.75, cd: 2.55, burnDmg: 25, burnDur: 3.2 },
  { dmg: 132, n: 3, r: 2.90, cd: 2.35, burnDmg: 31, burnDur: 3.3 },
  { dmg: 160, n: 4, r: 3.05, cd: 2.10, burnDmg: 38, burnDur: 3.4 },
  { dmg: 195, n: 4, r: 3.25, cd: 1.85, burnDmg: 46, burnDur: 3.6 },
];

export const WEAPON_GAZE = [
  { dmg: 18,  r: 2.50, cd: 3.20, beats: 3, slow: 1.6 },
  { dmg: 24,  r: 2.70, cd: 3.05, beats: 3, slow: 1.7 },
  { dmg: 31,  r: 2.90, cd: 2.90, beats: 3, slow: 1.8 },
  { dmg: 40,  r: 3.10, cd: 2.75, beats: 3, slow: 1.9 },
  { dmg: 51,  r: 3.30, cd: 2.60, beats: 3, slow: 2.0 },
  { dmg: 64,  r: 3.55, cd: 2.45, beats: 3, slow: 2.15 },
  { dmg: 80,  r: 3.75, cd: 2.30, beats: 3, slow: 2.25 },
  { dmg: 100, r: 4.00, cd: 2.15, beats: 3, slow: 2.4 },
];

export const WEAPON_INFO = {
  pulse: {
    name: '脉冲枪', max: 8, color: 0x4de2ff,
    desc: '自动锁定最近的敌人，射出能量弹。',
    evo: '等离子炮', evoDesc: '弹数翻倍、穿甲翻倍，弹体染成炽橙。',
  },
  orbit: {
    name: '环绕刃', max: 8, color: 0x9dff5c,
    desc: '光刃绕身旋转，贴身即斩。',
    evo: '星环锯', evoDesc: '刃数翻倍，刃距扩大，形成收割环。',
  },
  nova: {
    name: '新星', max: 8, color: 0xff7ae0,
    desc: '周期性释放冲击波，击退并撕裂周围一切。',
    evo: '超新星', evoDesc: '冲击波范围与伤害大幅提升，附带眩晕。',
  },
  bolt: {
    name: '链电', max: 8, color: 0x8fb3ff,
    desc: '电弧在敌人之间跳跃。',
    evo: '雷暴', evoDesc: '跳跃目标翻倍，落点附带溅射。',
  },
  meteor: {
    name: '秘法陨石', max: 8, color: 0xff6e3a,
    desc: '召唤陨石砸击怪群，留下持续灼烧火海。',
    evo: '末日流星', evoDesc: '陨石数量增加、范围扩大，熔岩火海附带减速。',
  },
  gaze: {
    name: '虚空凝视', max: 8, color: 0xc46bff,
    desc: '在怪群投下符文巨眼，按三拍节奏压制并减速敌人。',
    evo: '深渊全视', evoDesc: '范围扩大、附加易伤 +30%，第三拍引力聚怪爆破。',
  },
};

export const POWERUPS = {
  magnetEvery: 75,
  bombEvery: 95,
  eliteMagnetChance: 0.24,
  eliteBombChance: 0.16,
  bombBossPct: 0.12,
};

// ---------------- 被动 --------------
export const PASSIVES = {
  dmg:    { name: '火力核心', desc: '所有伤害 +18%', max: 5, kind: 'dmg' },
  rate:   { name: '过载弹匣', desc: '攻击频率 +12%', max: 5, kind: 'rate' },
  speed:  { name: '疾行靴',   desc: '移动速度 +9%',  max: 5, kind: 'speed' },
  hp:     { name: '装甲片',   desc: '生命上限 +25 并回复 25', max: 5, kind: 'hp' },
  magnet: { name: '磁力线圈', desc: '拾取范围 +1.2', max: 4, kind: 'magnet' },
};

// ---------------- 成长 --------------
export const LEVEL = {
  // 升到下一级所需经验
  // 2026-11-26 调曲线：旧版 7 + 4.2L + 0.72L² 前期太松，
  // 实测固定输入下 5 秒 Lv3、30 秒 Lv11、60 秒 Lv20，升级弹窗 2~3 秒一次。
  // 新版抬高基础值与二次项，让升级间隔回到 6~10 秒；20 级后的线性项不变，终局仍然能持续成长。
  xpNeed(level) {
    return Math.floor(34 + level * 18 + level * level * 2.35 + Math.max(0, level - 20) * 180);
  },
};

// ---------------- 节奏导演 --------------
export const DIRECTOR = {
  baseRate: 1.0,       // 每秒保底出怪
  rateGain: 0.075,     // 每秒增长率
  rateMax: 420,
  concurrentCap: 760,
  // ---- 自适应密度：核心手感旋钮 ----
  // 目标同屏数量随时间爬升，出怪速率由"缺口"驱动，
  // 这样玩家越强、杀得越快，屏幕反而越满（而不是越打越空）
  targetStart: 24,     // 开局同屏目标（保证 30 秒内不空也不碾压）
  targetEnd: 400,      // 终局同屏目标：一整屏幕的怪海
  targetPow: 0.7,      // 爬升曲线指数，越小前期涨得越快
  refillK: 0.9,        // 缺口换算成补怪速率：每秒补 0.9×缺口
                       // （怪要从画面外走进来，补太快会在开局瞬间堆出几百只"边上的怪"）
  headroom: 130,       // 上限 = 目标 + 缓冲
  eliteWaveEvery: 45,  // 每 45 秒一波精英
  eliteWaveCount: 4,
  chestEvery: 55,
  frenzyAt: [100, 220],
  frenzyDuration: 12,
  frenzyMul: 1.8,
  // ---- 出怪位置：必须从屏幕外走进来 ----
  spawnMargin: 2.2,    // 出怪点比画面边缘再往外推多少（世界单位）
  leash: 66,           // 离玩家超过这个距离的小怪回收（须大于出怪圈半径）
};

// ---------------- BOSS 关卡 ----------------
// 到点登场，血量随时间与阶段倍数放大；三阶段会召唤、放弹幕、冲撞
export const BOSS = {
  waves: [
    { at: 70,  name: '恶魔领主 · 先锋', hpMul: 1.0, size: 2.1, speedRatio: 0.55, archetype: 'vanguard', auraColor: 0xff6a3d },
    { at: 140, name: '恶魔领主 · 狂怒', hpMul: 1.8, size: 2.4, speedRatio: 0.58, archetype: 'fury',     auraColor: 0xffb830 },
    { at: 210, name: '恶魔领主 · 深渊', hpMul: 3.0, size: 2.7, speedRatio: 0.60, archetype: 'abyss',    auraColor: 0xc860ff },
    { at: 272, name: '恶魔领主 · 终焉', hpMul: 4.6, size: 3.0, speedRatio: 0.62, archetype: 'finale',   auraColor: 0xff2d7a },
  ],
  summonEvery: 5.5,   // 召唤小怪间隔
  summonCount: 10,
  volleyEvery: 3.6,   // 环形弹幕间隔（二阶段起）
  volleyCount: 14,
  bulletSpeed: 6.4,
  bulletDmg: 12,
  bulletLife: 4.5,
  phase2: 0.62,       // 血量低于 62% 进入二阶段：加速 + 弹幕
  phase3: 0.30,       // 低于 30% 进入三阶段：狂暴 + 冲撞
  chargeEvery: 6.5,
  chargeSpeedMul: 2.6,
  chargeTime: 1.1,
  rewardXp: 200,
  // 特色招式参数
  shockEvery: 5.4,
  shockMaxR: 13.5,
  shockSpeed: 7.8,
  shockDmg: 22,
  fissureEvery: 5.2,
  fissureCount: 5,
  fissureStep: 2.5,
  fissureR: 1.55,
  fissureDmg: 22,
  coreEvery: 8.5,
  coreHpPct: 0.085,
  coreSpeed: 3.4,
  coreR: 0.95,
  coreBlastR: 4.2,
  coreDmg: 26,
  coreCounterPct: 0.14,
  coreStun: 3.0,
  coreVulnDur: 4.5,
  coreVulnMul: 1.5,
  blackHoleAt: 0.25,
  blackHolePullR: 13.5,
  blackHolePull: 3.6,
  blackHoleDur: 3.0,
  blackHoleBlastR: 5.4,
  blackHoleDmg: 32,
};

// ---------------- 场景主题：随 BOSS 波次推进 ----------------
// at：该主题生效的游戏时间（与 BOSS.waves 登场时刻对齐，换图=进入新章节）
// tile：地面平铺贴图；tint：贴图相乘色；fog：雾/背景色；dust：萤火虫颜色
// pool：玩家脚下光域颜色；bush / rock：灌木、石头显示比例（0=全隐藏）
// propTint：灌木/石头整体染色；bloom：泛光强度基准
// 全部用已有贴图 + 相乘色，不新增美术资源；第一章取值与改动前一致。
export const THEMES = [
  {
    key: 'meadow', at: 0, label: '第一章 · 翠原',
    tile: 'tile-grass', tint: 0xd8f0e4, fog: 0x0d1c1b, dust: 0x7ef7d4, pool: 0x1c665a,
    bush: 1.0, rock: 0.65, crystal: 0, propTint: 0xdff6ef, bloom: 0.85,
  },
  {
    key: 'slate', at: 70, label: '第二章 · 石廊',
    tile: 'tile-stone', tint: 0xc2d6ea, fog: 0x121a26, dust: 0xbfe4ff, pool: 0x2b5a72,
    bush: 0.12, rock: 1.0, crystal: 0.15, propTint: 0xd2e8ff, bloom: 0.95,
  },
  {
    key: 'void', at: 140, label: '第三章 · 深渊',
    tile: 'tile-void', tint: 0xffffff, fog: 0x160a20, dust: 0xff9ad8, pool: 0x5a1a7a,
    bush: 0.0, rock: 0.45, crystal: 1.0, propTint: 0xdcb0ff, bloom: 1.05,
  },
  {
    key: 'core', at: 210, label: '终章 · 深渊核心',
    tile: 'tile-void', tint: 0xb891d8, fog: 0x12041a, dust: 0xffc0e8, pool: 0x7a1a8a,
    bush: 0.0, rock: 0.35, crystal: 1.0, propTint: 0xffb6f0, bloom: 1.25,
  },
];

// ---------------- 局外成长：晶核 / 永久强化 / 每日任务 ----------------
// 晶核结算：floor(击杀/perKills) + floor(存活秒/perSec) + perBoss×击杀Boss数 + (通关 ? win : 0)
export const META_CORE = {
  perKills: 40,
  perSec: 10,
  perBoss: 25,
  win: 60,
};

// 永久强化：每项 perLevel 为每级加成，costs[i] 为 Lv i→i+1 的价格，满级 = costs.length
// 2026-12-03：首级门槛 40→15，保证新人打完第一局即可买一次强化，拉动二局复玩
export const META_UP = {
  costs: [15, 45, 95, 175, 290],
  hp:    { perLevel: 10 },     // 生命上限 +10/级
  dmg:   { perLevel: 0.05 },   // 伤害 +5%/级
  speed: { perLevel: 0.025 },  // 移速 +2.5%/级
  crit:  { perLevel: 0.02 },   // 暴击率 +2%/级
  magnet:{ perLevel: 0.08 },   // 拾取范围 +8%/级
  xp:    { perLevel: 0.06 },   // 经验获取 +6%/级
};

// 每日任务：每个本地日期从 pool 中按日期种子抽 pick 个（同一 stat+mode 不重复）
// mode: 'max' 取单局最大值；'sum' 跨局累计
export const DAILY = {
  pick: 3,
  reward: 30,
  pool: [
    { id: 'run_kills',   label: '单局击杀', goal: 450,  mode: 'max', stat: 'kills' },
    { id: 'total_kills', label: '累计击杀', goal: 1800, mode: 'sum', stat: 'kills' },
    { id: 'survive',     label: '存活', unit: '秒', goal: 90,  mode: 'max', stat: 'time' },
    { id: 'survive_long', label: '存活', unit: '秒', goal: 210, mode: 'max', stat: 'time' },
    { id: 'boss',        label: '击败 BOSS', goal: 1,   mode: 'max', stat: 'boss' },
    { id: 'level',       label: '达到等级', goal: 15,  mode: 'max', stat: 'level' },
    { id: 'combo',       label: '最高连击', goal: 100, mode: 'max', stat: 'maxCombo' },
  ],
};

// ---------------- 难度分级 & BOSS 挑战模式 ----------------
export const DIFFICULTIES = {
  normal:    { key: 'normal',    label: '普通', hpMul: 1.0,  dmgMul: 1.0,  coreMul: 1.0, color: '#4DE2FF' },
  hard:      { key: 'hard',      label: '困难', hpMul: 1.45, dmgMul: 1.35, coreMul: 1.4, color: '#FFB03A' },
  nightmare: { key: 'nightmare', label: '噩梦', hpMul: 2.0,  dmgMul: 1.75, coreMul: 1.8, color: '#FF4FB0' },
};
export const DIFF_ORDER = ['normal', 'hard', 'nightmare'];

export const BOSS_RUSH = {
  startLevel: 16,
  startCards: 2,
  betweenSec: 2.5,
  clearBonusCores: 50,
  hpScaleBase: 1.9,
  waves: [
    { name: '恶魔领主 · 先锋', hpMul: 1.1,  size: 2.15, speedRatio: 0.56, archetype: 'vanguard', auraColor: 0xff6a3d, theme: 0 },
    { name: '恶魔领主 · 狂怒', hpMul: 1.55, size: 2.4,  speedRatio: 0.58, archetype: 'fury',     auraColor: 0xffb830, theme: 1 },
    { name: '恶魔领主 · 深渊', hpMul: 2.15, size: 2.7,  speedRatio: 0.60, archetype: 'abyss',    auraColor: 0xc860ff, theme: 2 },
    { name: '恶魔领主 · 终焉', hpMul: 2.95, size: 3.0,  speedRatio: 0.62, archetype: 'finale',   auraColor: 0xff2d7a, theme: 3 },
  ],
};

