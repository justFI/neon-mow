export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

export function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function fmtNum(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  return `${Math.round(n)}`;
}

/**
 * 均匀网格空间索引。割草游戏同屏实体多，用 O(1) 邻域查询代替 O(n^2)。
 * 实体需带 x / z 字段。
 */
export class Grid {
  constructor(cell = 2.5) {
    this.cell = cell;
    this.map = new Map();
    this._out = [];
  }

  clear() {
    this.map.clear();
  }

  _key(x, z) {
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    return cx * 65536 + (cz + 32768);
  }

  add(o) {
    const k = this._key(o.x, o.z);
    let arr = this.map.get(k);
    if (!arr) {
      arr = [];
      this.map.set(k, arr);
    }
    arr.push(o);
  }

  rebuild(list) {
    this.map.clear();
    for (let i = 0; i < list.length; i++) {
      if (list[i].alive) this.add(list[i]);
    }
  }

  /** 返回半径 r 内（按格子粗筛）的候选实体数组，结果复用同一数组，勿跨帧持有 */
  query(x, z, r) {
    const out = this._out;
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c);
    const z1 = Math.floor((z + r) / c);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = this.map.get(cx * 65536 + (cz + 32768));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) out.push(arr[i]);
      }
    }
    return out;
  }
}

/** 轻量对象池 */
export class Pool {
  constructor(factory, size) {
    this.items = new Array(size);
    for (let i = 0; i < size; i++) {
      this.items[i] = factory();
      this.items[i]._pooled = true;
    }
    this.head = 0;
    this.size = size;
  }

  next() {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      const idx = (this.head + i) % n;
      const it = this.items[idx];
      if (!it.active) {
        this.head = (idx + 1) % n;
        return it;
      }
    }
    // 全部占用则强制复用最老的一个
    const it = this.items[this.head];
    this.head = (this.head + 1) % n;
    return it;
  }
}
