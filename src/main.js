import * as THREE from 'three';
import { GAME_NAME, PLAYER_COLORS } from './config.js';
import { buildStore, SPAWN } from './store.js';
import { Shelves } from './shelves.js';
import { Grid } from './nav.js';
import { Sim, freshWorld, loadSave, clearSave, encode, decode } from './sim.js';
import { View } from './view.js';
import { Input } from './input.js';
import { Interact } from './interact.js';
import { Avatars } from './avatars.js';
import { Sfx } from './audio.js';
import { Net } from './net.js';
import { Computer, Register, Board, Watch, Sign, Toast } from './screens.js';
import { money, clock } from './util.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_KEY = 'shelflife-settings';

function loadSettings() {
  try { return { smoothTurn: false, sens: 1, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch (e) { return { smoothTurn: false, sens: 1 }; }
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
}

// ---------- three setup ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe1f7);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 120);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

const settings = loadSettings();

const game = {
  renderer, scene, camera, rig, settings,
  role: 'menu',
  me: 1,
  name: settings.name || 'Shopkeeper',
  color: 0,
  world: freshWorld(),
  sim: null,
  net: null,
  roomCode: null,
  players: new Map(),
  localHold: [null, null],
  released: new Map(),
  lastSnap: 0,
  get isHost() { return this.role !== 'client'; },
  act(a) {
    if (this.sim) this.sim.handle(this.me, a);
    else if (this.net) this.net.send({ t: 'act', a });
  },
  onUnits(n) {
    if (shelves.setUnits(n)) {
      navC.rebuild(shelves.obstacles);
      navP.rebuild(shelves.obstacles);
    }
  },
  entPose(id) { return view.entPose(id); },
  playerList() { return [...this.players.values()].sort((a, b) => a.id - b.id); },
  playerPose(id) { const p = this.players.get(id); return p && p.pose; },
};
window.game = game; // handy from the console

buildStore(scene);
const view = new View(game);
const shelves = new Shelves(scene, view.productMat, view.productGeos);
const navC = new Grid(0.3);
const navP = new Grid(0.2);
Object.assign(game, { view, shelves, navC, navP });
game.onUnits(2);

const sfx = new Sfx();
const input = new Input(game);
const avatars = new Avatars(game);
Object.assign(game, { sfx, input, avatars });
const interact = new Interact(game);
game.interact = interact;

const computer = new Computer();
const register = new Register();
const board = new Board();
const watch = new Watch();
const signIn = new Sign(false);
const signOut = new Sign(true);
const toast3d = new Toast();
scene.add(computer.mesh, register.mesh, board.mesh, signIn.mesh, signOut.mesh, toast3d.mesh);
watch.mesh.position.set(0, 0.042, 0.08);
watch.mesh.rotation.x = -Math.PI / 2;
input.hands[0].anchor.add(watch.mesh);
const panels = [computer, register, board, watch, signIn, signOut, toast3d];
game.panels = [computer, signIn, signOut];
game.panelMeshes = game.panels.map((p) => p.mesh);

// ---------- menu ----------
document.title = GAME_NAME;
$('title').textContent = GAME_NAME;
$('name').value = game.name;
$('smooth').checked = !!settings.smoothTurn;
$('smooth').onchange = () => { settings.smoothTurn = $('smooth').checked; saveSettings(); };
$('code').oninput = () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };

function status(msg, bad) {
  $('status').textContent = msg || '';
  $('status').className = bad ? 'bad' : '';
}
function busy(on) {
  for (const id of ['solo', 'host', 'join']) $(id).disabled = on;
}
function showMenu() {
  $('menu').hidden = false;
  $('hud').hidden = true;
  $('paused').hidden = true;
  $('start').hidden = game.role !== 'menu';
  $('ready').hidden = game.role === 'menu';
  if (game.role !== 'menu') {
    $('room').innerHTML = game.roomCode
      ? `Room code <b>${game.roomCode}</b><br><small>${game.role === 'host' ? 'friends type this in to join you' : 'connected'}</small>`
      : '<small>playing solo</small>';
  }
}

if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    $('vr').hidden = !ok;
    $('novr').hidden = ok;
  }).catch(() => {});
}
$('vr').hidden = true;
$('novr').hidden = false;

async function start(role) {
  sfx.unlock();
  game.name = ($('name').value.trim() || 'Shopkeeper').slice(0, 14);
  settings.name = game.name;
  saveSettings();
  busy(true);
  status('');
  try {
    if (role === 'client') {
      const code = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 5) throw new Error('Room codes are 5 letters/numbers');
      status(`Joining ${code}...`);
      const net = new Net();
      game.net = net;
      net.onMessage = (id, msg) => { if (msg.t === 's') applySnap(msg); };
      net.onLost = (why) => leave(why || 'Lost connection to the host');
      const welcome = await net.join(code, game.name);
      game.me = welcome.id;
      game.color = welcome.color;
      game.roomCode = code;
      game.role = 'client';
      game.lastSnap = performance.now();
      if (welcome.s) applySnap(welcome.s);
    } else {
      game.sim = new Sim(game, loadSave());
      game.world = game.sim.w;
      game.me = 1;
      game.color = 0;
      if (role === 'host') {
        status('Making a room...');
        const net = new Net();
        game.net = net;
        wireHost(net);
        game.roomCode = await net.host();
      }
      game.role = role;
      game.players.set(1, { id: 1, name: game.name, color: 0, pose: null });
    }
    spawn();
    status('');
    showMenu();
  } catch (err) {
    console.warn(err);
    reset();
    status(err && err.message ? err.message : String(err), true);
  }
  busy(false);
}

function wireHost(net) {
  net.onJoin = (id, name) => {
    const used = new Set([...game.players.values()].map((p) => p.color));
    let color = 0;
    while (used.has(color) && color < PLAYER_COLORS.length - 1) color++;
    game.players.set(id, { id, name, color, pose: null });
    net.sendTo(id, { t: 'welcome', id, color, s: snapshot([]) });
    game.sim.sfx('join', null);
    game.sim.toast(`${name} joined`);
  };
  net.onLeave = (id) => {
    const p = game.players.get(id);
    game.players.delete(id);
    game.sim.playerLeft(id);
    game.sim.toast(`${p ? p.name : 'Someone'} left`);
  };
  net.onMessage = (id, msg) => {
    const p = game.players.get(id);
    if (!p) return;
    if (msg.t === 'pose' && Array.isArray(msg.p)) p.pose = msg.p;
    else if (msg.t === 'act' && msg.a && typeof msg.a === 'object') game.sim.handle(id, msg.a);
  };
}

function snapshot(ev) {
  return { t: 's', ...encode(game.world), pl: game.playerList().map((p) => [p.id, p.name, p.color, p.pose || 0]), ev };
}

function applySnap(m) {
  decode(m, game.world);
  game.onUnits(game.world.units);
  if (m.pl) {
    const seen = new Set();
    for (const [id, name, color, pose] of m.pl) {
      seen.add(id);
      let p = game.players.get(id);
      if (!p) { p = { id }; game.players.set(id, p); }
      p.name = name;
      p.color = color;
      if (id !== game.me) p.pose = pose || null;
    }
    for (const id of [...game.players.keys()]) if (!seen.has(id)) game.players.delete(id);
  }
  if (m.ev) for (const e of m.ev) handleEvent(e);
  game.lastSnap = performance.now();
}

function handleEvent(e) {
  if (e.to && e.to !== game.me) return;
  if (e.t === 'sfx') sfx.play(e.s, e.p);
  else if (e.t === 'pop') view.popText(e.txt, e.p, e.c);
  else if (e.t === 'toast') toast(e.txt);
}

function spawn() {
  const [x, z, yaw] = SPAWN[Math.min(SPAWN.length - 1, Math.max(0, game.me - 1))];
  rig.position.set(x, 0, z);
  rig.rotation.set(0, yaw, 0);
  input.yaw = yaw;
  camera.position.set(0, 1.65, 0);
  camera.rotation.set(0, 0, 0);
}

function reset() {
  if (game.net) game.net.close();
  game.net = null;
  game.sim = null;
  game.role = 'menu';
  game.roomCode = null;
  game.players.clear();
  game.localHold = [null, null];
  game.released.clear();
  game.world = freshWorld();
  game.onUnits(game.world.units);
  input.setMode('none');
}

function leave(msg) {
  const s = renderer.xr.getSession();
  if (s) s.end().catch(() => {});
  if (document.pointerLockElement) document.exitPointerLock();
  if (game.sim) game.sim.save();
  reset();
  showMenu();
  if (msg) status(msg, true);
}

async function enterVR() {
  sfx.unlock();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    session.addEventListener('end', () => {
      if (input.mode === 'vr') input.setMode('none');
      spawnView();
      showMenu();
    });
    await renderer.xr.setSession(session);
    input.setMode('vr');
    $('menu').hidden = true;
  } catch (err) {
    console.warn(err);
    status('Could not start VR: ' + (err && err.message ? err.message : err), true);
  }
}

function spawnView() {
  camera.position.set(0, 1.65, 0);
  camera.rotation.set(0, 0, 0);
}

function enterFlat() {
  sfx.unlock();
  input.setMode('flat');
  $('menu').hidden = true;
  $('hud').hidden = false;
  renderer.domElement.requestPointerLock();
}

$('solo').onclick = () => start('solo');
$('host').onclick = () => start('host');
$('join').onclick = () => start('client');
$('code').onkeydown = (e) => { if (e.key === 'Enter') start('client'); };
$('vr').onclick = enterVR;
$('flat').onclick = enterFlat;
$('leave').onclick = () => leave();
$('resume').onclick = () => renderer.domElement.requestPointerLock();
$('tomenu').onclick = () => { input.setMode('none'); spawnView(); showMenu(); };
$('reset').onclick = () => {
  if (game.role !== 'menu') { status('Leave the game first', true); return; }
  if (confirm('Wipe your shop and start over?')) { clearSave(); status('Save wiped. Fresh shop next time you play.'); }
};
renderer.domElement.addEventListener('click', () => {
  if (input.mode === 'flat' && document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock();
});
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  $('paused').hidden = locked || input.mode !== 'flat';
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
addEventListener('beforeunload', () => { if (game.sim) game.sim.save(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game.sim) game.sim.save(); });

// ---------- toasts ----------
const toasts = [];
let toastT = 0, toastMsg = '';
function toast(txt) {
  toasts.push(txt);
  if (toasts.length > 4) toasts.shift();
}
const _hp = new THREE.Vector3(), _hf = new THREE.Vector3(), _tp = new THREE.Vector3();
function updateToast(dt) {
  toastT -= dt;
  if (toastT <= 0) {
    toastMsg = toasts.length ? toasts.shift() : '';
    toastT = toastMsg ? 3.2 : 0;
  }
  const vr = input.mode === 'vr';
  toast3d.msg = vr ? toastMsg : '';
  toast3d.mesh.visible = vr && !!toastMsg;
  $('toast').textContent = toastMsg;
  $('toast').hidden = !toastMsg || vr;
  if (vr && toastMsg) {
    camera.getWorldPosition(_hp);
    camera.getWorldDirection(_hf);
    _tp.copy(_hp).addScaledVector(_hf, 1.1);
    _tp.y -= 0.32;
    toast3d.mesh.position.lerp(_tp, toast3d.mesh.userData.on ? 1 - Math.exp(-4 * dt) : 1);
    toast3d.mesh.lookAt(_hp);
    toast3d.mesh.userData.on = true;
  } else toast3d.mesh.userData.on = false;
}

// ---------- loop ----------
let last = performance.now();
let netT = 0, poseT = 0, hudT = 0, orbit = 0;
const _lp = new THREE.Vector3(), _ld = new THREE.Vector3();
let netEvents = [];

renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const playing = game.role !== 'menu';

  if (!playing && input.mode === 'none') {
    orbit += dt * 0.07;
    rig.position.set(0, 0, 0);
    rig.rotation.set(0, 0, 0);
    camera.position.set(Math.sin(orbit) * 3.0, 2.3, Math.cos(orbit) * 2.4 + 0.3);
    camera.lookAt(0, 1.0, -1.2);
  }

  input.update(dt);
  scene.updateMatrixWorld();

  if (game.sim) {
    game.sim.update(dt);
    const evs = game.sim.events;
    game.sim.events = [];
    for (const e of evs) handleEvent(e);
    if (game.net) netEvents.push(...evs);
  }

  avatars.sync(game.playerList(), dt);
  scene.updateMatrixWorld();
  if (playing && input.mode !== 'none') interact.update(dt);
  view.update(game.world, dt);
  shelves.sync(game.world);
  for (const p of panels) p.refresh(game);
  updateToast(dt);

  camera.getWorldPosition(_lp);
  camera.getWorldDirection(_ld);
  sfx.listener(_lp, _ld);

  // networking
  if (playing && input.mode !== 'none') {
    poseT -= dt;
    if (poseT <= 0) {
      poseT = 1 / 15;
      const pose = input.pose();
      if (game.role === 'client') game.net.send({ t: 'pose', p: pose });
      else if (game.players.has(game.me)) game.players.get(game.me).pose = pose;
    }
  }
  if (game.role === 'host' && game.net) {
    netT -= dt;
    if (netT <= 0) {
      netT = 1 / 12;
      game.net.broadcast(snapshot(netEvents));
      netEvents = [];
    }
  }
  if (game.role === 'client' && now - game.lastSnap > 10000) leave('Lost connection to the host');

  if (input.mode === 'flat') {
    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.1;
      const w = game.world;
      $('hud-money').textContent = money(w.money);
      $('hud-time').textContent = `Day ${w.day} · ${clock(w.time)}`;
      $('hud-open').textContent = w.over ? 'DAY OVER' : w.open ? 'OPEN' : w.closing ? 'CLOSING' : 'CLOSED';
      $('hud-open').className = w.open ? 'open' : '';
      $('tip').textContent = interact.tip;
      $('room-tag').textContent = game.roomCode ? `room ${game.roomCode} · ${game.players.size} playing` : '';
    }
  }

  renderer.render(scene, camera);
});

showMenu();
