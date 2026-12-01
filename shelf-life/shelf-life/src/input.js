import * as THREE from 'three';
import { makeHand } from './art.js';

const Y = new THREE.Vector3(0, 1, 0);
const _head = new THREE.Vector3();
const _f = new THREE.Vector3();
const _q = new THREE.Quaternion();

function handState(side) {
  return {
    side, active: false, ctrl: null, src: null,
    anchor: new THREE.Group(),
    ray: { origin: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1) },
    trigger: 0, grip: 0,
    triggerDown: false, gripDown: false,
    triggerPressed: false, triggerReleased: false, gripPressed: false, gripReleased: false,
    stick: { x: 0, y: 0 },
    vel: new THREE.Vector3(), hist: [],
    laser: null, dot: null, mesh: null,
  };
}

export class Input {
  constructor(game) {
    this.g = game;
    this.mode = 'none';
    this.hands = [handState('left'), handState('right')];
    this.flat = handState('flat');
    this.turnLatch = false;
    this.keys = new Set();
    this.yaw = 0;
    this.pitch = 0;
    this.mouse = { left: false, leftPressed: false };
    this.flatGrip = false;

    const { renderer, rig, camera } = game;
    const laserGeo = new THREE.BoxGeometry(0.003, 0.003, 1).translate(0, 0, -0.5);
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false });
    const dotGeo = new THREE.SphereGeometry(0.009, 8, 6);
    for (let i = 0; i < 2; i++) {
      const c = renderer.xr.getController(i);
      rig.add(c);
      c.addEventListener('connected', (ev) => {
        const src = ev.data;
        if (!src || src.hand || !src.gamepad) return; // controllers only
        const h = this.hands[src.handedness === 'left' ? 0 : 1];
        h.ctrl = c;
        h.src = src;
        c.add(h.anchor);
        c.add(h.laser);
        c.userData.h = h;
      });
      c.addEventListener('disconnected', () => {
        const h = c.userData.h;
        if (h && h.ctrl === c) {
          h.ctrl = null;
          h.src = null;
          h.active = false;
          c.remove(h.anchor);
          c.remove(h.laser);
        }
        c.userData.h = null;
      });
    }
    this.hands.forEach((h, i) => {
      // palm sits a bit behind and under where the controller ray starts
      h.anchor.position.set(0, -0.015, 0.06);
      h.laser = new THREE.Mesh(laserGeo, laserMat.clone());
      h.laser.visible = false;
      h.dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      h.dot.visible = false;
      game.scene.add(h.dot);
      h.mesh = makeHand(0xf4f1ea, i === 0, new THREE.MeshLambertMaterial({ vertexColors: true }));
      h.anchor.add(h.mesh);
    });
    // desktop "hand" floats in front of the camera
    this.flat.anchor.position.set(0.2, -0.22, -0.55);
    camera.add(this.flat.anchor);
    camera.rotation.order = 'YXZ';

    const dom = renderer.domElement;
    addEventListener('keydown', (e) => {
      if (this.mode !== 'flat') return;
      if (e.code === 'KeyE' && !e.repeat) this.flatGrip = true;
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    dom.addEventListener('mousedown', (e) => {
      if (this.mode !== 'flat' || document.pointerLockElement !== dom) return;
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) this.flatGrip = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (this.mode !== 'flat' || document.pointerLockElement !== dom) return;
      const s = 0.0022 * (game.settings.sens || 1);
      this.yaw -= e.movementX * s;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * s));
    });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = false; });
  }

  setMode(mode) {
    this.mode = mode;
    const { rig, camera } = this.g;
    if (mode === 'flat') {
      this.yaw = rig.rotation.y;
      this.pitch = 0;
      camera.position.set(0, 1.65, 0);
      camera.rotation.set(0, 0, 0);
    }
    if (mode === 'vr') {
      camera.position.set(0, 0, 0);
      camera.rotation.set(0, 0, 0);
    }
    for (const h of this.hands) { h.laser.visible = false; h.dot.visible = false; }
  }

  anchor(h) {
    return this.mode === 'flat' ? this.flat.anchor : this.hands[h].anchor;
  }

  activeHands() {
    if (this.mode === 'vr') return this.hands;
    if (this.mode === 'flat') return [null, this.flat];
    return [null, null];
  }

  pulse(h, strength, ms) {
    if (this.mode !== 'vr') return;
    const hs = this.hands[h];
    const act = hs && hs.src && hs.src.gamepad && hs.src.gamepad.hapticActuators && hs.src.gamepad.hapticActuators[0];
    if (act && act.pulse) {
      try { act.pulse(strength, ms); } catch (e) { /* some runtimes throw if busy */ }
    }
  }

  edges(h, trig, grip) {
    const td = h.triggerDown ? trig > 0.35 : trig > 0.6;
    const gd = h.gripDown ? grip > 0.35 : grip > 0.6;
    h.triggerPressed = td && !h.triggerDown;
    h.triggerReleased = !td && h.triggerDown;
    h.gripPressed = gd && !h.gripDown;
    h.gripReleased = !gd && h.gripDown;
    h.triggerDown = td;
    h.gripDown = gd;
    h.trigger = trig;
    h.grip = grip;
  }

  trackVel(h, dt) {
    h.anchor.getWorldPosition(_f);
    h.hist.push({ p: _f.clone(), dt });
    if (h.hist.length > 6) h.hist.shift();
    if (h.hist.length >= 2) {
      let t = 0;
      for (let i = 1; i < h.hist.length; i++) t += h.hist[i].dt;
      h.vel.copy(h.hist[h.hist.length - 1].p).sub(h.hist[0].p).divideScalar(Math.max(t, 1e-3));
    }
  }

  update(dt) {
    const { camera } = this.g;
    if (this.mode === 'vr') {
      for (const h of this.hands) {
        const gp = h.src && h.src.gamepad;
        h.active = !!(h.ctrl && gp);
        const b = gp ? gp.buttons : [];
        this.edges(h, b[0] ? b[0].value : 0, b[1] ? b[1].value : 0);
        const ax = gp ? gp.axes : [];
        h.stick.x = ax.length >= 4 ? ax[2] : 0;
        h.stick.y = ax.length >= 4 ? ax[3] : 0;
        if (h.ctrl) {
          h.ctrl.getWorldPosition(h.ray.origin);
          h.ray.dir.set(0, 0, -1).applyQuaternion(h.ctrl.getWorldQuaternion(_q));
        }
        h.mesh.visible = h.active;
        if (h.mesh.userData.curl) h.mesh.userData.curl(Math.max(h.grip, h.trigger * 0.35));
        this.trackVel(h, dt);
      }
      this.locomotion(dt);
    } else if (this.mode === 'flat') {
      const h = this.flat;
      h.active = true;
      this.g.rig.rotation.y = this.yaw;
      camera.rotation.set(this.pitch, 0, 0);
      const trig = this.mouse.left ? 1 : 0;
      this.edges(h, trig, 0);
      h.triggerPressed = this.mouse.leftPressed;
      this.mouse.leftPressed = false;
      h.gripPressed = this.flatGrip;
      this.flatGrip = false;
      camera.updateMatrixWorld();
      camera.getWorldPosition(h.ray.origin);
      camera.getWorldDirection(h.ray.dir);
      this.walkFlat(dt);
    }
  }

  locomotion(dt) {
    const { camera, settings } = this.g;
    const L = this.hands[0].stick, R = this.hands[1].stick;
    camera.getWorldDirection(_f);
    _f.y = 0;
    if (_f.lengthSq() < 1e-4) _f.set(0, 0, -1);
    _f.normalize();
    if (Math.hypot(L.x, L.y) > 0.15) {
      const sp = 2.1 * dt;
      // stick forward is -y
      const dx = (-_f.z * L.x - _f.x * L.y) * sp;
      const dz = (_f.x * L.x - _f.z * L.y) * sp;
      this.tryMove(dx, dz);
    }
    if (settings.smoothTurn) {
      if (Math.abs(R.x) > 0.2) this.turn(-R.x * 2.4 * dt);
    } else {
      if (!this.turnLatch && Math.abs(R.x) > 0.7) {
        this.turnLatch = true;
        this.turn(-Math.sign(R.x) * Math.PI / 6);
      }
      if (Math.abs(R.x) < 0.3) this.turnLatch = false;
    }
  }

  turn(a) {
    const { camera, rig } = this.g;
    camera.getWorldPosition(_head);
    rig.position.sub(_head).applyAxisAngle(Y, a).add(_head);
    rig.rotation.y += a;
  }

  tryMove(dx, dz) {
    const { camera, rig, navP } = this.g;
    camera.getWorldPosition(_head);
    const stuck = !navP.open(_head.x, _head.z);
    const ok = (x, z) => stuck || navP.open(x, z);
    if (ok(_head.x + dx, _head.z + dz)) { rig.position.x += dx; rig.position.z += dz; }
    else if (ok(_head.x + dx, _head.z)) rig.position.x += dx;
    else if (ok(_head.x, _head.z + dz)) rig.position.z += dz;
  }

  walkFlat(dt) {
    const k = this.keys;
    let mx = 0, mz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) mz -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) mz += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (!mx && !mz) return;
    const len = Math.hypot(mx, mz);
    const sp = (k.has('ShiftLeft') || k.has('ShiftRight') ? 4.2 : 2.8) * dt;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const dx = ((mx * c + mz * s) / len) * sp;
    const dz = ((-mx * s + mz * c) / len) * sp;
    this.tryMove(dx, dz);
  }

  // pose packet for other players: head + both palms
  pose() {
    const { camera } = this.g;
    const out = [];
    const push = (o) => {
      o.getWorldPosition(_head);
      o.getWorldQuaternion(_q);
      out.push(+_head.x.toFixed(3), +_head.y.toFixed(3), +_head.z.toFixed(3), +_q.x.toFixed(3), +_q.y.toFixed(3), +_q.z.toFixed(3), +_q.w.toFixed(3));
    };
    push(camera);
    if (this.mode === 'vr') {
      push(this.hands[0].anchor);
      push(this.hands[1].anchor);
      out.push(1 | (this.hands[0].active ? 2 : 0) | (this.hands[1].active ? 4 : 0), +this.hands[0].grip.toFixed(2), +this.hands[1].grip.toFixed(2));
    } else {
      push(this.flat.anchor);
      push(this.flat.anchor);
      out.push(4, 0, 0);
    }
    return out;
  }
}
