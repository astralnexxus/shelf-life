import * as THREE from 'three';
import { GAME_NAME } from './config.js';
import { part, merge, canvasTex, FONT, rrect } from './util.js';

// layout. store interior is x -5..5, z -4..4, the front (door + windows) is +z
export const ROOM = { x0: -5, x1: 5, z0: -4, z1: 4, h: 3 };
export const DOOR = { x0: -4.2, x1: -2.8, h: 2.3 };
export const WINDOWS = [[-2.5, -0.4], [2.7, 4.6]];
export const COUNTER = { x0: 0.2, x1: 2.6, z0: 1.8, z1: 2.45, top: 0.95 };
export const DESK = { x0: 0.7, x1: 2.3, z0: 3.55, z1: 4.0, top: 0.78 };
export const PALLET = { x0: 3.75, x1: 4.85, z0: 0.25, z1: 1.35, top: 0.14 };
export const TRASH = { x: 4.55, z: -0.6, r: 0.22, h: 0.62 };
export const SCANNER = new THREE.Vector3(1.4, 1.0, 2.25);
export const REGISTER_POS = new THREE.Vector3(2.32, 1.2, 2.28);
export const PC_POS = new THREE.Vector3(1.5, 1.46, 3.965);
export const SIGN_POS = new THREE.Vector3(-1.45, 1.95, 3.9);
export const BOARD_POS = new THREE.Vector3(0, 2.45, -3.99);
export const DOOR_IN = [-3.5, 3.2];
export const EXITS = [[-11.2, 5.6], [11.2, 5.9]];
export const SPAWN = [[1.5, 3.0, 0], [-0.4, 2.7, 0], [-1.2, 2.7, 0], [-2.0, 2.7, 0]]; // x, z, yaw

export const COUNTER_SLOTS = [];
for (const z of [2.33, 2.12]) for (const x of [0.36, 0.59, 0.82, 1.05]) COUNTER_SLOTS.push([x, COUNTER.top, z]);

export function queueSpot(i) {
  // L shaped line: along the counter then back toward the front window
  if (i < 4) return [0.75 - i * 0.8, 1.3];
  return [-1.65, 1.3 + (i - 3) * 0.75];
}

// where shelf units can go, in the order they get unlocked. [x, z, rotY]
export const SHELF_SPOTS = [
  [-2.85, -3.75, 0],
  [-0.95, -3.75, 0],
  [0.95, -3.75, 0],
  [2.85, -3.75, 0],
  [-1.9, -0.9, 0],
  [-1.9, -1.36, Math.PI],
  [1.4, -0.9, 0],
  [1.4, -1.36, Math.PI],
  [-4.75, -1.6, Math.PI / 2],
  [-4.75, 0.4, Math.PI / 2],
];

// flat surfaces things can rest on (shelf boards get added later)
export const SURFACES = [
  { x0: COUNTER.x0, x1: COUNTER.x1, z0: COUNTER.z0, z1: COUNTER.z1, top: COUNTER.top },
  { x0: DESK.x0, x1: DESK.x1, z0: DESK.z0, z1: DESK.z1, top: DESK.top },
  { x0: PALLET.x0, x1: PALLET.x1, z0: PALLET.z0, z1: PALLET.z1, top: PALLET.top },
];

// solid stuff for walking (besides shelves)
export const OBSTACLES = [
  { x0: COUNTER.x0, x1: COUNTER.x1, z0: COUNTER.z0, z1: COUNTER.z1 },
  { x0: DESK.x0, x1: DESK.x1, z0: DESK.z0, z1: DESK.z1 },
  { x0: PALLET.x0, x1: PALLET.x1, z0: PALLET.z0, z1: PALLET.z1 },
  { x0: TRASH.x - TRASH.r, x1: TRASH.x + TRASH.r, z0: TRASH.z - TRASH.r, z1: TRASH.z + TRASH.r },
];

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s);

// box from min/max corners
function slab(list, color, x0, y0, z0, x1, y1, z1) {
  list.push(part(box(x1 - x0, y1 - y0, z1 - z0), color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
}

const C = {
  wall: 0xf3ead8, wallLow: 0x2f8f83, trim: 0x23675f, ceiling: 0xf7f4ee,
  wood: 0xc8935a, woodDark: 0x8a5a33, counter: 0x2f8f83, metal: 0x8e979f, dark: 0x2b2f36,
  brick: 0xb5523b, sidewalk: 0xc9c5bd, curb: 0xa9a49b, asphalt: 0x3b3e44,
};

export function buildStore(scene) {
  const g = [];
  const { x0, x1, z0, z1, h } = ROOM;
  const T = 0.15;

  // walls (inside faces at the room bounds)
  slab(g, C.wall, x0 - T, 0, z0 - T, x1 + T, h, z0);
  slab(g, C.wall, x0 - T, 0, z0, x0, h, z1);
  slab(g, C.wall, x1, 0, z0, x1 + T, h, z1);
  // lower wall paint + rail
  slab(g, C.wallLow, x0, 0, z0, x1, 1.0, z0 + 0.01);
  slab(g, C.wallLow, x0, 0, z0, x0 + 0.01, 1.0, z1);
  slab(g, C.wallLow, x1 - 0.01, 0, z0, x1, 1.0, z1);
  slab(g, C.trim, x0, 1.0, z0, x1, 1.05, z0 + 0.025);
  slab(g, C.trim, x0, 1.0, z0, x0 + 0.025, 1.05, z1);
  slab(g, C.trim, x1 - 0.025, 1.0, z0, x1, 1.05, z1);

  // front wall with door + window holes
  const fz0 = z1, fz1 = z1 + T;
  const openings = [[DOOR.x0, DOOR.x1, 0, DOOR.h], ...WINDOWS.map(([a, b]) => [a, b, 0.9, 2.4])];
  let cx = x0 - T;
  for (const [a, b, lo, hi] of openings) {
    slab(g, C.wall, cx, 0, fz0, a, h, fz1);
    slab(g, C.wall, a, hi, fz0, b, h, fz1);
    if (lo > 0) slab(g, C.wall, a, 0, fz0, b, lo, fz1);
    cx = b;
  }
  slab(g, C.wall, cx, 0, fz0, x1 + T, h, fz1);
  slab(g, C.wallLow, x0, 0, fz0 - 0.01, DOOR.x0, 0.9, fz0);
  for (const [a, b] of [[DOOR.x1, WINDOWS[0][0]], [WINDOWS[0][0], WINDOWS[0][1]], [WINDOWS[0][1], WINDOWS[1][0]], [WINDOWS[1][0], WINDOWS[1][1]], [WINDOWS[1][1], x1]]) {
    slab(g, C.wallLow, a, 0, fz0 - 0.01, b, 0.9, fz0);
  }

  // cornice on top of the facade (brick itself is in buildFacade)
  slab(g, C.wall, x0 - T - 0.04, h + 0.4, fz1 - 0.2, x1 + T + 0.04, h + 0.5, fz1 + 0.06);
  // frames around holes (outside + inside)
  for (const [a, b, lo, hi] of openings) {
    for (const z of [fz1 + 0.02, fz0 - 0.02]) {
      slab(g, C.dark, a - 0.05, lo, z - 0.03, a, hi + 0.05, z + 0.03);
      slab(g, C.dark, b, lo, z - 0.03, b + 0.05, hi + 0.05, z + 0.03);
      slab(g, C.dark, a, hi, z - 0.03, b, hi + 0.05, z + 0.03);
      if (lo > 0) slab(g, C.dark, a - 0.05, lo - 0.04, z - 0.05, b + 0.05, lo, z + 0.05);
    }
  }
  // ceiling
  slab(g, C.ceiling, x0 - T, h, z0 - T, x1 + T, h + 0.05, z1 + T);

  // counter
  slab(g, C.counter, COUNTER.x0 + 0.03, 0, COUNTER.z0 + 0.03, COUNTER.x1 - 0.03, COUNTER.top - 0.04, COUNTER.z1 - 0.03);
  slab(g, C.trim, COUNTER.x0 + 0.02, 0, COUNTER.z0 + 0.02, COUNTER.x1 - 0.02, 0.08, COUNTER.z1 - 0.02);
  slab(g, C.wood, COUNTER.x0, COUNTER.top - 0.04, COUNTER.z0, COUNTER.x1, COUNTER.top, COUNTER.z1);
  slab(g, 0xf2c12e, COUNTER.x0 + 0.03, 0.55, COUNTER.z0 + 0.02, COUNTER.x1 - 0.03, 0.6, COUNTER.z0 + 0.03);
  // scanner glass + laser line
  slab(g, 0x15181d, SCANNER.x - 0.11, COUNTER.top, SCANNER.z - 0.09, SCANNER.x + 0.11, COUNTER.top + 0.006, SCANNER.z + 0.09);
  slab(g, 0x50555e, SCANNER.x - 0.12, COUNTER.top, SCANNER.z + 0.09, SCANNER.x + 0.12, COUNTER.top + 0.012, SCANNER.z + 0.1);
  slab(g, 0xff2a2a, SCANNER.x - 0.1, COUNTER.top, SCANNER.z - 0.004, SCANNER.x + 0.1, COUNTER.top + 0.008, SCANNER.z + 0.004);
  // register stand
  g.push(part(cyl(0.02, 0.03, 0.2, 10), C.dark, REGISTER_POS.x, COUNTER.top + 0.1, REGISTER_POS.z - 0.06));
  slab(g, C.dark, REGISTER_POS.x - 0.1, COUNTER.top, REGISTER_POS.z - 0.13, REGISTER_POS.x + 0.1, COUNTER.top + 0.015, REGISTER_POS.z);
  g.push(part(box(0.25, 0.15, 0.03), C.dark, REGISTER_POS.x, REGISTER_POS.y, REGISTER_POS.z - 0.012, -0.3, 0, 0));
  // card reader facing customer
  g.push(part(box(0.08, 0.13, 0.03), C.dark, 1.85, COUNTER.top + 0.07, 2.0, 0.4, 0, 0));
  slab(g, 0x3a6f8f, 1.83, COUNTER.top + 0.09, 1.97, 1.87, COUNTER.top + 0.12, 1.975);
  // paper bag
  g.push(part(box(0.18, 0.24, 0.12), 0xb98b5b, 2.0, COUNTER.top + 0.12, 2.18));
  g.push(part(box(0.17, 0.005, 0.11), 0x6e4f30, 2.0, COUNTER.top + 0.241, 2.18));

  // back desk + computer bits
  slab(g, C.woodDark, DESK.x0, DESK.top - 0.04, DESK.z0, DESK.x1, DESK.top, DESK.z1);
  for (const lx of [DESK.x0 + 0.05, DESK.x1 - 0.05]) for (const lz of [DESK.z0 + 0.05, DESK.z1 - 0.05]) slab(g, C.dark, lx - 0.025, 0, lz - 0.025, lx + 0.025, DESK.top - 0.04, lz + 0.025);
  slab(g, C.dark, 1.2, DESK.top, 3.62, 1.8, DESK.top + 0.02, 3.8);
  slab(g, C.dark, 1.95, DESK.top, 3.66, 2.03, DESK.top + 0.025, 3.78);
  slab(g, 0x111317, PC_POS.x - 0.55, PC_POS.y - 0.35, 3.97, PC_POS.x + 0.55, PC_POS.y + 0.35, 4.0);

  // pallet
  for (const z of [PALLET.z0 + 0.05, (PALLET.z0 + PALLET.z1) / 2, PALLET.z1 - 0.05]) slab(g, C.woodDark, PALLET.x0, 0, z - 0.05, PALLET.x1, 0.1, z + 0.05);
  for (let i = 0; i < 6; i++) {
    const x = PALLET.x0 + 0.06 + i * ((PALLET.x1 - PALLET.x0 - 0.12) / 5);
    slab(g, C.wood, x - 0.07, 0.1, PALLET.z0, x + 0.07, PALLET.top, PALLET.z1);
  }
  // yellow floor tape around the delivery spot
  const tp = 0.12;
  slab(g, 0xf2c12e, PALLET.x0 - tp, 0.002, PALLET.z0 - tp, PALLET.x1 + tp, 0.006, PALLET.z0 - tp + 0.05);
  slab(g, 0xf2c12e, PALLET.x0 - tp, 0.002, PALLET.z1 + tp - 0.05, PALLET.x1 + tp, 0.006, PALLET.z1 + tp);
  slab(g, 0xf2c12e, PALLET.x0 - tp, 0.002, PALLET.z0 - tp, PALLET.x0 - tp + 0.05, 0.006, PALLET.z1 + tp);

  // trash can
  g.push(part(cyl(TRASH.r, TRASH.r * 0.88, TRASH.h, 16), 0x4a5561, TRASH.x, TRASH.h / 2, TRASH.z));
  g.push(part(new THREE.TorusGeometry(TRASH.r, 0.018, 6, 20), 0x2b3138, TRASH.x, TRASH.h, TRASH.z, Math.PI / 2, 0, 0));
  g.push(part(cyl(TRASH.r - 0.02, TRASH.r - 0.02, 0.01, 16), 0x15171a, TRASH.x, TRASH.h - 0.06, TRASH.z));

  // door mat
  slab(g, 0x3b3f47, DOOR.x0 + 0.05, 0, 3.0, DOOR.x1 - 0.05, 0.012, 3.95);

  const staticMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const staticMesh = new THREE.Mesh(merge(g), staticMat);
  staticMesh.matrixAutoUpdate = false;
  scene.add(staticMesh);
  buildFacade(scene, staticMat);

  // floor tiles
  const ft = canvasTex(256, 256);
  const fc = ft.ctx;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    fc.fillStyle = (i + j) % 2 ? '#d9d6cf' : '#efede8';
    fc.fillRect(i * 128, j * 128, 128, 128);
  }
  fc.strokeStyle = 'rgba(0,0,0,0.12)';
  fc.lineWidth = 3;
  for (let k = 0; k <= 256; k += 128) {
    fc.beginPath(); fc.moveTo(k, 0); fc.lineTo(k, 256); fc.stroke();
    fc.beginPath(); fc.moveTo(0, k); fc.lineTo(256, k); fc.stroke();
  }
  ft.tex.wrapS = ft.tex.wrapT = THREE.RepeatWrapping;
  ft.tex.repeat.set((x1 - x0) / 1, (z1 - z0) / 1);
  ft.tex.anisotropy = 8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshLambertMaterial({ map: ft.tex }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  scene.add(floor);

  // ceiling lights (unlit so they read as glowing)
  const lights = [];
  for (const lx of [-3, 0, 3]) for (const lz of [-2.5, 0, 2.5]) slab(lights, 0xffffff, lx - 0.6, h - 0.02, lz - 0.3, lx + 0.6, h, lz + 0.3);
  const lightMesh = new THREE.Mesh(merge(lights), new THREE.MeshBasicMaterial({ vertexColors: true }));
  scene.add(lightMesh);

  // glass
  const glassGeo = [];
  for (const [a, b] of WINDOWS) slab(glassGeo, 0xbfe3ff, a, 0.9, z1 + 0.06, b, 2.4, z1 + 0.08);
  const glass = new THREE.Mesh(merge(glassGeo), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.18, depthWrite: false }));
  glass.renderOrder = 2;
  scene.add(glass);

  buildOutside(scene, staticMat);
  buildSky(scene);
  scene.add(makeStoreSign());
  scene.add(makePoster());

  const hemi = new THREE.HemisphereLight(0xffffff, 0xe4dccd, 2.4);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.3);
  sun.position.set(3, 8, 5);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xfff2e0, 0.5);
  fill.position.set(-4, 3, -6);
  scene.add(fill);
}

function buildFacade(scene, mat) {
  // brick pieces on the outside so the door and windows stay open
  const g = [];
  const z = ROOM.z1 + 0.15, zz = z + 0.03;
  const xs = [ROOM.x0 - 0.17, DOOR.x0, DOOR.x1, WINDOWS[0][0], WINDOWS[0][1], WINDOWS[1][0], WINDOWS[1][1], ROOM.x1 + 0.17];
  const holes = [[DOOR.x0, DOOR.x1, 0, DOOR.h], [WINDOWS[0][0], WINDOWS[0][1], 0.9, 2.4], [WINDOWS[1][0], WINDOWS[1][1], 0.9, 2.4]];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    const hole = holes.find((hh) => hh[0] === a && hh[1] === b);
    if (!hole) { slab(g, C.brick, a, 0, z, b, ROOM.h + 0.4, zz); continue; }
    slab(g, C.brick, a, hole[3], z, b, ROOM.h + 0.4, zz);
    if (hole[2] > 0) slab(g, C.brick, a, 0, z, b, hole[2], zz);
  }
  // window sills outside
  for (const [a, b] of WINDOWS) slab(g, 0xd8d2c6, a - 0.08, 0.86, zz, b + 0.08, 0.9, zz + 0.08);
  // striped awning over the door
  for (let i = 0; i < 8; i++) {
    const a = DOOR.x0 - 0.3 + i * 0.25;
    g.push(part(box(0.25, 0.02, 0.7), i % 2 ? 0xffffff : 0x2f8f83, a + 0.125, 2.62, zz + 0.33, 0.35, 0, 0));
  }
  const mesh = new THREE.Mesh(merge(g), mat);
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
}

function buildOutside(scene, mat) {
  const g = [];
  slab(g, C.sidewalk, -30, -0.02, ROOM.z1 + 0.15, 30, 0, 7.6);
  slab(g, C.curb, -30, -0.02, 7.6, 30, 0.02, 7.8);
  slab(g, C.asphalt, -30, -0.06, 7.8, 30, -0.02, 15);
  for (let x = -28; x < 30; x += 4) slab(g, 0xf0f0f0, x, -0.02, 11.3, x + 2, -0.015, 11.45);
  slab(g, C.curb, -30, -0.02, 15, 30, 0.02, 15.2);
  slab(g, C.sidewalk, -30, -0.02, 15.2, 30, 0, 18);
  // ground around the sides/back of the store
  slab(g, 0x8fae6a, -30, -0.04, -20, 30, -0.02, ROOM.z1 + 0.15);
  // buildings across the street
  const cols = [0xd9a36e, 0x9fb4c7, 0xc97b6b, 0xe3d3a4, 0x8fa88a, 0xb39ddb];
  let x = -28;
  let k = 0;
  while (x < 28) {
    const w = 5 + ((k * 37) % 4);
    const hh = 4 + ((k * 53) % 5) * 1.3;
    const c = cols[k % cols.length];
    slab(g, c, x, 0, 18, x + w - 0.3, hh, 24);
    // windows
    for (let wy = 1.2; wy < hh - 0.8; wy += 1.5) {
      for (let wx = x + 0.6; wx < x + w - 1.0; wx += 1.3) slab(g, 0x5d7f99, wx, wy, 17.98, wx + 0.7, wy + 0.9, 18);
    }
    slab(g, 0x6b4f3a, x + w / 2 - 0.5, 0, 17.97, x + w / 2 + 0.2, 2.1, 18);
    x += w;
    k++;
  }
  // side buildings next to the shop so it doesn't float
  slab(g, 0xcfc6b5, -14, 0, -6, ROOM.x0 - 0.15, 5.5, ROOM.z1 + 0.15);
  slab(g, 0xb8c4cf, ROOM.x1 + 0.15, 0, -6, 14, 4.8, ROOM.z1 + 0.15);
  slab(g, 0x9a8e7c, -14, 0, -20, 14, 6, -6);
  // trees + lamps along the sidewalk
  for (const tx of [-9, -6.5, 6.5, 9.5]) {
    g.push(part(cyl(0.08, 0.11, 2.2, 8), 0x6b4a2f, tx, 1.1, 7.0));
    g.push(part(new THREE.IcosahedronGeometry(0.9, 0), 0x4f9a4a, tx, 2.7, 7.0));
    g.push(part(new THREE.IcosahedronGeometry(0.6, 0), 0x5fae55, tx + 0.3, 3.2, 6.8));
  }
  for (const lx of [-12, 0.5, 13]) {
    g.push(part(cyl(0.05, 0.06, 3.6, 8), 0x3a3f46, lx, 1.8, 7.3));
    g.push(part(box(0.5, 0.08, 0.2), 0x3a3f46, lx, 3.6, 7.15));
  }
  const mesh = new THREE.Mesh(merge(g), mat);
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
}

function buildSky(scene) {
  const geo = new THREE.SphereGeometry(80, 24, 12);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0x5aa7e8), mid = new THREE.Color(0xbfe1f7), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i) / 80);
    c.copy(mid).lerp(top, Math.pow(t, 0.6));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
}

function makeStoreSign() {
  const { ctx, tex } = canvasTex(1024, 256);
  ctx.fillStyle = '#1f4f4a';
  rrect(ctx, 0, 0, 1024, 256, 40);
  ctx.fill();
  ctx.strokeStyle = '#f2c12e';
  ctx.lineWidth = 12;
  rrect(ctx, 14, 14, 996, 228, 30);
  ctx.stroke();
  ctx.fillStyle = '#fff4d6';
  ctx.font = `900 130px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(GAME_NAME.toUpperCase(), 512, 136);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(-0.6, ROOM.h - 0.05, ROOM.z1 + 0.2);
  return sign;
}

function makePoster() {
  const { ctx, tex } = canvasTex(512, 640);
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, 512, 640);
  ctx.fillStyle = '#2f8f83';
  ctx.fillRect(0, 0, 512, 92);
  ctx.fillStyle = '#fff';
  ctx.font = `900 50px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('HOW TO RUN', 256, 64);
  ctx.textAlign = 'left';
  const steps = [
    ['1', 'Order boxes on the computer'],
    ['2', 'Grab a box, point at a shelf,'],
    ['', 'pull trigger to stock it'],
    ['3', 'Set prices (not too high!)'],
    ['4', 'Flip the sign to OPEN'],
    ['5', 'Scan items at the counter'],
  ];
  let y = 150;
  for (const [n, s] of steps) {
    if (n) {
      ctx.fillStyle = '#f2c12e';
      ctx.beginPath(); ctx.arc(46, y - 14, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#26221d';
      ctx.font = `900 28px ${FONT}`;
      ctx.fillText(n, 37, y - 4);
    }
    ctx.fillStyle = '#26221d';
    ctx.font = `bold 27px ${FONT}`;
    ctx.fillText(s, 84, y - 4);
    y += n ? 62 : 46;
  }
  ctx.fillStyle = '#6b6156';
  ctx.font = `bold 23px ${FONT}`;
  const tips = ['GRIP grab   TRIGGER use', 'L STICK move   R STICK turn', 'keyboard: WASD, E grab, click use'];
  y = 540;
  for (const t of tips) { ctx.fillText(t, 36, y); y += 34; }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), new THREE.MeshBasicMaterial({ map: tex }));
  m.position.set(ROOM.x1 - 0.02, 1.65, 2.9);
  m.rotation.y = -Math.PI / 2;
  return m;
}
