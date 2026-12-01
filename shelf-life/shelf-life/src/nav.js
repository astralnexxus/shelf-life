import { ROOM, DOOR, OBSTACLES } from './store.js';

// coarse walk grid used by customers (pathing) and players (wall collision)
const X0 = -12, X1 = 12, Z0 = -4.2, Z1 = 7.4;

export class Grid {
  constructor(radius, cell = 0.2) {
    this.r = radius;
    this.cell = cell;
    this.cols = Math.ceil((X1 - X0) / cell);
    this.rows = Math.ceil((Z1 - Z0) / cell);
    this.block = new Uint8Array(this.cols * this.rows);
  }

  rebuild(extraObstacles) {
    const r = this.r;
    this.block.fill(1);
    // walkable areas: inside the shop + the sidewalk out front
    this.mark(ROOM.x0 + r, ROOM.z0 + r, ROOM.x1 - r, ROOM.z1 - r, 0);
    this.mark(X0 + 0.3, ROOM.z1 + 0.15 + r, X1 - 0.3, 7.2, 0);
    this.mark(DOOR.x0 + r, ROOM.z1 - r - 0.1, DOOR.x1 - r, ROOM.z1 + 0.4 + r, 0);
    for (const o of [...OBSTACLES, ...extraObstacles]) this.mark(o.x0 - r, o.z0 - r, o.x1 + r, o.z1 + r, 1);
  }

  mark(x0, z0, x1, z1, v) {
    const c0 = Math.max(0, Math.floor((x0 - X0) / this.cell));
    const c1 = Math.min(this.cols - 1, Math.floor((x1 - X0) / this.cell));
    const r0 = Math.max(0, Math.floor((z0 - Z0) / this.cell));
    const r1 = Math.min(this.rows - 1, Math.floor((z1 - Z0) / this.cell));
    for (let j = r0; j <= r1; j++) {
      for (let i = c0; i <= c1; i++) {
        const cx = X0 + (i + 0.5) * this.cell, cz = Z0 + (j + 0.5) * this.cell;
        if (cx >= x0 && cx <= x1 && cz >= z0 && cz <= z1) this.block[j * this.cols + i] = v;
      }
    }
  }

  idx(x, z) {
    const i = Math.floor((x - X0) / this.cell), j = Math.floor((z - Z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return -1;
    return j * this.cols + i;
  }

  open(x, z) {
    const k = this.idx(x, z);
    return k >= 0 && this.block[k] === 0;
  }

  center(k) {
    return [X0 + ((k % this.cols) + 0.5) * this.cell, Z0 + (Math.floor(k / this.cols) + 0.5) * this.cell];
  }

  nearestOpen(x, z) {
    const start = this.idx(x, z);
    if (start < 0) return -1;
    if (this.block[start] === 0) return start;
    const seen = new Uint8Array(this.block.length);
    const q = [start];
    seen[start] = 1;
    while (q.length) {
      const k = q.shift();
      if (this.block[k] === 0) return k;
      const i = k % this.cols, j = Math.floor(k / this.cols);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= this.cols || nj >= this.rows) continue;
        const nk = nj * this.cols + ni;
        if (!seen[nk]) { seen[nk] = 1; q.push(nk); }
      }
    }
    return -1;
  }

  // straight line check, samples a few times per cell
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(d / (this.cell * 0.4));
    for (let s = 1; s < n; s++) {
      const t = s / n;
      if (!this.open(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  path(ax, az, bx, bz) {
    const s = this.nearestOpen(ax, az);
    const e = this.nearestOpen(bx, bz);
    if (s < 0 || e < 0) return null;
    if (s === e) return [[bx, bz]];
    const { cols, block } = this;
    const N = block.length;
    const g = new Float32Array(N).fill(Infinity);
    const from = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap = new MinHeap();
    const [ex, ez] = [e % cols, Math.floor(e / cols)];
    const h = (k) => {
      const dx = Math.abs((k % cols) - ex), dz = Math.abs(Math.floor(k / cols) - ez);
      return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    g[s] = 0;
    heap.push(s, h(s));
    let found = false;
    while (heap.size) {
      const k = heap.pop();
      if (k === e) { found = true; break; }
      if (closed[k]) continue;
      closed[k] = 1;
      const i = k % cols, j = Math.floor(k / cols);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di, nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= cols || nj >= this.rows) continue;
          const nk = nj * cols + ni;
          if (block[nk] || closed[nk]) continue;
          // no corner cutting
          if (di && dj && (block[j * cols + ni] || block[nj * cols + i])) continue;
          const ng = g[k] + (di && dj ? Math.SQRT2 : 1);
          if (ng < g[nk]) {
            g[nk] = ng;
            from[nk] = k;
            heap.push(nk, ng + h(nk));
          }
        }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let k = e; k !== -1; k = from[k]) cells.push(k);
    cells.reverse();
    const pts = cells.map((k) => this.center(k));
    pts[pts.length - 1] = this.open(bx, bz) ? [bx, bz] : pts[pts.length - 1];
    // string pull
    const out = [];
    let cur = [ax, az];
    let i = 0;
    while (i < pts.length) {
      let far = i;
      for (let k = pts.length - 1; k > i; k--) {
        if (this.clear(cur[0], cur[1], pts[k][0], pts[k][1])) { far = k; break; }
      }
      out.push(pts[far]);
      cur = pts[far];
      i = far + 1;
    }
    return out;
  }
}

class MinHeap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(key, pri) {
    const { k, p } = this;
    k.push(key); p.push(pri);
    let i = k.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (p[par] <= p[i]) break;
      [k[par], k[i]] = [k[i], k[par]];
      [p[par], p[i]] = [p[i], p[par]];
      i = par;
    }
  }
  pop() {
    const { k, p } = this;
    const top = k[0];
    const lk = k.pop(), lp = p.pop();
    if (k.length) {
      k[0] = lk; p[0] = lp;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < k.length && p[l] < p[m]) m = l;
        if (r < k.length && p[r] < p[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [p[m], p[i]] = [p[i], p[m]];
        i = m;
      }
    }
    return top;
  }
}
