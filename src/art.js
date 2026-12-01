import * as THREE from 'three';
import { PRODUCTS, BOX_SIZES } from './config.js';
import { part, merge, setUV, remapUV, canvasTex, hex, FONT, rrect, fitText, seeded } from './util.js';

const cyl = (rt, rb, h, seg = 12, hs = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, hs, open);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const sph = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
const cap = (r, len, seg = 8) => new THREE.CapsuleGeometry(r, len, 3, seg);
const PI = Math.PI;

function shade(c, f) {
  const col = new THREE.Color(c);
  col.multiplyScalar(f);
  return col.getHex();
}

// all products sit on their bottom center, front facing +z.
// kept low poly on purpose, a full store has a couple thousand of these
const band = (r, h, seg = 8) => new THREE.CylinderGeometry(r, r, h, seg, 1, true);

export function productGeo(p) {
  const a = p.color;
  const b = p.color2;
  const g = [];
  switch (p.shape) {
    case 'can':
      g.push(part(cyl(0.033, 0.033, 0.106, 8), a, 0, 0.061, 0));
      g.push(part(band(0.0338, 0.028), b, 0, 0.07, 0));
      g.push(part(cyl(0.027, 0.033, 0.008, 8), 0xc9ced6, 0, 0.118, 0));
      g.push(part(band(0.0332, 0.008), 0xc9ced6, 0, 0.004, 0));
      break;
    case 'bottle':
      g.push(part(cyl(0.033, 0.031, 0.14, 8), a, 0, 0.07, 0));
      g.push(part(band(0.034, 0.05), b, 0, 0.08, 0));
      g.push(part(cyl(0.013, 0.033, 0.04, 8, 1, true), a, 0, 0.16, 0));
      g.push(part(cyl(0.014, 0.014, 0.018, 6), b, 0, 0.189, 0));
      break;
    case 'jug':
      g.push(part(cyl(0.045, 0.043, 0.18, 8), a, 0, 0.09, 0));
      g.push(part(band(0.046, 0.07), 0xffffff, 0, 0.1, 0));
      g.push(part(box(0.024, 0.024, 0.004), a, 0, 0.1, 0.046, 0, 0, PI / 4));
      g.push(part(cyl(0.016, 0.045, 0.05, 8, 1, true), a, 0, 0.205, 0));
      g.push(part(cyl(0.018, 0.018, 0.02, 6), b, 0, 0.24, 0));
      break;
    case 'bag':
      g.push(part(sph(0.5, 8, 6), a, 0, 0.105, 0, 0, 0, 0, 0.15, 0.19, 0.07));
      g.push(part(box(0.15, 0.022, 0.014), 0xd0d4da, 0, 0.011, 0));
      g.push(part(box(0.15, 0.022, 0.014), 0xd0d4da, 0, 0.199, 0));
      g.push(part(box(0.08, 0.055, 0.004), b, 0, 0.115, 0.034, 0, 0, PI / 4, 0.7, 1, 1));
      break;
    case 'bar':
      g.push(part(box(0.13, 0.022, 0.045), a, 0, 0.011, 0));
      g.push(part(box(0.045, 0.0228, 0.0458), b, 0.02, 0.011, 0));
      g.push(part(box(0.008, 0.016, 0.046), 0xbfc4ca, -0.066, 0.011, 0));
      g.push(part(box(0.008, 0.016, 0.046), 0xbfc4ca, 0.066, 0.011, 0));
      break;
    case 'cereal':
      g.push(part(box(0.18, 0.27, 0.065), a, 0, 0.135, 0));
      g.push(part(box(0.15, 0.04, 0.002), 0xffffff, 0, 0.225, 0.0335));
      g.push(part(cyl(0.045, 0.045, 0.002, 10, 1), b, 0, 0.1, 0.0335, PI / 2, 0, 0));
      g.push(part(cyl(0.03, 0.03, 0.003, 10, 1), 0xe8a33c, 0, 0.105, 0.0345, PI / 2, 0, 0));
      break;
    case 'loaf':
      g.push(part(box(0.11, 0.06, 0.17), a, 0, 0.03, 0));
      g.push(part(cyl(0.055, 0.055, 0.17, 8), shade(a, 0.86), 0, 0.06, 0, PI / 2, 0, 0));
      g.push(part(box(0.112, 0.045, 0.14), 0xfdf6e8, 0, 0.035, 0));
      g.push(part(box(0.03, 0.018, 0.02), b, 0, 0.06, -0.093));
      break;
    case 'carton':
      g.push(part(box(0.075, 0.165, 0.075), a, 0, 0.0825, 0));
      g.push(part(box(0.0758, 0.06, 0.0758), b, 0, 0.09, 0));
      g.push(part(box(0.075, 0.053, 0.053), a, 0, 0.165, 0, PI / 4, 0, 0));
      g.push(part(box(0.075, 0.02, 0.006), a, 0, 0.2, 0));
      break;
    case 'tube':
      g.push(part(cyl(0.035, 0.035, 0.176, 8), a, 0, 0.035, 0, 0, 0, PI / 2));
      g.push(part(band(0.0356, 0.06), b, 0, 0.035, 0, 0, 0, PI / 2));
      g.push(part(band(0.036, 0.012), 0xdedede, -0.094, 0.035, 0, 0, 0, PI / 2));
      g.push(part(band(0.036, 0.012), 0xdedede, 0.094, 0.035, 0, 0, 0, PI / 2));
      break;
    case 'rolls':
      for (const [x, z] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) {
        g.push(part(cyl(0.048, 0.048, 0.1, 8), a, x, 0.05, z));
        g.push(part(new THREE.CircleGeometry(0.015, 6), 0xc8b89a, x, 0.1005, z, -PI / 2, 0, 0));
      }
      g.push(part(box(0.197, 0.04, 0.197), b, 0, 0.055, 0));
      break;
    case 'pouch':
      g.push(part(box(0.11, 0.16, 0.07), a, 0, 0.08, 0));
      g.push(part(box(0.11, 0.035, 0.03), shade(a, 0.8), 0, 0.172, 0));
      g.push(part(box(0.07, 0.065, 0.002), b, 0, 0.085, 0.036));
      break;
    case 'soap':
      g.push(part(box(0.07, 0.15, 0.045), a, 0, 0.075, 0));
      g.push(part(cyl(0.012, 0.016, 0.03, 6), b, 0, 0.165, 0));
      g.push(part(box(0.007, 0.007, 0.022), b, 0, 0.176, 0.012));
      g.push(part(box(0.05, 0.06, 0.002), 0xffffff, 0, 0.075, 0.0235));
      break;
    case 'battery':
      g.push(part(box(0.09, 0.14, 0.01), b, 0, 0.07, -0.004));
      g.push(part(box(0.08, 0.03, 0.004), a, 0, 0.118, 0.002));
      for (const x of [-0.016, 0.016]) {
        g.push(part(band(0.011, 0.05, 6), a, x, 0.06, 0.011));
        g.push(part(cyl(0.0112, 0.0112, 0.014, 6, 1), 0xd4a017, x, 0.08, 0.011));
      }
      break;
    case 'robot':
      g.push(part(box(0.022, 0.045, 0.03), shade(a, 0.7), -0.018, 0.0225, 0));
      g.push(part(box(0.022, 0.045, 0.03), shade(a, 0.7), 0.018, 0.0225, 0));
      g.push(part(box(0.075, 0.07, 0.05), a, 0, 0.08, 0));
      g.push(part(box(0.02, 0.02, 0.002), b, 0, 0.085, 0.026));
      g.push(part(box(0.018, 0.055, 0.018), shade(a, 0.8), -0.048, 0.08, 0));
      g.push(part(box(0.018, 0.055, 0.018), shade(a, 0.8), 0.048, 0.08, 0));
      g.push(part(box(0.06, 0.048, 0.045), a, 0, 0.142, 0));
      g.push(part(box(0.013, 0.013, 0.002), 0x40e0ff, -0.014, 0.146, 0.023));
      g.push(part(box(0.013, 0.013, 0.002), 0x40e0ff, 0.014, 0.146, 0.023));
      g.push(part(box(0.005, 0.022, 0.005), 0x555555, 0, 0.177, 0));
      g.push(part(box(0.014, 0.014, 0.014), b, 0, 0.19, 0));
      break;
    case 'phones':
      g.push(part(box(0.16, 0.18, 0.07), a, 0, 0.09, 0));
      g.push(part(new THREE.TorusGeometry(0.045, 0.007, 4, 10, PI), b, 0, 0.095, 0.036));
      g.push(part(cyl(0.017, 0.017, 0.012, 8), b, -0.045, 0.09, 0.037, PI / 2, 0, 0));
      g.push(part(cyl(0.017, 0.017, 0.012, 8), b, 0.045, 0.09, 0.037, PI / 2, 0, 0));
      g.push(part(box(0.12, 0.022, 0.002), 0xffffff, 0, 0.035, 0.0355));
      break;
    default:
      g.push(part(box(...p.dim), a, 0, p.dim[1] / 2, 0));
  }
  return merge(g);
}

// ---- box labels ----
// one canvas holds a label for every product. the last cell stays white and
// everything plain on the boxes samples that

export function makeLabelAtlas() {
  const W = 1024, H = 512, CW = 256, CH = 128;
  const { ctx, tex } = canvasTex(W, H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  PRODUCTS.forEach((p, i) => {
    const x = (i % 4) * CW, y = Math.floor(i / 4) * CH;
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(x + 4, y + 4, CW - 8, CH - 8);
    ctx.fillStyle = hex(p.color);
    ctx.fillRect(x + 4, y + 4, 34, CH - 8);
    ctx.fillStyle = '#26221d';
    fitText(ctx, p.short, CW - 70, 40, '900');
    ctx.fillText(p.short, x + 52, y + 58);
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = '#6b6156';
    ctx.fillText(`${p.box} UNITS`, x + 52, y + 96);
    // little "this way up" arrows
    ctx.strokeStyle = '#6b6156';
    ctx.lineWidth = 4;
    const ax = x + CW - 34;
    for (const dx of [0, 14]) {
      ctx.beginPath();
      ctx.moveTo(ax + dx, y + 104);
      ctx.lineTo(ax + dx, y + 82);
      ctx.moveTo(ax + dx - 6, y + 90);
      ctx.lineTo(ax + dx, y + 82);
      ctx.lineTo(ax + dx + 6, y + 90);
      ctx.stroke();
    }
  });
  const cell = (i) => {
    const x = (i % 4) * CW, y = Math.floor(i / 4) * CH;
    return [(x + 4) / W, 1 - (y + CH - 4) / H, (x + CW - 4) / W, 1 - (y + 4) / H];
  };
  const white = [(3 * CW + CW / 2) / W, 1 - (3 * CH + CH / 2) / H];
  return { tex, cell, white };
}

export function boxGeo(p, atlas, pi) {
  const [sx, sy, sz] = BOX_SIZES[p.boxSize];
  const [wu, wv] = atlas.white;
  const plain = (geo) => setUV(geo, wu, wv);
  const g = [];
  g.push(plain(part(box(sx, sy, sz), 0xc49a6c, 0, sy / 2, 0)));
  g.push(plain(part(box(sx + 0.003, 0.004, 0.07), 0xe6cfa6, 0, sy, 0)));
  g.push(plain(part(box(0.07, sy * 0.45, 0.004), 0xe6cfa6, 0, sy * 0.78, sz / 2)));
  g.push(plain(part(box(0.07, sy * 0.45, 0.004), 0xe6cfa6, 0, sy * 0.78, -sz / 2)));
  const [u0, v0, u1, v1] = atlas.cell(pi);
  const lw = sx * 0.74, lh = Math.min(sy * 0.42, lw * 0.5);
  g.push(remapUV(part(new THREE.PlaneGeometry(lw, lh), 0xffffff, 0, sy * 0.36, sz / 2 + 0.003), u0, v0, u1, v1));
  g.push(remapUV(part(new THREE.PlaneGeometry(lw, lh), 0xffffff, 0, sy * 0.36, -sz / 2 - 0.003, 0, PI, 0), u0, v0, u1, v1));
  return merge(g, true);
}

// little flat icons for the computer screen
export function drawIcon(ctx, p, x, y, s) {
  const a = hex(p.color), b = hex(p.color2);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 100, s / 100);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  const body = (fn) => { fn(); ctx.fill(); ctx.stroke(); };
  switch (p.shape) {
    case 'can':
      ctx.fillStyle = a; body(() => rrect(ctx, 30, 14, 40, 72, 8));
      ctx.fillStyle = b; ctx.fillRect(32, 44, 36, 14);
      break;
    case 'bottle': case 'jug':
      ctx.fillStyle = a; body(() => { ctx.beginPath(); ctx.moveTo(42, 8); ctx.lineTo(58, 8); ctx.lineTo(58, 22); ctx.lineTo(70, 34); ctx.lineTo(70, 90); ctx.lineTo(30, 90); ctx.lineTo(30, 34); ctx.lineTo(42, 22); ctx.closePath(); });
      ctx.fillStyle = p.shape === 'jug' ? '#fff' : b; ctx.fillRect(31, 50, 38, 20);
      ctx.fillStyle = b; ctx.fillRect(42, 4, 16, 8);
      break;
    case 'bag':
      ctx.fillStyle = a; body(() => rrect(ctx, 22, 10, 56, 80, 14));
      ctx.fillStyle = b; ctx.beginPath(); ctx.ellipse(50, 50, 18, 12, 0, 0, PI * 2); ctx.fill();
      break;
    case 'bar':
      ctx.fillStyle = a; body(() => rrect(ctx, 10, 36, 80, 28, 6));
      ctx.fillStyle = b; ctx.fillRect(50, 37, 20, 26);
      break;
    case 'cereal': case 'pouch': case 'phones': case 'soap': case 'battery':
      ctx.fillStyle = p.shape === 'battery' ? b : a; body(() => rrect(ctx, 24, 10, 52, 80, 4));
      ctx.fillStyle = p.shape === 'battery' ? a : b;
      if (p.shape === 'phones') { ctx.lineWidth = 7; ctx.strokeStyle = b; ctx.beginPath(); ctx.arc(50, 50, 16, PI, 0); ctx.stroke(); }
      else ctx.fillRect(32, 40, 36, 26);
      break;
    case 'loaf':
      ctx.fillStyle = a; body(() => rrect(ctx, 12, 30, 76, 50, 22));
      ctx.fillStyle = b; ctx.fillRect(80, 46, 10, 10);
      break;
    case 'carton':
      ctx.fillStyle = a; body(() => { ctx.beginPath(); ctx.moveTo(30, 30); ctx.lineTo(50, 10); ctx.lineTo(70, 30); ctx.lineTo(70, 90); ctx.lineTo(30, 90); ctx.closePath(); });
      ctx.fillStyle = b; ctx.fillRect(31, 52, 38, 20);
      break;
    case 'tube':
      ctx.fillStyle = a; body(() => rrect(ctx, 8, 34, 84, 32, 14));
      ctx.fillStyle = b; ctx.fillRect(38, 35, 24, 30);
      break;
    case 'rolls':
      ctx.fillStyle = a;
      for (const [cx, cy] of [[34, 34], [66, 34], [34, 66], [66, 66]]) { ctx.beginPath(); ctx.arc(cx, cy, 15, 0, PI * 2); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = b; ctx.fillRect(18, 46, 64, 8);
      break;
    case 'robot':
      ctx.fillStyle = a; body(() => rrect(ctx, 30, 14, 40, 30, 4)); body(() => rrect(ctx, 26, 46, 48, 32, 4));
      ctx.fillStyle = '#40e0ff'; ctx.fillRect(38, 24, 8, 8); ctx.fillRect(54, 24, 8, 8);
      ctx.fillStyle = b; ctx.fillRect(44, 56, 12, 10);
      break;
  }
  ctx.restore();
}

// ---- people ----

const SKIN = [0xffd9b8, 0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21];
const HAIR = [0x2b1d14, 0x4a2f1b, 0x8a5a2b, 0xd6b25e, 0x1b1b1b, 0xa33b20, 0x777777];
const SHIRT = [0xe74c3c, 0x3498db, 0x2ecc71, 0xf1c40f, 0x9b59b6, 0x1abc9c, 0xe67e22, 0xecf0f1, 0x34495e, 0xff7aa2, 0x6c5ce7, 0x00a8a8];
const PANTS = [0x2c3e50, 0x34495e, 0x7f8c8d, 0x3d2b1f, 0x1f3a5f, 0x556b2f, 0x111111];

export function personLook(seed) {
  const r = seeded(seed);
  const p = (arr) => arr[Math.floor(r() * arr.length)];
  return {
    skin: p(SKIN), hair: p(HAIR), shirt: p(SHIRT), pants: p(PANTS),
    style: Math.floor(r() * 5), height: 0.9 + r() * 0.16, wide: 0.92 + r() * 0.18,
    hat: r() < 0.18 ? p(SHIRT) : 0,
  };
}

// returns geometries for each moving part. pivots: legs at hip, arms at shoulder
export function personGeos(look, apron = 0) {
  const { skin, hair, shirt, pants, style, hat } = look;
  const head = [];
  head.push(part(sph(0.13, 14, 10), skin, 0, 0, 0));
  head.push(part(sph(0.018, 8, 6), 0x1b1b1b, -0.045, 0.015, 0.117));
  head.push(part(sph(0.018, 8, 6), 0x1b1b1b, 0.045, 0.015, 0.117));
  head.push(part(sph(0.02, 8, 6), skin, 0, -0.02, 0.128));
  head.push(part(box(0.05, 0.008, 0.01), 0x8a3b2b, 0, -0.065, 0.115));
  head.push(part(sph(0.03, 8, 6), skin, -0.128, 0, 0, 0, 0, 0, 0.5, 1, 1));
  head.push(part(sph(0.03, 8, 6), skin, 0.128, 0, 0, 0, 0, 0, 0.5, 1, 1));
  if (hat) {
    head.push(part(new THREE.SphereGeometry(0.136, 14, 8, 0, PI * 2, 0, PI * 0.42), hat, 0, 0.012, -0.005));
    head.push(part(box(0.16, 0.012, 0.1), hat, 0, 0.055, 0.15, -0.15, 0, 0));
  } else if (style !== 3) {
    head.push(part(new THREE.SphereGeometry(0.138, 14, 8, 0, PI * 2, 0, PI * 0.45), hair, 0, 0.006, -0.012, -0.35, 0, 0));
    if (style === 1) head.push(part(box(0.25, 0.22, 0.07), hair, 0, -0.08, -0.085));
    if (style === 2) head.push(part(sph(0.055, 10, 8), hair, 0, 0.1, -0.11));
  } else {
    head.push(part(new THREE.SphereGeometry(0.133, 14, 8, 0, PI * 2, 0, PI * 0.4), hair, 0, 0.004, -0.004, -0.2, 0, 0));
  }

  const torso = [];
  torso.push(part(cap(0.17, 0.3, 10), shirt, 0, 1.13, 0, 0, 0, 0, 1, 1, 0.78));
  torso.push(part(cyl(0.168, 0.16, 0.13, 12), pants, 0, 0.87, 0, 0, 0, 0, 1, 1, 0.8));
  torso.push(part(cyl(0.055, 0.06, 0.1, 10), skin, 0, 1.46, 0));
  if (apron) torso.push(part(box(0.26, 0.42, 0.02), apron, 0, 1.0, 0.135));

  const arm = [
    part(cap(0.052, 0.42, 8), shirt, 0, -0.26, 0),
    part(sph(0.05, 8, 6), skin, 0, -0.52, 0.01),
  ];
  const leg = [
    part(cap(0.072, 0.66, 8), pants, 0, -0.41, 0),
    part(box(0.11, 0.07, 0.2), 0x2a2a2a, 0, -0.8, 0.035),
  ];
  return { head: merge(head), torso: merge(torso), arm: merge(arm), leg: merge(leg) };
}

// ---- hands ----
// mitten style hand built around the controller's pointing direction (-z)
export function handGeos(color, left) {
  const m = left ? -1 : 1;
  const palm = [
    part(box(0.034, 0.08, 0.09), color, 0, 0, 0.01),
    part(sph(0.04, 10, 8), color, 0, 0, 0.055, 0, 0, 0, 0.45, 1, 0.6),
    part(cyl(0.032, 0.036, 0.05, 10), 0x2a2f38, 0, 0, 0.085, PI / 2, 0, 0, 1, 1, 0.8),
    // thumb
    part(cap(0.013, 0.035, 6), color, -0.022 * m, 0.035, -0.015, -0.6, 0, 0.5 * m),
  ];
  const fingers = [
    part(box(0.03, 0.074, 0.05), color, 0, -0.004, -0.025),
    part(cap(0.015, 0.045, 6), color, 0, -0.004, -0.05, 0, 0, PI / 2, 1, 1.6, 1),
  ];
  return { palm: merge(palm), fingers: merge(fingers) };
}

export function makeHand(color, left, mat) {
  const g = handGeos(color, left);
  const root = new THREE.Group();
  const palm = new THREE.Mesh(g.palm, mat);
  const pivot = new THREE.Group();
  pivot.position.set(0, 0, -0.032);
  const fingers = new THREE.Mesh(g.fingers, mat);
  pivot.add(fingers);
  root.add(palm, pivot);
  root.userData.curl = (v) => {
    // fingers wrap toward the palm side
    pivot.rotation.y = (left ? -1 : 1) * v * 1.3;
  };
  return root;
}

export function avatarHeadGeo(color) {
  return merge([
    part(box(0.22, 0.24, 0.24), color, 0, 0, 0),
    part(box(0.19, 0.075, 0.02), 0x15181e, 0, 0.02, 0.121),
    part(box(0.05, 0.02, 0.005), 0x7af0ff, -0.045, 0.02, 0.132),
    part(box(0.05, 0.02, 0.005), 0x7af0ff, 0.045, 0.02, 0.132),
    part(cyl(0.006, 0.006, 0.08, 6), 0x444444, 0.07, 0.15, -0.04),
    part(sph(0.018, 8, 6), color, 0.07, 0.195, -0.04),
  ]);
}

export function avatarBodyGeo(color) {
  return merge([
    part(cap(0.15, 0.3, 10), color, 0, -0.42, 0, 0, 0, 0, 1, 1, 0.75),
    part(cyl(0.05, 0.05, 0.12, 8), 0x333333, 0, -0.16, 0),
  ]);
}
