import * as THREE from '../vendor/three.min.js';
import { Platform } from './platform.js';
import { fmtTime, fmtNum, clamp } from './util.js';
import { META, PASSIVES, WEAPON_INFO, DAILY, META_UP, DASH, DIFFICULTIES, DIFF_ORDER, BOSS_RUSH } from './config.js';
import { taskDef } from './meta.js';
import { t, I18N } from './i18n.js';
import { COVER_DATAURL } from './cover-data.js';

const C = {
  cyan: '#4DE2FF',
  cyanDim: 'rgba(77,226,255,0.55)',
  magenta: '#FF4FB0',
  gold: '#FFD24A',
  green: '#9DFF5C',
  violet: '#B98CFF',
  text: '#EAF6FF',
  dim: '#7E93B5',
  panel: 'rgba(9,14,28,0.82)',
  line: 'rgba(77,226,255,0.30)',
};

const PASSIVE_COLOR = {
  dmg: '#FF7A7A',
  rate: '#FFD24A',
  speed: '#7CFFB2',
  hp: '#7CC8FF',
  magnet: '#B98CFF',
};

const TRACK_COLOR = {
  boss: '#ff4d6a',
  core: '#ffaa22',
  chest: '#ffd24a',
  magnet: '#4de2ff',
  bomb: '#ff66dd',
};

const LW = 600;
const DAILY_REWARD = DAILY.reward;
// 强化卡定义（顺序与 game.js 的 UP_ORDER 一致）
const UP_DEFS = [
  { key: 'hp', name: '生命强化', color: '#7CFFB2', desc: '生命上限 +10/级',
    nowText: (m) => String(m.lv('hp') * META_UP.hp.perLevel) },
  { key: 'dmg', name: '伤害强化', color: '#FF7AE0', desc: '全部伤害 +5%/级',
    nowText: (m) => pct(m.bonus('dmg')) },
  { key: 'speed', name: '移速强化', color: '#4DE2FF', desc: '移动速度 +2.5%/级',
    nowText: (m) => pct(m.bonus('speed')) },
  { key: 'crit', name: '暴击强化', color: '#FFD24A', desc: '暴击率 +2%/级',
    nowText: (m) => pct(m.bonus('crit')) },
  { key: 'magnet', name: '磁力强化', color: '#B98CFF', desc: '拾取范围 +8%/级',
    nowText: (m) => pct(m.bonus('magnet')) },
  { key: 'xp', name: '经验强化', color: '#9DFF5C', desc: '经验获取 +6%/级',
    nowText: (m) => pct(m.bonus('xp')) },
];
function pct(v) { return +(v * 100).toFixed(1) + '%'; }
const FONT = '"PingFang SC", sans-serif';

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function glowText(ctx, text, x, y, font, color, align = 'center', blur = 0) {
  text = t(text);
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (blur > 0) {
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
}

// 自动换行绘制，返回行数（横屏窄卡片防溢出）
function wrapText(ctx, text, x, y, maxW, lineH, font, color, align = 'left') {
  text = t(text);
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  if (!lines.length) lines.push('');
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lineH));
  return lines.length;
}

// 字距可控的单行文字（中文标题/英文小标用）
function spaced(ctx, text, x, y, font, color, tracking = 0, align = 'center', blur = 0) {
  text = t(text);
  ctx.save();
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (blur > 0) { ctx.shadowColor = color; ctx.shadowBlur = blur; }
  ctx.fillStyle = color;
  const chars = [...String(text)];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  chars.forEach((c, i) => {
    ctx.fillText(c, cx, y);
    cx += widths[i] + tracking;
  });
  ctx.restore();
}

// 带暗描边的说明文字（压在封面插画上也能读清）
function captionText(ctx, text, x, y, font, color, align = 'center') {
  text = t(text);
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawStar(ctx, cx, cy, outerR, innerR, points = 5, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outerR : innerR;
    const a = rot + (i * Math.PI) / points;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** 内置霓虹矢量图标库（武器 / 被动 / 补给 / 商店强化 / 闪现） */
export function drawIcon(ctx, id, cx, cy, r, color = C.cyan) {
  const lw = Math.max(1.3, r * 0.16);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = Math.max(4, r * 0.45);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  if (id === 'pulse') {
    // 斜向等离子弹 + 尾迹
    ctx.rotate(-Math.PI / 4);
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    for (const [oy, x0, x1] of [[-0.32, -0.82, -0.22], [0, -0.96, -0.14], [0.32, -0.76, -0.26]]) {
      ctx.globalAlpha = oy === 0 ? 0.9 : 0.6;
      ctx.beginPath();
      ctx.moveTo(r * x0, r * oy);
      ctx.lineTo(r * x1, r * oy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(r * 0.92, 0);
    ctx.quadraticCurveTo(r * 0.35, -r * 0.32, -r * 0.15, -r * 0.20);
    ctx.lineTo(-r * 0.05, 0);
    ctx.lineTo(-r * 0.15, r * 0.20);
    ctx.quadraticCurveTo(r * 0.35, r * 0.32, r * 0.92, 0);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(r * 0.34, 0, r * 0.30, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'orbit') {
    // 双月牙环绕旋刃
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let k = 0; k < 2; k++) {
      ctx.save();
      ctx.rotate(k * Math.PI - Math.PI * 0.22);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, -0.9, 0.9);
      ctx.quadraticCurveTo(r * 0.52, r * 0.18, r * 0.52, 0);
      ctx.quadraticCurveTo(r * 0.52, -r * 0.18, Math.cos(-0.9) * r * 0.88, Math.sin(-0.9) * r * 0.88);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = Math.max(0.9, r * 0.07);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, -0.65, 0.65);
      ctx.stroke();
      ctx.restore();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'nova') {
    // 同心冲击波 + 放射星刺
    ctx.lineWidth = Math.max(1.1, r * 0.12);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    drawStar(ctx, 0, 0, r * 0.94, r * 0.24, 8, -Math.PI / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'bolt') {
    // 折线闪电
    ctx.beginPath();
    ctx.moveTo(r * 0.22, -r * 0.94);
    ctx.lineTo(-r * 0.44, r * 0.02);
    ctx.lineTo(r * 0.02, r * 0.02);
    ctx.lineTo(-r * 0.24, r * 0.94);
    ctx.lineTo(r * 0.46, -r * 0.10);
    ctx.lineTo(r * 0.02, -r * 0.10);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = Math.max(1, r * 0.10);
    ctx.beginPath();
    ctx.moveTo(r * 0.12, -r * 0.65);
    ctx.lineTo(-r * 0.20, -r * 0.04);
    ctx.lineTo(r * 0.16, -r * 0.04);
    ctx.lineTo(-r * 0.10, r * 0.60);
    ctx.stroke();
  } else if (id === 'meteor') {
    // 火焰陨石 + 冲击尾焰
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, r * 0.12);
    ctx.lineTo(r * 0.62, -r * 0.88);
    ctx.lineTo(r * 0.24, -r * 0.18);
    ctx.lineTo(r * 0.88, -r * 0.56);
    ctx.lineTo(r * 0.02, r * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(-r * 0.28, r * 0.28, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFF5D6';
    ctx.beginPath();
    ctx.arc(-r * 0.34, r * 0.32, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(-r * 0.05, r * 0.05);
    ctx.lineTo(r * 0.45, -r * 0.45);
    ctx.stroke();
  } else if (id === 'dmg') {
    // 十字瞄准火焰核心
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
    ctx.stroke();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.beginPath();
      ctx.moveTo(dx * r * 0.44, dy * r * 0.44);
      ctx.lineTo(dx * r * 0.94, dy * r * 0.94);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.38);
    ctx.lineTo(r * 0.30, 0);
    ctx.lineTo(0, r * 0.38);
    ctx.lineTo(-r * 0.30, 0);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'rate') {
    // 双箭头闪电弹匣
    ctx.lineWidth = Math.max(1.5, r * 0.19);
    for (const ox of [-0.30, 0.22]) {
      ctx.beginPath();
      ctx.moveTo(r * (ox - 0.28), -r * 0.56);
      ctx.lineTo(r * (ox + 0.26), 0);
      ctx.lineTo(r * (ox - 0.28), r * 0.56);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(r * 0.10, -r * 0.38);
    ctx.lineTo(r * 0.48, 0);
    ctx.lineTo(r * 0.10, r * 0.38);
    ctx.stroke();
  } else if (id === 'speed') {
    // 羽翼疾行靴
    ctx.beginPath();
    ctx.moveTo(-r * 0.48, -r * 0.58);
    ctx.lineTo(-r * 0.04, -r * 0.58);
    ctx.lineTo(-r * 0.04, r * 0.08);
    ctx.quadraticCurveTo(r * 0.44, r * 0.10, r * 0.72, r * 0.38);
    ctx.lineTo(r * 0.72, r * 0.58);
    ctx.lineTo(-r * 0.48, r * 0.58);
    ctx.closePath();
    ctx.fill();
    // 侧翼羽翎
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.1, r * 0.13);
    for (const [y0, y1] of [[-0.36, -0.58], [-0.10, -0.26]]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, r * y0);
      ctx.quadraticCurveTo(-r * 0.74, r * y1, -r * 0.90, r * (y1 - 0.10));
      ctx.stroke();
    }
  } else if (id === 'hp') {
    // 六边形护盾 + 十字
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      const px = Math.cos(a) * r * 0.86;
      const py = Math.sin(a) * r * 0.86;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.globalAlpha = 0.22;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.6, r * 0.22);
    ctx.beginPath();
    ctx.moveTo(-r * 0.36, 0); ctx.lineTo(r * 0.36, 0);
    ctx.moveTo(0, -r * 0.36); ctx.lineTo(0, r * 0.36);
    ctx.stroke();
  } else if (id === 'magnet') {
    // U 形磁铁 + 磁感线
    ctx.lineWidth = Math.max(2, r * 0.26);
    ctx.beginPath();
    ctx.arc(0, r * 0.12, r * 0.52, 0, Math.PI, false);
    ctx.moveTo(-r * 0.52, r * 0.12); ctx.lineTo(-r * 0.52, -r * 0.42);
    ctx.moveTo(r * 0.52, r * 0.12); ctx.lineTo(r * 0.52, -r * 0.42);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(2, r * 0.26);
    ctx.beginPath();
    ctx.moveTo(-r * 0.52, -r * 0.32); ctx.lineTo(-r * 0.52, -r * 0.46);
    ctx.moveTo(r * 0.52, -r * 0.32); ctx.lineTo(r * 0.52, -r * 0.46);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(1, r * 0.10);
    ctx.beginPath();
    ctx.arc(0, -r * 0.56, r * 0.28, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -r * 0.62, r * 0.48, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
  } else if (id === 'heal') {
    // 发光急救心形 + 十字
    ctx.beginPath();
    ctx.moveTo(0, r * 0.74);
    ctx.bezierCurveTo(-r * 0.98, r * 0.16, -r * 0.92, -r * 0.68, -r * 0.38, -r * 0.68);
    ctx.bezierCurveTo(-r * 0.12, -r * 0.68, 0, -r * 0.44, 0, -r * 0.36);
    ctx.bezierCurveTo(0, -r * 0.44, r * 0.12, -r * 0.68, r * 0.38, -r * 0.68);
    ctx.bezierCurveTo(r * 0.92, -r * 0.68, r * 0.98, r * 0.16, 0, r * 0.74);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, r * 0.20);
    ctx.beginPath();
    ctx.moveTo(-r * 0.28, -r * 0.04); ctx.lineTo(r * 0.28, -r * 0.04);
    ctx.moveTo(0, -r * 0.32); ctx.lineTo(0, r * 0.24);
    ctx.stroke();
  } else if (id === 'crit') {
    // 锐利四角暴击星芒
    drawStar(ctx, 0, 0, r * 0.96, r * 0.22, 4, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-r * 0.56, -r * 0.56, r * 0.11, 0, Math.PI * 2);
    ctx.arc(r * 0.58, r * 0.54, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    drawStar(ctx, 0, 0, r * 0.48, r * 0.11, 4, 0);
    ctx.fill();
  } else if (id === 'xp') {
    // 菱形晶钻 + 上升箭头
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, -r * 0.68);
    ctx.lineTo(r * 0.28, -r * 0.02);
    ctx.lineTo(-r * 0.16, r * 0.74);
    ctx.lineTo(-r * 0.60, -r * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(0.9, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, -r * 0.68); ctx.lineTo(-r * 0.16, r * 0.74);
    ctx.moveTo(-r * 0.60, -r * 0.02); ctx.lineTo(r * 0.28, -r * 0.02);
    ctx.stroke();
    // 右上上升箭头
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.3, r * 0.16);
    ctx.beginPath();
    ctx.moveTo(r * 0.56, r * 0.22);
    ctx.lineTo(r * 0.56, -r * 0.66);
    ctx.moveTo(r * 0.30, -r * 0.40);
    ctx.lineTo(r * 0.56, -r * 0.68);
    ctx.lineTo(r * 0.82, -r * 0.40);
    ctx.stroke();
  } else if (id === 'dash') {
    // 魔力闪现：疾风羽翼 + 向前冲刺双矢
    ctx.lineWidth = Math.max(1.6, r * 0.17);
    ctx.beginPath();
    ctx.moveTo(-r * 0.78, -r * 0.26); ctx.lineTo(-r * 0.16, -r * 0.26);
    ctx.moveTo(-r * 0.88, r * 0.08); ctx.lineTo(-r * 0.24, r * 0.08);
    ctx.moveTo(-r * 0.66, r * 0.40); ctx.lineTo(-r * 0.18, r * 0.40);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -r * 0.68);
    ctx.lineTo(r * 0.76, -r * 0.04);
    ctx.lineTo(-r * 0.06, r * 0.66);
    ctx.lineTo(r * 0.18, -r * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(r * 0.08, -r * 0.38);
    ctx.lineTo(r * 0.54, -r * 0.04);
    ctx.lineTo(r * 0.12, r * 0.34);
    ctx.lineTo(r * 0.24, -r * 0.04);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'gaze') {
    // 虚空凝视：魔眼外轮廓 + 虹膜环 + 竖瞳高光
    ctx.lineWidth = Math.max(1.2, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(-r * 0.92, 0);
    ctx.quadraticCurveTo(0, -r * 0.68, r * 0.92, 0);
    ctx.quadraticCurveTo(0, r * 0.68, -r * 0.92, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#070a18';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.10, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-r * 0.10, -r * 0.12, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'pause') {
    // 暂停双竖杠
    const bw = Math.max(2, r * 0.28);
    const bh = r * 1.15;
    const gap = r * 0.22;
    ctx.beginPath();
    ctx.rect(-gap - bw, -bh * 0.5, bw, bh);
    ctx.rect(gap, -bh * 0.5, bw, bh);
    ctx.fill();
  } else {
    // 通用菱形兜底
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.8);
    ctx.lineTo(r * 0.8, 0);
    ctx.lineTo(0, r * 0.8);
    ctx.lineTo(-r * 0.8, 0);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export class HUD {
  constructor(game) {
    this.game = game;
    this.LW = LW;
    this.LH = Math.round(LW * (Platform.h / Platform.w));
    this.scale = this._calcScale();
    this.acc = 0;
    this.taps = [];
    this.toasts = [];
    this.lastState = '';
    this.dirty = true;
    this.comboAnim = 0;
    this.killPop = 0;

    this.canvas = Platform.createCanvas();
    this.canvas.width = Math.round(this.LW * this.scale);
    this.canvas.height = Math.round(this.LH * this.scale);
    this.ctx = this.canvas.getContext('2d');

    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;

    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.quad = quad;
    this._vg = null;
    this._proj = new THREE.Vector3();
    this._coverImg = null;
    this._coverLoading = false;
    this._coverKeys = {};
  }

  _calcScale() {
    const w = Platform.w || this.LW;
    const dpr = Platform.dpr || 1;
    const raw = (w * dpr) / this.LW;
    return Platform.isMini ? clamp(raw, 1, 1.5) : clamp(raw, 1, 2);
  }

  drawIcon(ctx, id, cx, cy, r, color) {
    drawIcon(ctx, id, cx, cy, r, color);
  }

  /** 开始页封面：浏览器走内联 dataURL，小游戏走包内 jpg（仅在进入封面时按需解码） */
  _loadCover() {
    if (this._coverLoading || this._coverImg) return;
    const coverSrc = Platform.isMini
      ? 'assets/cover/cover.jpg'
      : ((typeof __NO_COVER__ !== 'undefined' && __NO_COVER__) ? '' : COVER_DATAURL);
    if (!coverSrc) return;
    this._coverLoading = true;
    try {
      const img = Platform.isMini ? tt.createImage() : new Image();
      img.onload = () => { this._coverImg = img; this._coverKeys = {}; this.dirty = true; };
      img.onerror = () => { this._coverImg = null; this._coverKeys = {}; };
      img.src = coverSrc;
    } catch (e) {
      this._coverImg = null;
    }
  }

  /** 预缩放封面到指定尺寸（cover-fit，焦点略偏下），按尺寸缓存 */
  _coverCanvasFor(w, h, id) {
    if (!this._coverImg && !this._coverLoading) this._loadCover();
    const img = this._coverImg;
    if (!img) return null;
    const sc = this.scale || 1;
    const pw = Math.max(1, Math.round(w * sc));
    const ph = Math.max(1, Math.round(h * sc));
    const key = id + ':' + pw + 'x' + ph;
    if (this._coverKeys[key]) return this._coverKeys[key];
    const iw = img.width || img.naturalWidth || 0;
    const ih = img.height || img.naturalHeight || 0;
    if (!iw || !ih) return null;
    const c = Platform.createCanvas();
    c.width = pw;
    c.height = ph;
    const g = c.getContext('2d');
    const s = Math.max(pw / iw, ph / ih);
    const dw = iw * s, dh = ih * s;
    g.drawImage(img, (pw - dw) * 0.5, (ph - dh) * 0.56, dw, dh);
    this._coverKeys[key] = c;
    return c;
  }

  resize() {
    this.LH = Math.round(LW * (Platform.h / Platform.w));
    this.scale = this._calcScale();
    this.canvas.width = Math.round(this.LW * this.scale);
    this.canvas.height = Math.round(this.LH * this.scale);
    const old = this.tex;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.quad.material.map = this.tex;
    this.quad.material.needsUpdate = true;
    if (old) old.dispose();
    this._vg = null;
    this._coverKeys = {};
    this.dirty = true;
  }

  lx(sx) { return (sx / Platform.w) * this.LW; }
  ly(sy) { return (sy / Platform.h) * this.LH; }
  get land() { return this.LH < this.LW * 0.9; }
  // 顶栏/提示条相对竖屏设计高度(1200)的压缩系数
  get k() { return clamp(this.LH / 1200, 0.45, 1); }

  toast(text, dur = 1.15) {
    this.toasts.push({ text: t(text), life: dur, y: 0 });
    if (this.toasts.length > 2) this.toasts.shift();
    this.dirty = true;
  }

  /** 击杀时调用：连击数字与击杀数弹一下，让"割"有反馈 */
  pop(v = 1) {
    this.comboAnim = Math.min(1, this.comboAnim + 0.55 * v);
    this.killPop = 1;
  }

  hitTest(sx, sy) {
    const x = this.lx(sx);
    const y = this.ly(sy);
    for (let i = this.taps.length - 1; i >= 0; i--) {
      const tp = this.taps[i];
      if (x >= tp.x && x <= tp.x + tp.w && y >= tp.y && y <= tp.y + tp.h) return tp.id;
    }
    return null;
  }

  update(dt, game) {
    this.acc += dt;
    if (this.game.state !== this.lastState) {
      this.lastState = this.game.state;
      this.dirty = true;
    }
    if (this.comboAnim > 0) this.comboAnim = Math.max(0, this.comboAnim - dt * 3);
    if (this.killPop > 0) this.killPop = Math.max(0, this.killPop - dt * 4);
    let toastActive = false;
    if (this.toasts.length) {
      const prevLen = this.toasts.length;
      for (const to of this.toasts) to.life -= dt;
      this.toasts = this.toasts.filter((to) => to.life > 0);
      toastActive = true;
      if (this.toasts.length !== prevLen) this.dirty = true;
    }
    const periodic = game.state === 'playing' || game.state === 'dying' || game.state === 'ready' || toastActive;
    if (this.dirty || (periodic && this.acc >= 1 / 20)) {
      this.acc = 0;
      this.dirty = false;
      this.paint(game);
      this.tex.needsUpdate = true;
    }
  }

  paint(game) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.clearRect(0, 0, W + 1, H + 1);
    this.taps.length = 0;
    this.drawVignette();
    const g = ctx.createLinearGradient(0, 0, 0, 230 * this.k);
    g.addColorStop(0, 'rgba(4,8,18,0.92)');
    g.addColorStop(1, 'rgba(4,8,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 230 * this.k);

    if (game.state === 'ready') { this.drawReady(game); return; }
    if (game.state === 'shop') { this.drawShop(game); return; }
    if (game.state === 'paused') { this.drawPlayHUD(game); this.drawPaused(game); return; }
    if (game.state === 'levelup') { this.drawPlayHUD(game); this.drawLevelUp(game); return; }
    if (game.state === 'dead') { this.drawPlayHUD(game); this.drawDead(game); return; }
    if (game.state === 'win') { this.drawPlayHUD(game); this.drawWin(game); return; }
    this.drawPlayHUD(game);
  }

  // ---------------- 战斗 HUD（按高度压缩） ----------------
  drawPlayHUD(game) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    const k = this.k;
    const p = game.player;

    // 低血量心跳红晕 + 受击红闪
    if (p && p.hp > 0 && p.maxHp > 0 && p.hp / p.maxHp < 0.32) {
      const beat = 0.5 + 0.5 * Math.sin((game.tick || 0) * 6);
      const sev = clamp((0.32 - p.hp / p.maxHp) / 0.32, 0.25, 1);
      const alpha = (0.16 + 0.26 * beat) * sev;
      const lvg = ctx.createRadialGradient(
        W * 0.5, H * 0.5, Math.min(W, H) * 0.30,
        W * 0.5, H * 0.5, Math.hypot(W, H) * 0.56
      );
      lvg.addColorStop(0, 'rgba(160,8,28,0)');
      lvg.addColorStop(0.62, `rgba(160,8,28,${(alpha * 0.35).toFixed(3)})`);
      lvg.addColorStop(1, `rgba(210,12,42,${alpha.toFixed(3)})`);
      ctx.fillStyle = lvg;
      ctx.fillRect(0, 0, W, H);
    }
    const hitFlash = clamp(game.hitFlash || 0, 0, 1);
    if (hitFlash > 0) {
      this._drawHitFlash(hitFlash);
    }

    const xpPct = clamp(game.xp / game.xpNeed, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(0, 0, W, 12 * k);
    const xg = ctx.createLinearGradient(0, 0, W, 0);
    xg.addColorStop(0, '#2a8dff');
    xg.addColorStop(1, C.cyan);
    ctx.fillStyle = xg;
    ctx.fillRect(0, 0, W * xpPct, 12 * k);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(0, 0, W * xpPct, 2 * k);

    const cx = 58 * k, cy = 62 * k;
    ctx.beginPath();
    ctx.arc(cx, cy, 29 * k, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16,26,44,0.9)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.cyan;
    ctx.stroke();
    glowText(ctx, String(game.level), cx, cy + 1, `900 ${32 * k}px ${FONT}`, C.text, 'center', 10);
    glowText(ctx, 'LV', cx, cy + 26 * k, `700 ${11 * k}px ${FONT}`, C.dim);

    const isRush = game.mode === 'bossrush';
    const topTime = fmtTime((game.endless || isRush) ? game.time : game.timeLeft);
    const topSub = isRush
      ? `BOSS ${Math.min(BOSS_RUSH.waves.length, Math.max(1, game.bossRushIdx))}/${BOSS_RUSH.waves.length}`
      : (game.endless ? t('无尽模式') : 'SURVIVE');
    glowText(ctx, topTime, W / 2, 48 * k, `900 ${44 * k}px "DIN Alternate", ${FONT}`, (game.endless || isRush) ? C.gold : C.text, 'center', 12);
    glowText(ctx, topSub, W / 2, 88 * k, `700 ${12 * k}px ${FONT}`, (game.endless || isRush) ? C.gold : C.cyanDim);

    const kp = 1 + this.killPop * 0.12;
    ctx.save();
    ctx.translate(W - 62 * k, 46 * k);
    ctx.scale(kp, kp);
    glowText(ctx, fmtNum(game.stats.kills), 0, 0, `900 ${32 * k}px ${FONT}`, C.gold, 'right', 10);
    ctx.restore();
    glowText(ctx, 'KILLS', W - 62 * k, 78 * k, `700 ${12 * k}px ${FONT}`, C.dim, 'right');

    // 主角生命：紧凑胶囊条（贴在等级徽章下方，不再横贯整屏抢画面）
    const hw = Math.min(W * 0.36, 250);
    const hh = Math.max(9, 14 * k);
    const hx = 34 * k, hy = 108 * k;
    rr(ctx, hx, hy, hw, hh, hh / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    const hpPct = clamp(p.hp / p.maxHp, 0, 1);
    if (hpPct > 0) {
      const hg = ctx.createLinearGradient(hx, 0, hx + hw, 0);
      if (hpPct < 0.35) { hg.addColorStop(0, '#ff2d55'); hg.addColorStop(1, '#ff7a3d'); }
      else { hg.addColorStop(0, '#2fd6b0'); hg.addColorStop(1, '#7cff6b'); }
      rr(ctx, hx, hy, Math.max(hh, hw * hpPct), hh, hh / 2);
      ctx.fillStyle = hg;
      ctx.fill();
      // 高光条，让血条有"实心玻璃"的质感
      rr(ctx, hx + 2, hy + 1.5 * k, Math.max(4, hw * hpPct - 4), hh * 0.32, hh * 0.16);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fill();
    }
    // 分段刻度：25% 一格，血槽一眼看数
    ctx.save();
    ctx.strokeStyle = 'rgba(6,14,24,0.55)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const sx = hx + hw * (i / 4);
      ctx.beginPath();
      ctx.moveTo(sx, hy + 1);
      ctx.lineTo(sx, hy + hh - 1);
      ctx.stroke();
    }
    ctx.restore();
    rr(ctx, hx, hy, hw, hh, hh / 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();
    glowText(ctx, `${Math.ceil(p.hp)} / ${p.maxHp}`, hx + hw + 9 * k, hy + hh / 2 + 1,
      `700 ${Math.max(11, 13 * k)}px ${FONT}`, '#ffffff', 'left');

    // 当前 Build 槽位栏（武器 + 分隔线 + 被动）
    const buildBottom = this._drawBuildBar(p, hx, hy + hh + Math.max(7, 12 * k));
    const hasBuild = buildBottom > hy + hh;

    const bs = game.boss;
    let topHudBottom = buildBottom;
    if (bs && bs.alive) {
      const bx = 34 * k;
      const by = hasBuild ? Math.max(buildBottom + 18 * k, 178 * k) : 158 * k;
      const bw = W - 68 * k, bh = 14 * k;
      const pct = clamp(bs.hp / bs.maxHp, 0, 1);
      rr(ctx, bx, by, bw, bh, 7 * k);
      ctx.fillStyle = 'rgba(24,8,16,0.78)';
      ctx.fill();
      if (pct > 0) {
        const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        bg.addColorStop(0, '#ff2d55');
        bg.addColorStop(1, '#ffb03a');
        rr(ctx, bx, by, Math.max(6, bw * pct), bh, 7 * k);
        ctx.fillStyle = bg;
        ctx.fill();
      }
      rr(ctx, bx, by, bw, bh, 7 * k);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,120,90,0.6)';
      ctx.stroke();
      const phTxt = bs.bossPhase === 3 ? t('狂暴') : bs.bossPhase === 2 ? t('二阶段') : t('一阶段');
      const vulnTxt = bs.vulnT > 0 ? ' · ' + t('破防 ×1.5') : '';
      glowText(ctx, t(bs.bossName || 'BOSS') + ' · ' + phTxt + vulnTxt, W / 2, by - 7 * k, `800 ${13 * k}px ${FONT}`, bs.vulnT > 0 ? '#6ff8ff' : '#ff9a6a', 'center', 8);
      glowText(ctx, Math.ceil(pct * 100) + '%', W / 2, by + bh / 2 + 1, `700 ${11 * k}px ${FONT}`, '#ffffff', 'center');
      topHudBottom = by + bh;
    }

    const comboY = Math.max(214 * k, topHudBottom + 36 * k);
    if (game.stats.combo >= 3) {
      const kk = 1 + this.comboAnim * 0.35;
      const alpha = clamp(game.stats.comboTime / 0.6, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(W / 2, comboY);
      ctx.scale(kk, kk);
      glowText(ctx, String(game.stats.combo), 0, 0, `900 ${52 * k}px ${FONT}`, C.magenta, 'center', 18);
      glowText(ctx, '连击', 0, 34 * k, `700 ${17 * k}px ${FONT}`, C.text, 'center');
      ctx.restore();
    }

    if (game.frenzy > 0) {
      const frenzyY = comboY + (game.stats.combo >= 3 ? 76 : 42) * k;
      const a = 0.65 + Math.sin(game.time * 9) * 0.35;
      ctx.save();
      ctx.globalAlpha = a;
      glowText(ctx, '暴 走   ×2', W / 2, frenzyY, `900 ${26 * k}px ${FONT}`, '#ff5a5a', 'center', 20);
      ctx.restore();
    }

    // 屏外高价值目标指引箭头（BOSS / 宝箱 / 磁铁 / 炸弹）
    this._drawOffscreenTargets(game, Math.max(topHudBottom + 14 * k, 120 * k));

    const joy = game.joy;
    if (joy.visible) {
      const jx = this.lx(joy.bx), jy = this.ly(joy.by);
      const baseR = 84 * k;
      ctx.beginPath();
      ctx.arc(jx, jy, baseR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10,18,34,0.55)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(77,226,255,0.35)';
      ctx.stroke();
      let kx = jx, ky = jy;
      if (joy.active) {
        const dx = this.lx(joy.px) - jx;
        const dy = this.ly(joy.py) - jy;
        const d = Math.hypot(dx, dy);
        const max = 62 * k;
        const s = d > max ? max / d : 1;
        kx = jx + dx * s;
        ky = jy + dy * s;
      }
      ctx.beginPath();
      ctx.arc(kx, ky, 36 * k, 0, Math.PI * 2);
      const kg = ctx.createRadialGradient(kx, ky, 0, kx, ky, 36 * k);
      kg.addColorStop(0, 'rgba(180,240,255,0.95)');
      kg.addColorStop(1, 'rgba(77,226,255,0.35)');
      ctx.fillStyle = kg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.stroke();
    }

    // 静音开关 & 暂停键（右下角）
    const mw = 64 * k, mh = 64 * k, mx = W - mw - 20 * k, my = H - mh - 20 * k;
    const pxBtn = mx - mw - 10 * k;
    rr(ctx, pxBtn, my, mw, mh, 16 * k);
    ctx.fillStyle = 'rgba(12,20,36,0.7)';
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    drawIcon(ctx, 'pause', pxBtn + mw / 2, my + mh / 2, mw * 0.25, C.text);
    this.taps.push({ x: pxBtn, y: my, w: mw, h: mh, id: 'pause' });

    rr(ctx, mx, my, mw, mh, 16 * k);
    ctx.fillStyle = 'rgba(12,20,36,0.7)';
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    glowText(ctx, this.game.audio.muted ? '✕' : '♪', mx + mw / 2, my + mh / 2, `700 ${30 * k}px ${FONT}`, C.text);
    this.taps.push({ x: mx, y: my, w: mw, h: mh, id: 'mute' });

    // 魔力闪现（Dash）冷却按钮（静音键上方）
    this._drawDashButton(game, mx, my, mw);

    // 开局直进战斗时的轻量操作指引（玩家一动即消失）
    if (game.state === 'playing' && !game.movedOnce && game.time < 9) {
      const fade = game.time > 7.5 ? clamp((9 - game.time) / 1.5, 0, 1) : 1;
      const pulse = 0.78 + 0.22 * Math.sin((game.tick || 0) * 4.5);
      const hintStr = Platform.isTouch
        ? t('拖动屏幕移动 · 自动攻击')
        : t('WASD / 拖动移动 · 空格闪现 · 自动攻击');
      const fsz = Math.round(clamp(H * 0.025, 13, 22));
      ctx.save();
      ctx.globalAlpha = fade * pulse;
      ctx.font = `700 ${fsz}px ${FONT}`;
      const tw = ctx.measureText(hintStr).width;
      const pw = tw + 36 * k;
      const ph = fsz + 20 * k;
      const px = (W - pw) * 0.5;
      const py = H - ph - 28 * k;
      rr(ctx, px, py, pw, ph, ph * 0.5);
      ctx.fillStyle = 'rgba(8, 15, 28, 0.82)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = C.cyan;
      ctx.stroke();
      glowText(ctx, hintStr, W * 0.5, py + ph * 0.5, `700 ${fsz}px ${FONT}`, C.cyan, 'center', 8);
      ctx.restore();
    }

    this.drawToasts();
  }

  _drawHitFlash(hf) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    const edge = Math.round(Math.min(W, H) * 0.14);
    const rf = (this.game && this.game.settings && this.game.settings.reduceFlash) ? 0.45 : 1;
    const a0 = (0.52 * hf * rf).toFixed(3);
    ctx.save();

    let g = ctx.createLinearGradient(0, 0, 0, edge);
    g.addColorStop(0, `rgba(255,28,64,${a0})`);
    g.addColorStop(1, 'rgba(255,28,64,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, edge);

    g = ctx.createLinearGradient(0, H, 0, H - edge);
    g.addColorStop(0, `rgba(255,28,64,${a0})`);
    g.addColorStop(1, 'rgba(255,28,64,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H - edge, W, edge);

    g = ctx.createLinearGradient(0, 0, edge, 0);
    g.addColorStop(0, `rgba(255,28,64,${a0})`);
    g.addColorStop(1, 'rgba(255,28,64,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, edge, H);

    g = ctx.createLinearGradient(W, 0, W - edge, 0);
    g.addColorStop(0, `rgba(255,28,64,${a0})`);
    g.addColorStop(1, 'rgba(255,28,64,0)');
    ctx.fillStyle = g;
    ctx.fillRect(W - edge, 0, edge, H);

    ctx.strokeStyle = `rgba(255,70,100,${(0.65 * hf * rf).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
    ctx.restore();
  }

  _drawBuildBar(p, startX, slotY) {
    if (!p) return slotY;
    const ctx = this.ctx;
    const k = this.k;
    const wpKeys = p.wp ? Object.keys(p.wp).filter((id) => p.wp[id] > 0) : [];
    const psKeys = p.passive ? Object.keys(p.passive).filter((id) => p.passive[id] > 0) : [];
    if (!wpKeys.length && !psKeys.length) return slotY - Math.max(7, 12 * k);

    const wSz = Math.max(18, 26 * k);
    const pSz = Math.max(15, 22 * k);
    const wGap = Math.max(3, 5 * k);
    const pGap = Math.max(2.5, 4 * k);
    const wFont = Math.max(8, 10 * k);
    const pFont = Math.max(7.5, 9 * k);
    let sx = startX;

    for (const id of wpKeys) {
      const lv = p.wp[id];
      const evo = !!(p.evolved && p.evolved[id]);
      const info = WEAPON_INFO[id];
      const col = evo ? C.gold : (info ? '#' + info.color.toString(16).padStart(6, '0') : C.cyan);

      ctx.save();
      rr(ctx, sx, slotY, wSz, wSz, Math.max(4, 6 * k));
      ctx.fillStyle = evo ? 'rgba(56,36,8,0.88)' : 'rgba(10,16,32,0.84)';
      if (evo) {
        ctx.shadowColor = 'rgba(255,210,74,0.55)';
        ctx.shadowBlur = 8;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = evo ? 1.6 : 1;
      ctx.strokeStyle = evo ? C.gold : col;
      ctx.globalAlpha = evo ? 1 : 0.78;
      ctx.stroke();
      ctx.globalAlpha = 1;

      drawIcon(ctx, id, sx + wSz / 2, slotY + wSz / 2 - 0.5, wSz * 0.33, col);

      if (evo) {
        ctx.fillStyle = C.gold;
        ctx.shadowColor = C.gold;
        ctx.shadowBlur = 5;
        drawStar(ctx, sx + wSz * 0.5, slotY + 1, Math.max(3.2, 4.5 * k), Math.max(1.5, 2.1 * k), 5);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // 右下角等级数
      ctx.font = `900 ${wFont}px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.shadowColor = 'rgba(0,0,0,0.95)';
      ctx.shadowBlur = 3;
      ctx.fillStyle = evo ? C.gold : '#FFFFFF';
      ctx.fillText(String(lv), sx + wSz - 2, slotY + wSz - 1);
      ctx.restore();

      sx += wSz + wGap;
    }

    if (wpKeys.length && psKeys.length) {
      const divX = sx + Math.max(1, 1.5 * k);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(divX, slotY + 3 * k);
      ctx.lineTo(divX, slotY + wSz - 3 * k);
      ctx.stroke();
      ctx.restore();
      sx += Math.max(5, 7 * k);
    }

    const py = slotY + (wSz - pSz) * 0.5;
    for (const id of psKeys) {
      const lv = p.passive[id];
      const col = PASSIVE_COLOR[id] || C.cyan;
      ctx.save();
      rr(ctx, sx, py, pSz, pSz, Math.max(3, 5 * k));
      ctx.fillStyle = 'rgba(10,16,32,0.78)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.65;
      ctx.stroke();
      ctx.globalAlpha = 1;

      drawIcon(ctx, id, sx + pSz / 2, py + pSz / 2 - 0.5, pSz * 0.32, col);

      ctx.font = `900 ${pFont}px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.shadowColor = 'rgba(0,0,0,0.95)';
      ctx.shadowBlur = 3;
      ctx.fillStyle = '#EAF6FF';
      ctx.fillText(String(lv), sx + pSz - 1.5, py + pSz - 0.5);
      ctx.restore();

      sx += pSz + pGap;
    }

    return slotY + wSz;
  }

  _drawDashButton(game, mx, my, mw) {
    const ctx = this.ctx;
    const k = this.k;
    const p = game.player;
    const dw = 76 * k;
    const dr = dw / 2;
    const dcx = mx + mw / 2;
    const dy = my - dw - 14 * k;
    const dcy = dy + dr;
    const dx = dcx - dr;

    const charges = p ? (p.dashCharges || 0) : (DASH.charges || 2);
    const maxCharges = p ? (p.dashMaxCharges || 2) : (DASH.charges || 2);
    const regen = p ? (p.dashRegen || 0) : 0;
    const dashMax = (p && p.dashMaxCd) || DASH.cd || 2.8;
    const dashCd = Math.max(0, (p && p.dashCd) || 0);
    const dashT = (p && p.dashT) || 0;
    const ready = charges > 0;
    const prog = charges < maxCharges ? clamp(regen / dashMax, 0, 1) : 1;

    ctx.save();
    if (ready) {
      const pulse = 0.5 + 0.5 * Math.sin((game.tick || game.time || 0) * 5);
      ctx.beginPath();
      ctx.arc(dcx, dcy, dr, 0, Math.PI * 2);
      const rg = ctx.createRadialGradient(dcx, dcy, dr * 0.15, dcx, dcy, dr);
      rg.addColorStop(0, dashT > 0 ? 'rgba(120,245,255,0.45)' : 'rgba(28,88,128,0.68)');
      rg.addColorStop(1, 'rgba(8,18,34,0.88)');
      ctx.shadowColor = C.cyan;
      ctx.shadowBlur = dashT > 0 ? 20 : 10 + pulse * 8;
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.lineWidth = Math.max(1.8, 2.4 * k);
      ctx.strokeStyle = dashT > 0 ? '#FFFFFF' : C.cyan;
      ctx.stroke();

      if (charges < maxCharges && prog > 0) {
        const startA = -Math.PI / 2;
        const endA = startA + prog * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(dcx, dcy, dr + 2.5 * k, startA, endA);
        ctx.lineWidth = Math.max(1.6, 2.2 * k);
        ctx.strokeStyle = C.gold;
        ctx.stroke();
      }

      drawIcon(ctx, 'dash', dcx, dcy - (Platform.isTouch ? 0 : 4 * k), dr * 0.44, '#7BE9FF');
      if (!Platform.isTouch) {
        glowText(ctx, 'SPACE', dcx, dcy + dr * 0.56, `800 ${Math.max(7.5, 9 * k)}px ${FONT}`, 'rgba(180,242,255,0.9)', 'center');
      }
    } else {
      ctx.beginPath();
      ctx.arc(dcx, dcy, dr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,14,26,0.82)';
      ctx.fill();
      ctx.lineWidth = Math.max(1.4, 2 * k);
      ctx.strokeStyle = 'rgba(77,226,255,0.22)';
      ctx.stroke();

      if (prog > 0) {
        const startA = -Math.PI / 2;
        const endA = startA + prog * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(dcx, dcy);
        ctx.arc(dcx, dcy, dr - 1.5, startA, endA);
        ctx.closePath();
        ctx.fillStyle = 'rgba(77,226,255,0.18)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(dcx, dcy, dr, startA, endA);
        ctx.lineWidth = Math.max(2, 3 * k);
        ctx.strokeStyle = C.cyan;
        ctx.shadowColor = C.cyan;
        ctx.shadowBlur = 6;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      glowText(ctx, dashCd.toFixed(1), dcx, dcy + 1, `900 ${Math.max(12, 20 * k)}px ${FONT}`, C.text, 'center', 4);
    }

    // 多段充能格指示器（按钮顶部居中一排发光小圆点）
    if (maxCharges > 1) {
      const gap = 12 * k;
      const rPip = Math.max(2.6, 3.6 * k);
      const totalW = (maxCharges - 1) * gap;
      const pipY = dy - 7 * k;
      for (let i = 0; i < maxCharges; i++) {
        const px = dcx - totalW * 0.5 + i * gap;
        ctx.beginPath();
        ctx.arc(px, pipY, rPip, 0, Math.PI * 2);
        if (i < charges) {
          ctx.fillStyle = '#7BE9FF';
          ctx.shadowColor = C.cyan;
          ctx.shadowBlur = 6;
          ctx.fill();
          ctx.shadowBlur = 0;
        } else {
          ctx.fillStyle = 'rgba(12,24,42,0.85)';
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = 'rgba(77,226,255,0.45)';
          ctx.stroke();
        }
      }
    }

    ctx.restore();
    this.taps.push({ x: dx, y: dy, w: dw, h: dw, id: 'dash' });
  }

  _drawOffscreenTargets(game, safeTop) {
    if (!game.camera || !this._proj) return;
    const W = this.LW, H = this.LH;
    const k = this.k;
    const padX = Math.max(16, 24 * k);
    const minX = padX, maxX = W - padX;
    const minY = clamp(safeTop, padX, H * 0.45);
    const maxY = H - padX;
    const cx0 = W * 0.5;
    const cy0 = clamp(H * 0.5, minY + 8, maxY - 8);

    const targets = [];
    if (game.boss && game.boss.alive) {
      targets.push({ x: game.boss.x, z: game.boss.z, kind: 'boss' });
    }
    const tr = game.pickups && game.pickups.getTrackables ? game.pickups.getTrackables() : [];
    for (let i = 0; i < tr.length; i++) {
      targets.push(tr[i]);
    }
    const hzTr = game.hazards && game.hazards.getTrackables ? game.hazards.getTrackables() : [];
    for (let i = 0; i < hzTr.length; i++) {
      targets.push(hzTr[i]);
    }
    if (!targets.length) return;

    const v = this._proj;
    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i];
      v.set(tgt.x, 0.7, tgt.z).project(game.camera);
      if (v.z <= 1 && Math.abs(v.x) <= 0.94 && Math.abs(v.y) <= 0.94) continue;

      let vx, vy;
      if (v.z > 1) {
        vx = -v.x;
        vy = v.y;
        if (Math.abs(vx) < 1e-4 && Math.abs(vy) < 1e-4) vy = 1;
      } else {
        vx = (v.x * 0.5 + 0.5) * W - cx0;
        vy = (-v.y * 0.5 + 0.5) * H - cy0;
      }

      let tEdge = Infinity;
      if (vx > 1e-5) tEdge = Math.min(tEdge, (maxX - cx0) / vx);
      else if (vx < -1e-5) tEdge = Math.min(tEdge, (minX - cx0) / vx);
      if (vy > 1e-5) tEdge = Math.min(tEdge, (maxY - cy0) / vy);
      else if (vy < -1e-5) tEdge = Math.min(tEdge, (minY - cy0) / vy);
      if (!Number.isFinite(tEdge)) continue;

      const ax = cx0 + vx * tEdge;
      const ay = cy0 + vy * tEdge;
      const ang = Math.atan2(vy, vx);
      const col = TRACK_COLOR[tgt.kind] || '#ffd24a';
      const isBoss = tgt.kind === 'boss';
      const sz = Math.max(8, 12 * k) * (isBoss ? 1.25 : 1);

      const ctx = this.ctx;
      ctx.save();
      // 发光圆点（位于三角内侧）
      const dotX = ax - Math.cos(ang) * sz * 1.1;
      const dotY = ay - Math.sin(ang) * sz * 1.1;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(dotX, dotY, sz * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(dotX, dotY, sz * 0.14, 0, Math.PI * 2);
      ctx.fill();

      // 指向目标的霓虹小三角
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(sz * 0.62, 0);
      ctx.lineTo(-sz * 0.58, -sz * 0.52);
      ctx.lineTo(-sz * 0.32, 0);
      ctx.lineTo(-sz * 0.58, sz * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawVignette() {
    if (!this._vg) {
      const vh = Math.max(96, Math.round(128 * this.LH / this.LW));
      const c = Platform.createCanvas();
      c.width = 128;
      c.height = vh;
      const g = c.getContext('2d');
      const rg = g.createRadialGradient(64, vh * 0.46, vh * 0.12, 64, vh * 0.46, vh * 0.66);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(0.6, 'rgba(3,6,14,0.18)');
      rg.addColorStop(1, 'rgba(2,4,10,0.62)');
      g.fillStyle = rg;
      g.fillRect(0, 0, 128, vh);
      this._vg = c;
    }
    this.ctx.drawImage(this._vg, 0, 0, this.LW, this.LH);
  }

  drawToasts() {
    const ctx = this.ctx;
    const k = this.k;
    let i = 0;
    for (const to of this.toasts) {
      const a = clamp(to.life / 0.6, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      const w = 260 * k, h = 44 * k;
      const x = (this.LW - w) / 2;
      const y = this.LH * 0.80 + i * 52 * k;
      rr(ctx, x, y, w, h, 22 * k);
      ctx.fillStyle = 'rgba(12,20,36,0.85)';
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1;
      ctx.stroke();
      glowText(ctx, to.text, this.LW / 2, y + h / 2, `700 ${22 * k}px ${FONT}`, C.text);
      ctx.restore();
      i++;
    }
  }

  // ---------------- 升级选卡 ----------------
  drawLevelUp(game) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    const land = this.land;
    ctx.fillStyle = 'rgba(3,6,14,0.88)';
    ctx.fillRect(0, 0, W, H);

    glowText(ctx, 'LEVEL UP', W / 2, H * 0.10, `900 ${clamp(H * 0.032, 14, 24)}px ${FONT}`, C.cyan, 'center', 18);
    glowText(ctx, '选择进化方向', W / 2, H * 0.10 + clamp(H * 0.05, 18, 36), `700 ${clamp(H * 0.036, 14, 28)}px ${FONT}`, C.text);

    const offers = game.offers || [];
    const rerollLeft = game.rerollLeft || 0;
    const gap = 18;
    let cardsBottom = 0;

    if (land) {
      const cardW = (W - 88 - 2 * gap) / 3;
      const cardH = rerollLeft > 0 ? H * 0.48 : H * 0.50;
      const startY = rerollLeft > 0 ? H * 0.23 : H * 0.26;
      for (let i = 0; i < offers.length; i++) {
        const x = 44 + i * (cardW + gap);
        this.drawCard(x, startY, cardW, cardH, offers[i], game, true);
        this.taps.push({ x, y: startY, w: cardW, h: cardH, id: `card${i}` });
      }
      cardsBottom = startY + cardH;
    } else {
      const cardW = W - 88;
      const cardH = Math.min(168, (H * 0.56) / 3 - 18);
      const startY = H * 0.25;
      for (let i = 0; i < offers.length; i++) {
        const y = startY + i * (cardH + gap);
        this.drawCard(44, y, cardW, cardH, offers[i], game, false);
        this.taps.push({ x: 44, y, w: cardW, h: cardH, id: `card${i}` });
      }
      cardsBottom = startY + Math.max(0, offers.length) * cardH + Math.max(0, offers.length - 1) * gap;
    }

    if (rerollLeft > 0) {
      const rw = land ? clamp(W * 0.36, 170, 230) : 264;
      const rh = land ? clamp(H * 0.095, 26, 36) : 44;
      const rx = (W - rw) / 2;
      const ry = cardsBottom + (land ? clamp(H * 0.025, 8, 16) : clamp(H * 0.022, 16, 26));
      ctx.save();
      rr(ctx, rx, ry, rw, rh, rh / 2);
      const rg = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
      rg.addColorStop(0, 'rgba(34,26,64,0.92)');
      rg.addColorStop(1, 'rgba(18,38,62,0.92)');
      ctx.fillStyle = rg;
      ctx.shadowColor = 'rgba(77,226,255,0.35)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(123,233,255,0.75)';
      ctx.stroke();
      const rf = land ? clamp(rh * 0.44, 10, 15) : 17;
      glowText(ctx, `↻ ${t('刷新选择')}${t('（剩余 ')}${rerollLeft}${t('）')}`, W / 2, ry + rh / 2 + 0.5, `800 ${rf}px ${FONT}`, '#9FF2FF', 'center', 6);
      ctx.restore();
      this.taps.push({ x: rx, y: ry, w: rw, h: rh, id: 'reroll' });
    }

    glowText(ctx, '点击卡片立即生效 · 时间已暂停', W / 2, H - clamp(H * 0.065, 20, 56), `500 ${clamp(H * 0.024, 11, 18)}px ${FONT}`, C.dim);
  }

  drawCard(x, y, w, h, o, game, compact) {
    const ctx = this.ctx;
    const accent = o.color;
    const isNew = o.kind === 'new';
    const isEvo = o.kind === 'evo';

    ctx.save();
    rr(ctx, x, y, w, h, 16);
    const cg = ctx.createLinearGradient(x, y, x + w, y + h);
    cg.addColorStop(0, isEvo ? 'rgba(64,42,10,0.96)' : 'rgba(16,24,44,0.95)');
    cg.addColorStop(1, 'rgba(9,13,26,0.95)');
    if (isEvo) {
      ctx.shadowColor = 'rgba(255,210,74,0.55)';
      ctx.shadowBlur = 20;
    }
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = isEvo ? 2.5 : 1.5;
    ctx.strokeStyle = isEvo ? C.gold : accent;
    ctx.globalAlpha = isEvo ? 0.96 : 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = isEvo ? C.gold : accent;
    ctx.globalAlpha = 0.9;
    rr(ctx, x + 1, y + 14, 5, h - 28, 3);
    ctx.fill();
    ctx.globalAlpha = 1;

    const tag = isEvo ? '进化' : isNew ? 'NEW' : o.tag;
    const iconCol = isEvo ? C.gold : accent;
    const twinkle = 0.65 + 0.35 * Math.sin((game.tick || game.time || 0) * 6);

    if (compact) {
      // 横屏窄卡：左上角紧凑图标底座 + 右上角标签，下方标题/描述自动换行
      const iconSz = clamp(w * 0.23, 24, 36);
      const ix = x + 14, iy = y + 11;
      rr(ctx, ix, iy, iconSz, iconSz, 8);
      ctx.fillStyle = isEvo ? 'rgba(54,36,8,0.90)' : 'rgba(8,14,28,0.92)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = iconCol;
      ctx.shadowColor = iconCol;
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
      drawIcon(ctx, o.id, ix + iconSz / 2, iy + iconSz / 2, iconSz * 0.34, iconCol);

      if (tag) {
        const tf = clamp(w * 0.072, 9, 15);
        ctx.font = `700 ${tf}px ${FONT}`;
        const tw = ctx.measureText(t(tag)).width + 14;
        const txTag = x + w - tw - 10;
        const tyTag = y + 10;
        rr(ctx, txTag, tyTag, tw, tf * 1.6, tf * 0.8);
        ctx.fillStyle = isEvo ? 'rgba(255,210,74,0.22)' : 'rgba(77,226,255,0.16)';
        ctx.fill();
        glowText(ctx, tag, txTag + tw / 2, tyTag + tf * 0.8, `700 ${tf}px ${FONT}`, isEvo ? C.gold : accent, 'center');
      }
      if (isEvo) {
        ctx.save();
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = C.gold;
        ctx.shadowColor = C.gold;
        ctx.shadowBlur = 8;
        drawStar(ctx, x + w - 9, y + 9, 6, 2.5, 4, 0);
        ctx.fill();
        ctx.restore();
      }

      const ft = clamp(w * 0.105, 11, 20);
      const fd = clamp(w * 0.078, 9.5, 14);
      const titleY = iy + iconSz + clamp(h * 0.075, 11, 16);
      const tl = wrapText(ctx, o.title, x + 14, titleY, w - 26, ft * 1.22, `900 ${ft}px ${FONT}`, isEvo ? C.gold : C.text, 'left');
      wrapText(ctx, o.desc, x + 14, titleY + tl * ft * 1.22 + 6, w - 26, fd * 1.28, `500 ${fd}px ${FONT}`, C.dim, 'left');

      if (o.dots) {
        const n = o.dots;
        const dr = clamp(w * 0.028, 3, 5);
        for (let i = 0; i < n; i++) {
          ctx.beginPath();
          ctx.arc(x + 18 + i * dr * 3.1, y + h - 13, dr, 0, Math.PI * 2);
          ctx.fillStyle = i < o.dotFill ? accent : 'rgba(255,255,255,0.15)';
          ctx.fill();
        }
      }
    } else {
      // 竖屏：左侧 66x66 发光圆角图标底座，标题与描述顺移到图标右侧
      const iconSz = Math.min(66, h - 32);
      const ix = x + 22;
      const iy = y + (h - iconSz) / 2;
      rr(ctx, ix, iy, iconSz, iconSz, 14);
      const ig = ctx.createRadialGradient(
        ix + iconSz * 0.5, iy + iconSz * 0.5, 4,
        ix + iconSz * 0.5, iy + iconSz * 0.5, iconSz * 0.72
      );
      ig.addColorStop(0, isEvo ? 'rgba(92,62,14,0.92)' : 'rgba(20,34,62,0.92)');
      ig.addColorStop(1, 'rgba(7,12,24,0.96)');
      ctx.fillStyle = ig;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = iconCol;
      ctx.shadowColor = iconCol;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      drawIcon(ctx, o.id, ix + iconSz / 2, iy + iconSz / 2, iconSz * 0.34, iconCol);

      const tx = ix + iconSz + 18;
      let tw = 0;
      if (tag) {
        ctx.font = `700 17px ${FONT}`;
        tw = Math.max(58, ctx.measureText(t(tag)).width + 24);
        const tagX = x + w - tw - 18;
        rr(ctx, tagX, y + 22, tw, 30, 15);
        ctx.fillStyle = isEvo ? 'rgba(255,210,74,0.22)' : 'rgba(77,226,255,0.16)';
        ctx.fill();
        glowText(ctx, tag, tagX + tw / 2, y + 38, `700 17px ${FONT}`, isEvo ? C.gold : accent, 'center');
      }
      if (isEvo) {
        ctx.save();
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = C.gold;
        ctx.shadowColor = C.gold;
        ctx.shadowBlur = 10;
        drawStar(ctx, x + w - 13, y + 14, 8, 3.2, 4, 0);
        ctx.fill();
        ctx.restore();
      }

      const maxTitleW = (tag ? x + w - tw - 28 : x + w - 20) - tx;
      let titleF = 28;
      ctx.font = `900 ${titleF}px ${FONT}`;
      while (titleF > 19 && ctx.measureText(t(o.title)).width > maxTitleW) {
        titleF -= 1;
        ctx.font = `900 ${titleF}px ${FONT}`;
      }
      glowText(ctx, o.title, tx, y + 42, `900 ${titleF}px ${FONT}`, isEvo ? C.gold : C.text, 'left', isEvo ? 16 : 0);

      wrapText(ctx, o.desc, tx, y + 84, x + w - 20 - tx, 24, `500 19px ${FONT}`, C.dim, 'left');

      if (o.dots) {
        const n = o.dots;
        for (let i = 0; i < n; i++) {
          ctx.beginPath();
          ctx.arc(tx + i * 18, y + h - 22, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = i < o.dotFill ? accent : 'rgba(255,255,255,0.15)';
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // ---------------- 暂停与舒适度设置 ----------------
  drawPaused(game) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    const land = this.land;
    this.taps.length = 0;

    ctx.fillStyle = 'rgba(3,6,14,0.82)';
    ctx.fillRect(0, 0, W, H);

    const ds = clamp(600 / (Platform.w || 600), 1, 1.45);
    const cw = land ? Math.min(440, W - 70) : Math.min(500, W - 72);
    const padX = land ? 20 : 26;
    const innerW = cw - padX * 2;
    const rowH = land ? 36 : Math.round(54 * ds);
    const rowGap = land ? 8 : 12;
    const btnH = land ? 36 : Math.round(54 * ds);
    const subH = land ? 32 : Math.round(46 * ds);
    const headH = land ? 36 : Math.round(52 * ds);
    const ch = (land ? 16 : 26) + headH + rowH * 3 + rowGap * 2 + (land ? 14 : 22) + btnH + (land ? 8 : 12) + subH + (land ? 14 : 24);
    const cx = (W - cw) * 0.5;
    const cy = (H - ch) * 0.5;

    ctx.save();
    rr(ctx, cx, cy, cw, ch, land ? 16 : 22);
    ctx.fillStyle = 'rgba(10,16,32,0.95)';
    ctx.shadowColor = 'rgba(77,226,255,0.28)';
    ctx.shadowBlur = 24;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.cyan;
    ctx.stroke();

    const diff = DIFFICULTIES[game.difficulty] || DIFFICULTIES.normal;
    const titleY = cy + (land ? 26 : 38);
    glowText(ctx, '暂停', cx + padX, titleY, `900 ${land ? 20 : Math.round(26 * ds)}px ${FONT}`, C.text, 'left', 10);
    glowText(ctx, `${t('难度')}: ${t(diff.label)}`, cx + cw - padX, titleY, `700 ${land ? 12 : Math.round(14 * ds)}px ${FONT}`, diff.color, 'right');

    const s = game.settings || { shake: 1, reduceFlash: false };
    const shakeLabel = s.shake === 1 ? '高' : s.shake === 0.4 ? '低' : '关';
    const flashLabel = s.reduceFlash ? '开启' : '关闭';
    const soundLabel = game.audio.muted ? '关闭' : '开启';

    const items = [
      { id: 'opt_shake', label: '震屏强度', val: shakeLabel, active: s.shake > 0, col: C.cyan },
      { id: 'opt_flash', label: '减弱闪光', val: flashLabel, active: s.reduceFlash, col: C.gold },
      { id: 'mute', label: '声音', val: soundLabel, active: !game.audio.muted, col: C.green },
    ];

    let ry = cy + (land ? 16 : 26) + headH;
    const lf = land ? 13 : Math.round(16 * ds);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      rr(ctx, cx + padX, ry, innerW, rowH, 10);
      ctx.fillStyle = 'rgba(18,28,50,0.88)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(77,226,255,0.28)';
      ctx.stroke();

      glowText(ctx, it.label, cx + padX + 14, ry + rowH * 0.5, `700 ${lf}px ${FONT}`, C.text, 'left');

      const pw = land ? 68 : Math.round(88 * ds);
      const ph = rowH - (land ? 10 : 14);
      const px = cx + cw - padX - pw - 8;
      const py = ry + (rowH - ph) * 0.5;
      rr(ctx, px, py, pw, ph, ph * 0.5);
      ctx.fillStyle = it.active ? 'rgba(30,72,110,0.75)' : 'rgba(24,26,38,0.85)';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = it.active ? it.col : 'rgba(126,147,181,0.45)';
      ctx.stroke();
      glowText(ctx, it.val, px + pw * 0.5, py + ph * 0.5, `800 ${land ? 11.5 : Math.round(14 * ds)}px ${FONT}`, it.active ? it.col : C.dim, 'center');

      this.taps.push({ x: cx + padX, y: ry, w: innerW, h: rowH, id: it.id });
      ry += rowH + rowGap;
    }

    ry += (land ? 6 : 10);
    this.button(cx + padX, ry, innerW, btnH, '继续游戏', C.cyan, 'resume', true);
    ry += btnH + (land ? 8 : 12);
    const halfW = (innerW - 10) * 0.5;
    this.button(cx + padX, ry, halfW, subH, '重新开始', C.dim, 'restart', false, true);
    this.button(cx + padX + halfW + 10, ry, halfW, subH, '返回主菜单', C.magenta, 'menu', false, true);
    ctx.restore();
  }

  // ---------------- 开始页 ----------------
  // 设计宽固定 600，高度随设备比例在 338~1300 之间变化：
  // 竖屏 = 封面铺满整屏 + 文案与按钮自下而上堆叠；横屏 = 左侧文案列 + 右侧封面卡。
  // 所有纵坐标都从底部反推或按区段比例计算，避免旧版固定百分比在矮屏上互相压盖。
  drawReady(game) {
    if (this.land) this._readyLandscape(game);
    else this._readyPortrait(game);
  }

  _readyPortrait(game) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    const m = 24;
    const cw = W - m * 2;
    // 600 是逻辑宽；按真实 CSS 宽反算，只在窄屏把字号放大，避免小屏文字过小
    const ds = clamp(600 / (Platform.w || 600), 1, 1.9);
    const U = (css) => css * ds;
    // 矮屏（<700 CSS 高）进入轻量模式：砍掉提示胶囊与标语，把画面让给封面主角
    const lite = (Platform.h || 600) < 700;

    // 顶部品牌 + 主标题 + 英文小标
    const brandF = Math.max(clamp(H * 0.0195, 10, 14), U(9.5));
    const titleF = clamp(H * 0.083, 42, 76);
    const enF = Math.max(clamp(H * 0.0175, 9, 12), U(8.8));
    const titleY = H * 0.142;

    // —— 自下而上按钮群：先算好几何，背景压暗跟着内容走 ——
    const footF = Math.max(clamp(H * 0.0175, 9, 13), U(9));
    const footY = H - Math.max(U(15), H * 0.019);
    const dailyH = this._dailyHeight(game, { ds, lite });
    const dailyW = Math.min(cw, 512);
    const dailyY = footY - footF * 0.7 - U(8) - dailyH;

    const ctaH = clamp(H * 0.063, U(45), 96);
    const shopH = clamp(H * 0.042, U(33), 64);
    const diffH = clamp(H * 0.030, Math.min(U(24), 42), 42);
    const btnW = Math.min(cw, 432);
    const shopY = dailyY - U(8) - shopH;
    const ctaY = shopY - U(8) - ctaH;
    const diffY = ctaY - U(7) - diffH;

    const best = game.best;
    const bestF = Math.max(clamp(H * 0.0215, 11, 15), U(10.5));
    const bestY = diffY - Math.max(U(13), bestF * 1.35);
    const tagF = Math.max(clamp(H * 0.0235, 12, 18), U(12));
    const chipF = Math.max(clamp(H * 0.0205, 10.5, 14), U(10));
    const chipH = chipF * 2.25;
    const tagY = bestY - Math.max(U(16), tagF * 1.45);
    const chipsY = tagY - Math.max(U(17), chipF * 2.3) - chipH * 0.5;
    const clusterTop = lite ? diffY - (best && best.time > 0 ? U(24) : 0) : chipsY - chipH / 2;

    // —— 背景：封面占上方 74%，标题区压暗、内容区渐变压暗 ——
    const artH = Math.round(H * (lite ? 0.70 : 0.74));
    const art = this._coverCanvasFor(W, artH, 'art');
    if (art) {
      ctx.drawImage(art, 0, 0, W, artH);
      const tg = ctx.createLinearGradient(0, 0, 0, H * 0.30);
      tg.addColorStop(0, 'rgba(3,2,10,0.74)');
      tg.addColorStop(0.52, 'rgba(3,2,10,0.28)');
      tg.addColorStop(1, 'rgba(3,2,10,0)');
      ctx.fillStyle = tg;
      ctx.fillRect(0, 0, W, H * 0.30);

      const s0 = Math.max(H * 0.36, Math.min(clusterTop - H * 0.075, artH * 0.62));
      const sg = ctx.createLinearGradient(0, s0, 0, artH);
      sg.addColorStop(0, 'rgba(4,2,14,0)');
      sg.addColorStop(0.50, 'rgba(4,2,14,0.40)');
      sg.addColorStop(1, 'rgba(4,2,14,0.93)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, s0, W, artH - s0);
      const rest = ctx.createLinearGradient(0, artH, 0, H);
      rest.addColorStop(0, 'rgba(4,2,14,0.93)');
      rest.addColorStop(0.6, 'rgba(5,3,16,0.96)');
      rest.addColorStop(1, 'rgba(2,1,8,0.98)');
      ctx.fillStyle = rest;
      ctx.fillRect(0, artH, W, H - artH);
    } else {
      const vg = ctx.createRadialGradient(W / 2, H * 0.42, 120, W / 2, H * 0.42, H * 0.78);
      vg.addColorStop(0, 'rgba(8,14,30,0.55)');
      vg.addColorStop(1, 'rgba(2,4,10,0.94)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }

    // 标题区
    spaced(ctx, '3D TOP-DOWN SURVIVORS', W / 2, H * 0.068, `700 ${brandF}px ${FONT}`, 'rgba(77,226,255,0.82)', brandF * 0.26, 'center', 14);
    this._titleBlock(W / 2, titleY, titleF, 'center', cw);
    if (I18N.lang !== 'en') {
      spaced(ctx, META.en, W / 2, titleY + titleF * 0.80, `700 ${enF}px ${FONT}`, 'rgba(123,233,255,0.92)', enF * 0.42, 'center', 12);
    }

    // 内容区
    if (!lite) {
      this._chipRow(W / 2, chipsY, cw * 0.94, chipF, ['拖动移动', '自动攻击', '5 分钟通关']);
      captionText(ctx, META.tagline, W / 2, tagY, `500 ${tagF}px ${FONT}`, 'rgba(220,234,255,0.86)', 'center');
    }

    if (best && best.time > 0) {
      captionText(ctx,
        t('◆ 最佳 ') + fmtTime(best.time) + t(' · 击杀 ') + fmtNum(best.kills),
        W / 2, bestY, `700 ${bestF}px ${FONT}`, 'rgba(255,210,74,0.96)', 'center');
    }

    const bx0 = W / 2 - btnW / 2;
    this._diffSelector(bx0, diffY, btnW, diffH, game.difficulty);
    this._ctaButton(bx0, ctaY, btnW, ctaH, game);
    const shopW = Math.round(btnW * 0.54);
    const rushGap = 10;
    const rushW = btnW - shopW - rushGap;
    this._shopButton(bx0, shopY, shopW, shopH, game.meta.cores);
    this._bossRushButton(bx0 + shopW + rushGap, shopY, rushW, shopH);
    this._drawDailyCard(game, (W - dailyW) / 2, dailyY, dailyW, { ds, lite });

    glowText(ctx, '顶部红条清空即通关 · 别停下', m, footY, `500 ${footF}px ${FONT}`, 'rgba(142,162,192,0.88)', 'left');
    glowText(ctx, '封面插画 · Meshy AI · CC BY 4.0', W - m, footY, `400 ${footF * 0.84}px ${FONT}`, 'rgba(122,140,168,0.72)', 'right');
  }

  _readyLandscape(game) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH, m = 18;

    // 底色 + 两团霓虹光斑
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#070311');
    bg.addColorStop(0.55, '#0a0620');
    bg.addColorStop(1, '#120726');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const g1 = ctx.createRadialGradient(W * 0.16, H * 0.08, 8, W * 0.16, H * 0.08, H * 0.95);
    g1.addColorStop(0, 'rgba(77,226,255,0.13)');
    g1.addColorStop(1, 'rgba(77,226,255,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);
    const g2 = ctx.createRadialGradient(W * 0.58, H * 0.95, 8, W * 0.58, H * 0.95, H * 0.95);
    g2.addColorStop(0, 'rgba(255,79,176,0.14)');
    g2.addColorStop(1, 'rgba(255,79,176,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    // 右侧封面卡
    const posterH = H - m * 2;
    const posterW = Math.min(posterH / 1.5, W * 0.44);
    const posterX = W - m - posterW;
    const posterY = m;
    ctx.save();
    rr(ctx, posterX, posterY, posterW, posterH, 14);
    ctx.shadowColor = 'rgba(77,226,255,0.32)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#0b0718';
    ctx.fill();
    ctx.restore();

    const poster = this._coverCanvasFor(posterW, posterH, 'poster');
    if (poster) {
      ctx.save();
      rr(ctx, posterX, posterY, posterW, posterH, 14);
      ctx.clip();
      ctx.drawImage(poster, posterX, posterY, posterW, posterH);
      const pg = ctx.createLinearGradient(0, posterY + posterH * 0.60, 0, posterY + posterH);
      pg.addColorStop(0, 'rgba(3,2,10,0)');
      pg.addColorStop(1, 'rgba(3,2,10,0.72)');
      ctx.fillStyle = pg;
      ctx.fillRect(posterX, posterY, posterW, posterH);
      ctx.restore();
    }
    rr(ctx, posterX, posterY, posterW, posterH, 14);
    ctx.strokeStyle = 'rgba(77,226,255,0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    glowText(ctx, 'KEY ART · MESHY', posterX + 12, posterY + posterH - 12, `600 ${clamp(H * 0.028, 8, 11)}px ${FONT}`, 'rgba(186,206,236,0.66)', 'left');

    // 左列：品牌 / 标题 / 英文 / 标语 / 最佳 / 按钮群
    const colX = 30;
    const colW = posterX - colX - 16;
    const brandF = clamp(H * 0.028, 9, 12);
    const titleF = clamp(H * 0.105, 22, 36);
    const enF = clamp(H * 0.025, 8, 10.5);
    const tagF = clamp(H * 0.029, 9, 12);
    const bestF = clamp(H * 0.026, 8.5, 11.5);

    let cy = m + brandF * 0.8;
    spaced(ctx, '3D TOP-DOWN SURVIVORS', colX, cy, `700 ${brandF}px ${FONT}`, 'rgba(77,226,255,0.80)', brandF * 0.22, 'left', 10);
    cy += brandF * 1.2 + titleF * 0.5;
    this._titleBlock(colX, cy, titleF, 'left', colW);
    if (I18N.lang !== 'en') {
      cy += titleF * 0.50 + enF * 0.65;
      spaced(ctx, META.en, colX, cy, `700 ${enF}px ${FONT}`, 'rgba(123,233,255,0.90)', enF * 0.38, 'left', 8);
      cy += enF * 1.35 + tagF * 0.75;
    } else {
      cy += titleF * 0.65 + tagF * 0.75;
    }
    const tagLines = wrapText(ctx, META.tagline, colX, cy, colW, tagF * 1.28, `500 ${tagF}px ${FONT}`, 'rgba(212,230,255,0.78)', 'left');

    const footF = clamp(H * 0.026, 8.5, 11.5);
    const footY = H - Math.max(14, H * 0.038);
    const dailyH = this._dailyHeight(game, { land: true });
    const dailyY = footY - footF - 6 - dailyH;
    const shopH = clamp(H * 0.078, 22, 30);
    const shopY = dailyY - 5 - shopH;
    const ctaH = clamp(H * 0.100, 28, 42);
    const ctaY = shopY - 5 - ctaH;
    const diffH = clamp(H * 0.064, 19, 24);
    const diffY = ctaY - 5 - diffH;

    const best = game.best;
    const bestY = diffY - 10;
    const tagBottom = cy + tagF * 1.28 * (tagLines - 1) + tagF * 0.85;
    if (best && best.time > 0 && bestY - tagBottom > 12) {
      glowText(ctx, t('◆ 最佳 ') + fmtTime(best.time) + t(' · 击杀 ') + fmtNum(best.kills), colX, bestY, `700 ${bestF}px ${FONT}`, 'rgba(255,210,74,0.92)', 'left', 6);
    }

    // 分隔细线
    const lg = ctx.createLinearGradient(colX, 0, colX + colW, 0);
    lg.addColorStop(0, 'rgba(77,226,255,0.42)');
    lg.addColorStop(1, 'rgba(77,226,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(colX, diffY - 4, colW, 1);

    this._diffSelector(colX, diffY, colW, diffH, game.difficulty);
    this._ctaButton(colX, ctaY, colW, ctaH, game);
    const shopW = Math.round(colW * 0.54);
    const rushGap = 8;
    const rushW = colW - shopW - rushGap;
    this._shopButton(colX, shopY, shopW, shopH, game.meta.cores);
    this._bossRushButton(colX + shopW + rushGap, shopY, rushW, shopH);
    this._drawDailyCard(game, colX, dailyY, colW, { land: true });

    glowText(ctx, '顶部红条清空即通关 · 别停下', colX, footY, `500 ${footF}px ${FONT}`, 'rgba(160,180,210,0.92)', 'left');
    glowText(ctx, '封面 · Meshy AI · CC BY 4.0', colX + colW, footY, `400 ${footF * 0.92}px ${FONT}`, 'rgba(122,140,168,0.75)', 'right');
  }

  _diffSelector(x, y, w, h, curKey) {
    const ctx = this.ctx;
    const gap = 6;
    const sw = (w - gap * (DIFF_ORDER.length - 1)) / DIFF_ORDER.length;
    ctx.save();
    for (let i = 0; i < DIFF_ORDER.length; i++) {
      const k = DIFF_ORDER[i];
      const cfg = DIFFICULTIES[k];
      const active = k === curKey;
      const sx = x + i * (sw + gap);
      rr(ctx, sx, y, sw, h, h * 0.45);
      ctx.fillStyle = active ? 'rgba(20,34,58,0.96)' : 'rgba(10,14,26,0.78)';
      if (active) {
        ctx.shadowColor = cfg.color;
        ctx.shadowBlur = 10;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = active ? 1.8 : 1;
      ctx.strokeStyle = active ? cfg.color : 'rgba(126,147,181,0.32)';
      ctx.stroke();

      const label = cfg.coreMul > 1 ? `${t(cfg.label)} ×${cfg.coreMul}` : t(cfg.label);
      let f = clamp(h * 0.46, 9, 15);
      ctx.font = `800 ${f}px ${FONT}`;
      while (f > 7.5 && ctx.measureText(label).width > sw - 10) {
        f -= 0.5;
        ctx.font = `800 ${f}px ${FONT}`;
      }
      glowText(ctx, label, sx + sw * 0.5, y + h * 0.5, `800 ${f}px ${FONT}`, active ? cfg.color : C.dim, 'center', active ? 6 : 0);
      this.taps.push({ x: sx, y, w: sw, h, id: `diff_${k}` });
    }
    ctx.restore();
  }

  _bossRushButton(x, y, w, h) {
    const ctx = this.ctx;
    ctx.save();
    rr(ctx, x, y, w, h, h / 2);
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(72,14,42,0.94)');
    g.addColorStop(1, 'rgba(36,8,28,0.94)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,79,176,0.82)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const label = t('BOSS 挑战');
    let f = clamp(h * 0.42, 9.5, 18);
    ctx.font = `800 ${f}px ${FONT}`;
    while (f > 8 && ctx.measureText(label).width > w - 12) {
      f -= 0.5;
      ctx.font = `800 ${f}px ${FONT}`;
    }
    glowText(ctx, label, x + w / 2, y + h / 2, `800 ${f}px ${FONT}`, '#FF8AC8', 'center', 6);
    ctx.restore();
    this.taps.push({ x, y, w, h, id: 'start_bossrush' });
  }

  /** 主标题：白→淡青渐变 + 双层青光 + 品红下划线 */
  _titleBlock(cx, cy, size, align = 'center', maxW = 0) {
    const ctx = this.ctx;
    const title = t(META.title);
    ctx.save();
    let f = size;
    ctx.font = `900 ${f}px ${FONT}`;
    if (maxW > 0) {
      while (f > 18 && ctx.measureText(title).width > maxW) {
        f -= 1;
        ctx.font = `900 ${f}px ${FONT}`;
      }
    }
    ctx.textBaseline = 'middle';
    ctx.textAlign = align;
    const x = align === 'center' ? cx : cx;
    const grad = ctx.createLinearGradient(0, cy - f * 0.62, 0, cy + f * 0.62);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.66, '#F4FCFF');
    grad.addColorStop(1, '#AFEFFF');
    ctx.shadowColor = 'rgba(77,226,255,0.95)';
    ctx.shadowBlur = f * 0.40;
    ctx.fillStyle = grad;
    ctx.fillText(title, x, cy);
    ctx.shadowBlur = f * 0.14;
    ctx.fillText(title, x, cy);
    ctx.shadowBlur = 0;

    // 品红细下划线（宽度跟随文字）
    const tw = ctx.measureText(title).width;
    const lx = align === 'center' ? x - tw / 2 : x;
    const lg = ctx.createLinearGradient(lx, 0, lx + tw, 0);
    lg.addColorStop(0, 'rgba(255,79,176,0)');
    lg.addColorStop(0.5, 'rgba(255,79,176,0.85)');
    lg.addColorStop(1, 'rgba(255,79,176,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(lx, cy + f * 0.58, tw, Math.max(1.5, f * 0.032));
    ctx.restore();
  }

  /** 一排小胶囊提示 */
  _chipRow(cx, cy, maxW, font, labels) {
    const ctx = this.ctx;
    const h = font * 2.3;
    const pad = font * 1.15;
    const gap = font * 0.9;
    ctx.save();
    ctx.font = `700 ${font}px ${FONT}`;
    const ws = labels.map((l) => ctx.measureText(t(l)).width + pad * 2);
    const total = ws.reduce((a, b) => a + b, 0) + gap * (labels.length - 1);
    const scale = total > maxW ? maxW / total : 1;
    let x = cx - (total * scale) / 2;
    labels.forEach((l, i) => {
      const w = ws[i] * scale;
      rr(ctx, x, cy - h / 2, w, h, h / 2);
      ctx.fillStyle = 'rgba(10,16,32,0.62)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(77,226,255,0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();
      glowText(ctx, l, x + w / 2, cy, `700 ${font * scale}px ${FONT}`, 'rgba(212,234,255,0.94)', 'center');
      x += w + gap * scale;
    });
    ctx.restore();
  }

  _ctaButton(x, y, w, h, game) {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin((game ? game.time : 0) * 3);
    ctx.save();
    // 外发光
    rr(ctx, x, y, w, h, h / 2);
    const halo = ctx.createLinearGradient(x, y, x + w, y + h);
    halo.addColorStop(0, `rgba(77,226,255,${(0.17 + pulse * 0.10).toFixed(3)})`);
    halo.addColorStop(1, `rgba(255,79,176,${(0.15 + pulse * 0.08).toFixed(3)})`);
    ctx.shadowColor = 'rgba(77,226,255,0.75)';
    ctx.shadowBlur = 14 + pulse * 14;
    ctx.fillStyle = halo;
    ctx.fill();
    ctx.shadowBlur = 0;

    // 主体渐变
    const g = ctx.createLinearGradient(x, y, x + w * 0.72, y + h);
    g.addColorStop(0, 'rgba(36,124,186,0.58)');
    g.addColorStop(0.52, 'rgba(28,84,152,0.42)');
    g.addColorStop(1, 'rgba(108,38,132,0.30)');
    ctx.fillStyle = g;
    ctx.fill();

    // 顶部高光
    const hl = ctx.createLinearGradient(0, y, 0, y + h * 0.52);
    hl.addColorStop(0, 'rgba(255,255,255,0.28)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    rr(ctx, x + 2, y + 2, w - 4, h * 0.5, h * 0.25);
    ctx.fillStyle = hl;
    ctx.fill();

    // 双描边
    rr(ctx, x, y, w, h, h / 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#7BE9FF';
    ctx.stroke();
    rr(ctx, x + 3, y + 3, w - 6, h - 6, (h - 6) / 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.stroke();

    const f = clamp(h * 0.52, 20, 38);
    spaced(ctx, '开始割草', x + w / 2, y + h / 2 + 1, `900 ${f}px ${FONT}`, '#FFFFFF', f * 0.22, 'center', 14);
    ctx.restore();
    this.taps.push({ x, y, w, h, id: 'start' });
  }

  _shopButton(x, y, w, h, cores) {
    const ctx = this.ctx;
    ctx.save();
    rr(ctx, x, y, w, h, h / 2);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(30,24,14,0.94)');
    g.addColorStop(1, 'rgba(14,11,7,0.94)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,74,0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const label = t('强化 · 晶核 ') + cores;
    let f = clamp(h * 0.42, 9.5, 19);
    ctx.font = `800 ${f}px ${FONT}`;
    while (f > 7.5 && ctx.measureText(label).width > w - 16) {
      f -= 0.5;
      ctx.font = `800 ${f}px ${FONT}`;
    }
    spaced(ctx, label, x + w / 2, y + h / 2, `800 ${f}px ${FONT}`, 'rgba(255,224,140,0.96)', f * 0.04, 'center', 6);
    ctx.restore();
    this.taps.push({ x, y, w, h, id: 'shop' });
  }

  _dailyMetrics(opt = {}) {
    if (opt.land) {
      return { headH: 20, rowH: 16, padY: 5, padX: 10, headF: 10.5, rowF: 9.6, claimW: 52, claimH: 13, claimF: 8, radius: 10, bar: false };
    }
    const ds = opt.ds || 1;
    if (opt.lite) {
      return {
        headH: 24 * ds, rowH: 21 * ds, padY: 6 * ds, padX: 12 * ds,
        headF: 12 * ds, rowF: 11 * ds,
        claimW: 72 * ds, claimH: 19 * ds, claimF: 10 * ds,
        radius: 13 * ds, bar: false,
      };
    }
    return {
      headH: 26 * ds, rowH: 25 * ds, padY: 8 * ds, padX: 12 * ds,
      headF: 12.5 * ds, rowF: 12 * ds,
      claimW: 78 * ds, claimH: 21 * ds, claimF: 10.5 * ds,
      radius: 15 * ds, bar: true,
    };
  }

  _dailyHeight(game, opt = {}) {
    const tasks = game.meta.ensureDaily();
    const mt = this._dailyMetrics(opt);
    return mt.headH + mt.rowH * tasks.tasks.length + mt.padY;
  }

  _drawDailyCard(game, x, y, w, opt = {}) {
    const ctx = this.ctx;
    const mt = this._dailyMetrics(opt);
    const daily = game.meta.ensureDaily();
    const h = mt.headH + mt.rowH * daily.tasks.length + mt.padY;

    rr(ctx, x, y, w, h, mt.radius);
    const bg = ctx.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, 'rgba(18,25,47,0.94)');
    bg.addColorStop(1, 'rgba(9,13,27,0.94)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(77,226,255,0.26)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 标题行：小方块 + 每日任务 + 每日刷新
    ctx.fillStyle = 'rgba(77,226,255,0.9)';
    ctx.fillRect(x + mt.padX, y + mt.headH / 2 - mt.headF * 0.32, mt.headF * 0.28, mt.headF * 0.64);
    glowText(ctx, '每日任务', x + mt.padX + mt.headF * 0.62, y + mt.headH / 2, `800 ${mt.headF}px ${FONT}`, C.cyan, 'left', 4);
    glowText(ctx, '每日刷新', x + w - mt.padX, y + mt.headH / 2, `500 ${mt.headF * 0.82}px ${FONT}`, 'rgba(126,147,181,0.9)', 'right');
    ctx.fillStyle = 'rgba(77,226,255,0.14)';
    ctx.fillRect(x + mt.padX, y + mt.headH - 1, w - mt.padX * 2, 1);

    daily.tasks.forEach((tk, i) => {
      const def = taskDef(tk.id);
      if (!def) return;
      const ry = y + mt.headH + i * mt.rowH;
      const cur = Math.min(tk.prog, tk.goal);
      const ratio = tk.goal > 0 ? cur / tk.goal : 0;
      const textY = ry + mt.rowH / 2 - (mt.bar ? 2.5 : 0);

      if (mt.bar) {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(x + mt.padX, ry + mt.rowH - 4, w - mt.padX * 2, 2);
        ctx.fillStyle = tk.done ? 'rgba(255,210,74,0.50)' : 'rgba(77,226,255,0.42)';
        ctx.fillRect(x + mt.padX, ry + mt.rowH - 4, (w - mt.padX * 2) * ratio, 2);
      }

      const label = `${t(def.label)} ${cur}/${tk.goal}${def.unit ? t(def.unit) : ''}`;
      glowText(ctx, label, x + mt.padX, textY, `600 ${mt.rowF}px ${FONT}`, tk.claimed ? 'rgba(126,147,181,0.82)' : C.text, 'left');

      if (tk.claimed) {
        glowText(ctx, '已领取', x + w - mt.padX, textY, `600 ${mt.rowF * 0.9}px ${FONT}`, 'rgba(126,147,181,0.86)', 'right');
      } else if (tk.done) {
        const bx = x + w - mt.padX - mt.claimW;
        const by = ry + (mt.rowH - mt.claimH) / 2 - (mt.bar ? 2 : 0);
        rr(ctx, bx, by, mt.claimW, mt.claimH, mt.claimH / 2);
        const cg = ctx.createLinearGradient(bx, by, bx + mt.claimW, by + mt.claimH);
        cg.addColorStop(0, 'rgba(255,210,74,0.34)');
        cg.addColorStop(1, 'rgba(255,140,60,0.32)');
        ctx.fillStyle = cg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,210,74,0.82)';
        ctx.lineWidth = 1;
        ctx.stroke();
        glowText(ctx, t('领取') + ' +' + DAILY_REWARD, bx + mt.claimW / 2, by + mt.claimH / 2, `800 ${mt.claimF}px ${FONT}`, C.gold, 'center');
        this.taps.push({ x: bx, y: by, w: mt.claimW, h: mt.claimH, id: `claim${i}` });
      }
    });
    return h;
  }

  // ---------------- 强化（永久成长）----------------
  drawShop(game) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    const land = this.land;
    ctx.fillStyle = 'rgba(3,6,14,0.90)';
    ctx.fillRect(0, 0, W, H);

    glowText(ctx, '永久强化', W / 2, H * (land ? 0.08 : 0.055), `900 ${clamp(H * 0.044, 18, 38)}px ${FONT}`, C.cyan, 'center', 20);
    glowText(ctx, t('晶核') + ' ' + game.meta.cores, W / 2, H * (land ? 0.165 : 0.11), `800 ${clamp(H * 0.032, 13, 25)}px ${FONT}`, C.gold, 'center', 10);

    const cols = land ? 3 : 2;
    const rows = Math.ceil(UP_DEFS.length / cols);
    const gap = land ? 10 : 14;
    const x0 = 40;
    const cardW = (W - 80 - gap * (cols - 1)) / cols;
    const top = H * (land ? 0.22 : 0.155);
    const dailyOpt = land ? { land: true } : { lite: true, ds: clamp(H / 1280, 0.85, 1.15) };
    const dailyH = this._dailyHeight(game, dailyOpt);
    const bh = clamp(H * (land ? 0.105 : 0.056), 28, 58);
    const by = H - bh - (land ? 14 : 24);
    const dailyY = by - dailyH - (land ? 10 : 16);
    const bottom = dailyY - (land ? 10 : 16);
    const cardH = Math.min(land ? 76 : 210, Math.max(52, (bottom - top - gap * (rows - 1)) / rows));

    UP_DEFS.forEach((def, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = x0 + col * (cardW + gap);
      const y = top + row * (cardH + gap);
      const lv = game.meta.lv(def.key);
      const cost = game.meta.cost(def.key);
      const maxed = cost === null;
      const can = !maxed && game.meta.cores >= cost;
      ctx.save();
      if (!maxed && !can) ctx.globalAlpha = 0.45;
      this.drawUpCard(game, def, x, y, cardW, cardH, lv, cost, maxed, land);
      ctx.restore();
      this.taps.push({ x, y, w: cardW, h: cardH, id: `buy${i}` });
    });

    // 每日任务卡片：在强化商店内直接查看进度与一键领奖
    this._drawDailyCard(game, x0, dailyY, W - 80, dailyOpt);

    const fromResult = game._shopReturn === 'dead' || game._shopReturn === 'win';
    if (fromResult) {
      const totalW = land ? W * 0.62 : Math.min(540, W - 80);
      const halfW = (totalW - 14) * 0.5;
      const sx = (W - totalW) * 0.5;
      this.button(sx, by, halfW, bh, '返回', C.dim, 'back', false, true);
      this.button(sx + halfW + 14, by, halfW, bh, '再来一局', C.cyan, 'restart', true, true);
    } else {
      const bw = land ? W * 0.40 : Math.min(380, W * 0.8);
      this.button(W / 2 - bw / 2, by, bw, bh, '返回', C.cyan, 'back', false, true);
    }
  }

  drawUpCard(game, def, x, y, w, h, lv, cost, maxed, land) {
    const ctx = this.ctx;
    const pad = land ? 10 : 18;
    rr(ctx, x, y, w, h, land ? 10 : 16);
    ctx.fillStyle = 'rgba(16,24,44,0.95)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = maxed ? C.gold : def.color;
    ctx.stroke();

    if (land) {
      const iconSz = 22;
      const ix = x + pad, iy = y + 7;
      rr(ctx, ix, iy, iconSz, iconSz, 6);
      ctx.fillStyle = 'rgba(8,14,28,0.92)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = def.color;
      ctx.stroke();
      drawIcon(ctx, def.key, ix + iconSz / 2, iy + iconSz / 2, iconSz * 0.34, def.color);

      const fName = 10.5;
      const fDesc = 8.8;
      const fCost = 10;
      glowText(ctx, def.name, ix + iconSz + 6, iy + iconSz * 0.5, `900 ${fName}px ${FONT}`, C.text, 'left');
      glowText(ctx, `Lv ${lv}/${game.meta.maxLv()}`, x + w - pad, iy + iconSz * 0.5, `700 ${fName * 0.88}px ${FONT}`, def.color, 'right');

      wrapText(ctx, def.desc, x + pad, y + 36, w - pad * 2, 10.5, `500 ${fDesc}px ${FONT}`, C.dim, 'left');
      if (lv > 0) {
        glowText(ctx, t('当前') + ' +' + def.nowText(game.meta), x + w - pad, y + h - 9, `700 ${fDesc}px ${FONT}`, def.color, 'right');
      }
      if (maxed) {
        glowText(ctx, '已满级', x + pad, y + h - 9, `800 ${fCost}px ${FONT}`, C.gold, 'left');
      } else {
        glowText(ctx, t('晶核') + ' ' + cost, x + pad, y + h - 9, `800 ${fCost}px ${FONT}`, C.gold, 'left');
      }
    } else {
      const iconSz = 40;
      const ix = x + pad, iy = y + 14;
      rr(ctx, ix, iy, iconSz, iconSz, 11);
      ctx.fillStyle = 'rgba(8,14,28,0.92)';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = def.color;
      ctx.shadowColor = def.color;
      ctx.shadowBlur = 9;
      ctx.stroke();
      ctx.shadowBlur = 0;
      drawIcon(ctx, def.key, ix + iconSz / 2, iy + iconSz / 2, iconSz * 0.34, def.color);

      const tx = ix + iconSz + 12;
      const fName = 20;
      const fDesc = 17;
      const fCost = 20;
      glowText(ctx, def.name, tx, iy + 13, `900 ${fName}px ${FONT}`, C.text, 'left');

      // 等级小圆点 + Lv x/5
      for (let i = 0; i < game.meta.maxLv(); i++) {
        ctx.beginPath();
        ctx.arc(tx + 5 + i * 14, iy + 34, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = i < lv ? def.color : 'rgba(255,255,255,0.15)';
        ctx.fill();
      }
      glowText(ctx, `Lv ${lv}/${game.meta.maxLv()}`, x + w - pad, iy + 34, `700 15px ${FONT}`, def.color, 'right');

      wrapText(ctx, def.desc, x + pad, y + 78, w - pad * 2, 23, `500 ${fDesc}px ${FONT}`, C.dim, 'left');
      if (lv > 0) {
        glowText(ctx, t('当前') + ' +' + def.nowText(game.meta), x + pad, y + h - 54, `700 ${fDesc}px ${FONT}`, def.color, 'left');
      }
      if (maxed) {
        glowText(ctx, '已满级', x + pad, y + h - 24, `800 ${fCost}px ${FONT}`, C.gold, 'left');
      } else {
        glowText(ctx, t('晶核') + ' ' + cost, x + pad, y + h - 24, `800 ${fCost}px ${FONT}`, C.gold, 'left');
      }
    }
  }

  // ---------------- 结算 ----------------
  drawDead(game) { this.drawResult(game, false); }
  drawWin(game) { this.drawResult(game, true); }

  drawResult(game, win) {
    const ctx = this.ctx;
    const W = this.LW, H = this.LH;
    const land = this.land;
    const isRush = game.mode === 'bossrush';
    const diff = DIFFICULTIES[game.difficulty] || DIFFICULTIES.normal;
    ctx.fillStyle = 'rgba(3,6,14,0.90)';
    ctx.fillRect(0, 0, W, H);

    const titleColor = win ? C.gold : C.magenta;
    const tcx = land ? W * 0.265 : W / 2;
    glowText(ctx, isRush ? 'BOSS RUSH' : (win ? 'SURVIVED' : 'YOU DIED'), tcx, H * (land ? 0.065 : 0.055), `900 ${clamp(H * 0.026, 11, 20)}px ${FONT}`, C.dim, 'center', 10);
    glowText(ctx, isRush ? (win ? 'BOSS 挑战通关' : '挑战失败') : (win ? '通 关' : '被 围 剿'), tcx, H * (land ? 0.13 : 0.105), `900 ${clamp(H * 0.062, 22, 54)}px ${FONT}`, win ? titleColor : '#FF6B8A', 'center', 34);

    const px = land ? 36 : 60;
    const pw = land ? W * 0.43 : W - 120;
    const py = H * (land ? 0.195 : 0.155);
    const ph = H * (land ? 0.345 : 0.215);
    rr(ctx, px, py, pw, ph, 16);
    ctx.fillStyle = 'rgba(14,20,38,0.9)';
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.stroke();

    const bestRush = (game.best && game.best.bossRush && game.best.bossRush[game.difficulty]) || 0;
    const rows = isRush ? [
      ['通关时间', fmtTime(game.stats.time) + (game.newRecord ? '  ' + t('新纪录！') : ''), game.newRecord ? C.gold : C.text],
      ['最佳纪录', bestRush > 0 ? fmtTime(bestRush) : '--:--', C.text],
      ['击败 BOSS', `${game.runBosses}/${BOSS_RUSH.waves.length}`, C.text],
      ['难度', t(diff.label), diff.color],
    ] : [
      ['存活时间', fmtTime(game.stats.time), C.text],
      ['击杀数', fmtNum(game.stats.kills), C.text],
      ['等级', String(game.level), C.text],
      ['最高连击', String(game.stats.maxCombo), C.text],
    ];
    const rowGap = ph / 4.3;
    for (let i = 0; i < rows.length; i++) {
      const y = py + ph * 0.16 + i * rowGap;
      glowText(ctx, rows[i][0], px + 22, y, `600 ${clamp(H * 0.025, 11, 20)}px ${FONT}`, C.dim, 'left');
      glowText(ctx, rows[i][1], px + pw - 22, y, `900 ${clamp(H * 0.032, 12, 26)}px ${FONT}`, rows[i][2], 'right');
    }

    // 晶核奖励（本局）
    const aw = game.runAward;
    let awardBottom = py + ph + (land ? 12 : 18);
    if (aw) {
      const ax = land ? px + pw / 2 : W / 2;
      const y1 = py + ph + (land ? 18 : 28);
      const p = aw.parts;
      const mulTag = (p && p.mul > 1) ? ` (×${p.mul})` : '';
      glowText(ctx, '+' + aw.total + ' ' + t('晶核') + mulTag, ax, y1, `900 ${clamp(H * 0.032, 14, 30)}px ${FONT}`, C.gold, 'center', 14);
      const line = `${t('击杀')} +${p.kills}   ${t('存活')} +${p.secs}   ${t('BOSS')} +${p.boss}   ${t('通关')} +${p.win}`;
      glowText(ctx, line, ax, y1 + (land ? 15 : 26), `500 ${clamp(H * 0.020, 9, 15)}px ${FONT}`, C.dim, 'center');
      awardBottom = y1 + (land ? 28 : 44);
    }

    // 每日任务卡片：结算页直接可见进度与一键领取（恢复留存闭环）
    const dailyOpt = land ? { land: true } : { lite: true, ds: clamp(H / 1280, 0.80, 1.10) };
    const dailyH = this._dailyHeight(game, dailyOpt);
    const dailyY = land ? Math.min(H - dailyH - 14, awardBottom + 6) : awardBottom + 6;
    this._drawDailyCard(game, px, dailyY, pw, dailyOpt);

    // 按钮区（竖屏放在每日任务下方；横屏右列堆叠）
    const bw = land ? W * 0.44 : W - 120;
    const bx = land ? W * 0.515 : 60;
    const bh = land ? clamp(H * 0.102, 26, 40) : clamp(H * 0.048, 44, 56);
    const gap = land ? 6 : 9;
    const build = this.buildText(game);
    let by = land ? H * 0.12 : dailyY + dailyH + (build ? 44 : 20);
    if (!land && build) {
      glowText(ctx, build, W / 2, dailyY + dailyH + 22, `500 ${clamp(H * 0.021, 11, 18)}px ${FONT}`, C.cyanDim);
    }

    const adsOn = Platform.adsAvailable();
    if (win) {
      if (isRush) {
        this.button(bx, by, bw, bh, '再来一局', C.gold, 'restart', true);
      } else {
        this.button(bx, by, bw, bh, '继续无尽模式', C.gold, 'endless', true);
        by += bh + gap;
        this.button(bx, by, bw, bh, '再来一局', C.cyan, 'restart', false);
      }
      by += bh + gap;
    } else {
      const canRevive = adsOn && game.reviveLeft > 0;
      if (canRevive) {
        this.button(bx, by, bw, bh, '看广告复活', C.magenta, 'revive', true);
        by += bh + gap;
      }
      this.button(bx, by, bw, bh, '重新开始', C.cyan, 'restart', !canRevive);
      by += bh + gap;
    }
    if (adsOn && aw && aw.total > 0) {
      const dblH = Math.round(bh * 0.82);
      if (game.runDoubled || aw.total - (game.runDoubledAmt || 0) <= 0) {
        this.button(bx, by, bw, dblH, '晶核已翻倍', 'rgba(255,210,74,0.5)', 'doubled', false, true);
      } else {
        this.button(bx, by, bw, dblH, '看广告 晶核翻倍', 'rgba(255,210,74,0.9)', 'double', false, true);
      }
      by += dblH + gap;
    }
    const shH = land ? clamp(H * 0.088, 24, 36) : clamp(H * 0.044, 40, 50);
    const halfW = (bw - 10) * 0.5;
    const canUp = game.meta.affordableCount();
    const shopLabel = canUp > 0
      ? `${t('强化商店')} (${game.meta.cores}) ★`
      : `${t('强化商店')} (${game.meta.cores})`;
    this.button(bx, by, halfW, shH, shopLabel, canUp > 0 ? C.gold : 'rgba(185,140,255,0.9)', 'shop', canUp > 0, true);
    this.button(bx + halfW + 10, by, halfW, shH, '分享战绩', 'rgba(255,210,74,0.8)', 'share', false, true);
    by += shH + gap;

    const subH = Math.round(shH * 0.84);
    this.button(bx, by, halfW, subH, t('难度：') + t(diff.label), diff.color, 'diff_cycle', false, true);
    this.button(bx + halfW + 10, by, halfW, subH, isRush ? '标准模式' : 'BOSS 挑战', isRush ? C.cyan : '#FF8AC8', isRush ? 'start_standard' : 'start_bossrush', false, true);

    if (land && build) {
      wrapText(ctx, build, bx + bw / 2, by + subH + 14, bw, clamp(H * 0.026, 10, 18), `500 ${clamp(H * 0.021, 9.5, 16)}px ${FONT}`, C.cyanDim, 'center');
    }
    if (adsOn && !win && game.reviveLeft <= 0) {
      glowText(ctx, '（本局复活机会已用完）', land ? bx + bw / 2 : W / 2, H * 0.965, `500 ${clamp(H * 0.020, 10, 15)}px ${FONT}`, C.dim);
    }
  }

  button(x, y, w, h, label, color, id, primary, small) {
    const ctx = this.ctx;
    ctx.save();
    rr(ctx, x, y, w, h, h / 2);
    if (primary) {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(255,79,176,0.35)');
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.55;
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = 'rgba(20,28,48,0.9)';
      ctx.fill();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
    const txt = t(label);
    let f = small ? h * 0.34 : h * 0.36;
    ctx.font = `900 ${f}px ${FONT}`;
    while (f > 7 && ctx.measureText(txt).width > w - 14) {
      f -= 0.5;
      ctx.font = `900 ${f}px ${FONT}`;
    }
    glowText(ctx, txt, x + w / 2, y + h / 2, `900 ${f}px ${FONT}`, C.text, 'center', primary ? 16 : 0);
    ctx.restore();
    this.taps.push({ x, y, w, h, id });
  }

  buildText(game) {
    const p = game.player;
    const parts = [];
    for (const k in p.wp) {
      if (p.wp[k] > 0) {
        const info = WEAPON_INFO[k];
        parts.push(`${p.evolved[k] ? t(info.evo) : t(info.name)} Lv${p.wp[k]}`);
      }
    }
    return parts.join('  ·  ');
  }
}