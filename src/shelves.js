import * as THREE from 'three';
import { PRODUCTS, capacity } from './config.js';
import { SHELF_SPOTS } from './store.js';
import { part, merge, canvasTex, hex, FONT, money, remapUV } from './util.js';

export const UNIT_W = 1.8;
export const UNIT_D = 0.45;
export const LEVEL_Y = [0.4, 0.88, 1.36];
const COL_X = [-0.43, 0.43];
// section volume in section space (origin = middle of the board, front edge at +z)
const VMIN = new THREE.Vector3(-0.42, 0, -0.2);
const VMAX = new THREE.Vector3(0.42, 0.45, 0.24);
const TAG_W = 128, TAG_H = 48;

const Y = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();

function rayBox(o, d, mn, mx) {
  let t0 = 0, t1 = Infinity;
  for (const a of ['x', 'y', 'z']) {
    const inv = 1 / d[a];
    let tn = (mn[a] - o[a]) * inv;
    let tf = (mx[a] - o[a]) * inv;
    if (tn > tf) { const t = tn; tn = tf; tf = t; }
    if (tn > t0) t0 = tn;
    if (tf < t1) t1 = tf;
    if (t0 > t1) return null;
  }
  return t0;
}

function unitParts() {
  const g = [];
  const s = (c, x0, y0, z0, x1, y1, z1) =>
    g.push(part(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), c, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  const W = UNIT_W / 2, D = UNIT_D / 2;
  s(0xe9e6df, -W + 0.03, 0, -D, W - 0.03, 0.375, D - 0.01);
  s(0x2b2f36, -W + 0.01, 0, D - 0.03, W - 0.01, 0.08, D - 0.005);
  s(0xf5f3ee, -W + 0.03, 0.375, -D, W - 0.03, 1.88, -D + 0.03);
  s(0x2f8f83, -W, 0, -D, -W + 0.03, 1.92, D + 0.01);
  s(0x2f8f83, W - 0.03, 0, -D, W, 1.92, D + 0.01);
  s(0xd9d5cc, -0.01, 0.375, -D + 0.03, 0.01, 1.88, D - 0.02);
  for (const y of LEVEL_Y) {
    s(0xffffff, -W + 0.03, y - 0.025, -D + 0.03, W - 0.03, y, D);
    s(0x9aa1a8, -W + 0.03, y - 0.05, D - 0.004, W - 0.03, y, D + 0.008);
  }
  s(0x2f8f83, -W - 0.006, 1.88, -D - 0.006, W + 0.006, 1.94, D + 0.02);
  return g;
}

// where item k of product p sits inside a section
export function slotLocal(p, k, out) {
  const prod = PRODUCTS[p];
  const [cols, rows] = prod.fit;
  const [w, h, d] = prod.dim;
  const per = cols * rows;
  const layer = Math.floor(k / per);
  const r = k % per;
  const row = Math.floor(r / cols);
  const col = r % cols;
  const x = -0.4 + (col + 0.5) * (0.8 / cols);
  const zf = 0.205 - d / 2, zb = -0.18 + d / 2;
  const z = rows > 1 ? zf - row * ((zf - zb) / (rows - 1)) : zf;
  out.set(x, layer * (h + 0.002), z);
  return out;
}

export class Shelves {
  constructor(scene, productMat, productGeos) {
    this.scene = scene;
    this.mat = productMat;
    this.geos = productGeos;
    this.units = 0;
    this.sections = [];
    this.surfaces = [];
    this.obstacles = [];
    this.frame = null;
    this.inst = [];
    this.stockKey = '';
    this.tags = canvasTex(1024, 1024);
    this.tags.tex.anisotropy = 4;
    this.tagMesh = null;
    this.tagKeys = [];
    this.hl = [0, 1].map(() => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(VMAX.x - VMIN.x, VMAX.y - VMIN.y, VMAX.z - VMIN.z),
        new THREE.MeshBasicMaterial({ color: 0x44ff88, transparent: true, opacity: 0.2, depthWrite: false }),
      );
      m.matrixAutoUpdate = false;
      m.visible = false;
      m.renderOrder = 3;
      scene.add(m);
      return m;
    });
  }

  setUnits(n) {
    if (n === this.units) return false;
    this.units = n;
    this.build();
    return true;
  }

  build() {
    if (this.frame) { this.scene.remove(this.frame); this.frame.geometry.dispose(); }
    if (this.tagMesh) { this.scene.remove(this.tagMesh); this.tagMesh.geometry.dispose(); }
    const g = [], tg = [];
    this.sections = [];
    this.surfaces = [];
    this.obstacles = [];
    this.tagKeys = [];
    for (let u = 0; u < this.units; u++) {
      const [x, z, ry] = SHELF_SPOTS[u];
      const um = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(Y, ry), ONE);
      for (const p of unitParts()) { p.applyMatrix4(um); g.push(p); }
      const side = Math.abs(Math.sin(ry)) > 0.5;
      const hw = side ? UNIT_D / 2 : UNIT_W / 2, hd = side ? UNIT_W / 2 : UNIT_D / 2;
      this.obstacles.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd });
      for (const top of [...LEVEL_Y, 1.94]) this.surfaces.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, top });
      for (let lvl = 0; lvl < 3; lvl++) {
        for (let col = 0; col < 2; col++) {
          const m = um.clone().multiply(new THREE.Matrix4().makeTranslation(COL_X[col], LEVEL_Y[lvl], 0));
          const stand = new THREE.Vector3(COL_X[col], 0, UNIT_D / 2 + 0.42).applyMatrix4(um);
          const i = this.sections.length;
          this.sections.push({
            i, unit: u, col, lvl, m,
            inv: m.clone().invert(),
            stand: [stand.x, stand.z],
            faceYaw: ry + Math.PI,
            front: new THREE.Vector3(0, 0.12, 0.2).applyMatrix4(m),
            center: new THREE.Vector3(0, 0.2, 0).applyMatrix4(m),
          });
          const cx = (i % 8) * TAG_W, cy = Math.floor(i / 8) * TAG_H;
          const q = part(new THREE.PlaneGeometry(0.12, 0.045), 0xffffff, 0, -0.025, 0.2355);
          q.applyMatrix4(m);
          remapUV(q, cx / 1024, 1 - (cy + TAG_H) / 1024, (cx + TAG_W) / 1024, 1 - cy / 1024);
          tg.push(q);
          this.tagKeys.push('');
        }
      }
    }
    this.frame = new THREE.Mesh(merge(g), new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.frame.matrixAutoUpdate = false;
    this.scene.add(this.frame);
    this.tagMesh = new THREE.Mesh(merge(tg, true), new THREE.MeshBasicMaterial({ map: this.tags.tex }));
    this.tagMesh.matrixAutoUpdate = false;
    this.scene.add(this.tagMesh);
    this.stockKey = '';
  }

  drawTag(i, p, price, n) {
    const ctx = this.tags.ctx;
    const x = (i % 8) * TAG_W, y = Math.floor(i / 8) * TAG_H;
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(x, y, TAG_W, TAG_H);
    ctx.textBaseline = 'alphabetic';
    if (p < 0) {
      ctx.fillStyle = '#b8b2a7';
      ctx.font = `bold 18px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('EMPTY', x + TAG_W / 2, y + 31);
      ctx.textAlign = 'left';
      return;
    }
    ctx.fillStyle = hex(PRODUCTS[p].color);
    ctx.fillRect(x, y, 10, TAG_H);
    ctx.fillStyle = '#3a342c';
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillText(PRODUCTS[p].short, x + 16, y + 16);
    ctx.font = `900 25px ${FONT}`;
    ctx.fillText(money(price), x + 16, y + 42);
    if (n === 0) {
      ctx.fillStyle = '#d63031';
      ctx.fillRect(x + TAG_W - 40, y + 3, 37, 17);
      ctx.fillStyle = '#fff';
      ctx.font = `bold 12px ${FONT}`;
      ctx.fillText('OUT', x + TAG_W - 34, y + 16);
    }
  }

  // called every frame with the current world state, only does work when stuff changed
  sync(world) {
    let dirty = false;
    for (let i = 0; i < this.sections.length; i++) {
      const s = world.sections[i];
      if (!s) continue;
      const key = s.p < 0 ? '-' : `${s.p}|${world.prices[s.p]}|${s.n > 0 ? 1 : 0}`;
      if (key !== this.tagKeys[i]) {
        this.tagKeys[i] = key;
        this.drawTag(i, s.p, s.p >= 0 ? world.prices[s.p] : 0, s.n);
        dirty = true;
      }
    }
    if (dirty) this.tags.tex.needsUpdate = true;

    let key = '';
    for (let i = 0; i < this.sections.length; i++) {
      const s = world.sections[i];
      key += s ? s.p + ':' + s.n + ',' : 'x,';
    }
    if (key === this.stockKey) return;
    this.stockKey = key;
    const counts = PRODUCTS.map(() => 0);
    for (let i = 0; i < this.sections.length; i++) {
      const s = world.sections[i];
      if (s && s.p >= 0) counts[s.p] += Math.min(s.n, capacity(s.p));
    }
    counts.forEach((c, p) => {
      let im = this.inst[p];
      if (!im || im.instanceMatrix.count < c) {
        if (im) { this.scene.remove(im); im.dispose(); }
        im = new THREE.InstancedMesh(this.geos[p], this.mat, Math.max(32, Math.ceil(c / 32) * 32));
        im.frustumCulled = false;
        this.scene.add(im);
        this.inst[p] = im;
      }
      im.count = 0;
    });
    for (let i = 0; i < this.sections.length; i++) {
      const s = world.sections[i];
      if (!s || s.p < 0) continue;
      const im = this.inst[s.p];
      const sec = this.sections[i];
      const n = Math.min(s.n, capacity(s.p));
      for (let k = 0; k < n; k++) {
        slotLocal(s.p, k, _v);
        const wob = Math.sin(i * 12.9898 + k * 78.233) * 0.06;
        _m.compose(_v, _q.setFromAxisAngle(Y, wob), ONE);
        _m2.multiplyMatrices(sec.m, _m);
        im.setMatrixAt(im.count++, _m2);
      }
    }
    for (const im of this.inst) if (im) im.instanceMatrix.needsUpdate = true;
  }

  // nearest section hit by a ray
  rayHit(origin, dir, maxDist) {
    let best = null;
    for (const s of this.sections) {
      _o.copy(origin).applyMatrix4(s.inv);
      _d.copy(dir).transformDirection(s.inv);
      const t = rayBox(_o, _d, VMIN, VMAX);
      if (t !== null && t < maxDist && (!best || t < best.dist)) best = { i: s.i, dist: t };
    }
    return best;
  }

  // sections whose volume contains p (grown by pad), nearest first
  around(p, pad) {
    const out = [];
    for (const s of this.sections) {
      _o.copy(p).applyMatrix4(s.inv);
      if (_o.x < VMIN.x - pad || _o.x > VMAX.x + pad) continue;
      if (_o.y < VMIN.y - pad || _o.y > VMAX.y + pad) continue;
      if (_o.z < VMIN.z - pad || _o.z > VMAX.z + pad) continue;
      out.push({ i: s.i, d: p.distanceTo(s.center) });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  // can product p go into section i right now
  accepts(world, i, p) {
    const s = world.sections[i];
    if (!s) return false;
    if (s.n > 0 && s.p !== p) return false;
    return s.n < capacity(p);
  }

  highlight(h, i, ok) {
    const m = this.hl[h];
    if (i < 0 || i == null) { m.visible = false; return; }
    m.visible = true;
    m.material.color.setHex(ok ? 0x44ff88 : 0xff5544);
    _m.makeTranslation((VMIN.x + VMAX.x) / 2, (VMIN.y + VMAX.y) / 2, (VMIN.z + VMAX.z) / 2);
    m.matrix.multiplyMatrices(this.sections[i].m, _m);
    m.matrixWorld.copy(m.matrix);
  }
}
