import * as THREE from 'three';
import { PRODUCTS } from './config.js';
import { SCANNER } from './store.js';
import { entSize } from './sim.js';
import { canvasTex, FONT, rrect, r2, r3, yawOf } from './util.js';

const _a = new THREE.Vector3();
const _c = new THREE.Vector3();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

function makeLabel() {
  const { ctx, tex } = canvasTex(256, 64);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(0.18, 0.045, 1);
  sprite.renderOrder = 8;
  sprite.visible = false;
  return { ctx, tex, sprite, txt: '' };
}

function setLabel(l, txt) {
  if (txt === l.txt) return;
  l.txt = txt;
  const ctx = l.ctx;
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(20,36,34,0.85)';
  rrect(ctx, 2, 2, 252, 60, 18);
  ctx.fill();
  ctx.fillStyle = '#fff4d6';
  ctx.font = `900 34px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(txt, 128, 34);
  l.tex.needsUpdate = true;
}

export class Interact {
  constructor(game) {
    this.g = game;
    this.rc = new THREE.Raycaster();
    this.repeat = [0, 0];
    this.ghost = [null, null];
    this.pendingRelease = [false, false];
    this.scanned = new Set();
    this.tip = '';
    this.labels = [makeLabel(), makeLabel()];
    for (const l of this.labels) game.scene.add(l.sprite);
  }

  heldElsewhere(id, h) {
    const o = this.g.localHold[1 - h];
    return !!(o && o.id === id);
  }

  reconcile() {
    const g = this.g, w = g.world, now = performance.now();
    for (let h = 0; h < 2; h++) {
      const lh = g.localHold[h];
      if (lh) {
        const e = w.ents.find((x) => x.id === lh.id);
        if (!e || (e.hold && e.hold.pl !== g.me) || (!e.hold && now - lh.t > 1200)) g.localHold[h] = null;
      } else {
        // the server handed us something (taking from a shelf goes this way)
        const e = w.ents.find((x) => x.hold && x.hold.pl === g.me && x.hold.h === h && !g.released.has(x.id));
        if (e) {
          g.localHold[h] = { id: e.id, o: e.hold.o, t: now };
          this.clearGhost(h);
        }
      }
      if (this.ghost[h] && now - this.ghost[h].userData.t > 1500) this.clearGhost(h);
    }
    for (const [id, r] of g.released) if (now - r.t > 2000) g.released.delete(id);
    if (this.scanned.size > 50) this.scanned.clear();
  }

  update(dt) {
    const g = this.g;
    this.reconcile();
    const hands = g.input.activeHands();
    let tip = '';
    for (let h = 0; h < 2; h++) {
      const hs = hands[h];
      if (hs && hs.active) {
        const t = this.hand(h, hs, dt);
        if (hs.side === 'flat') tip = t || '';
      } else this.idle(h);
    }
    this.tip = tip;
  }

  idle(h) {
    const g = this.g;
    g.shelves.highlight(h, -1);
    for (const p of g.panels) p.hover[h] = null;
    const hs = g.input.hands[h];
    hs.laser.visible = false;
    hs.dot.visible = false;
    this.labels[h].sprite.visible = false;
  }

  hand(h, hs, dt) {
    const g = this.g, w = g.world, flat = hs.side === 'flat';
    const lh = g.localHold[h];
    if (this.pendingRelease[h] && lh) {
      this.pendingRelease[h] = false;
      this.release(h, hs);
      return '';
    }
    const heldMesh = lh ? g.view.ents.get(lh.id) : null;
    const held = heldMesh ? heldMesh.userData.e : null;
    const reach = flat ? 3.2 : 6;

    const ui = this.pickPanel(hs.ray, flat ? 4 : 6);
    for (const p of g.panels) {
      const id = ui && ui.panel === p && ui.btn ? ui.btn.id : null;
      p.hover[h] = id;
    }

    // box in hand: which shelf section would it go into
    let sec = -1, secOk = false;
    if (held && held.k === 'b') {
      _c.copy(heldMesh.position);
      _c.y += entSize(held)[1] / 2;
      if (!flat) {
        const near = g.shelves.around(_c, 0.22);
        if (near.length) sec = near[0].i;
      }
      if (sec < 0 && !ui) {
        const r = g.shelves.rayHit(hs.ray.origin, hs.ray.dir, flat ? 3.2 : 2.2);
        if (r) sec = r.i;
      }
      secOk = sec >= 0 && held.n > 0 && g.shelves.accepts(w, sec, held.p);
    }
    g.shelves.highlight(h, sec, secOk);

    // trigger (with auto repeat while held down)
    const fire = hs.triggerPressed;
    let rep = false;
    if (hs.triggerDown && !fire) {
      this.repeat[h] += dt;
      if (this.repeat[h] > 0.35) { this.repeat[h] -= 0.1; rep = true; }
    } else if (!hs.triggerDown) this.repeat[h] = 0;
    if (fire || rep) {
      if (ui && ui.btn) {
        if (fire || ui.btn.repeat) {
          if (ui.btn.fn) ui.btn.fn();
          ui.panel.key = null;
          g.sfx.play('click');
          g.input.pulse(h, 0.3, 20);
        }
      } else if (held && held.k === 'b' && sec >= 0) {
        if (secOk) {
          g.act({ a: 'place', id: held.id, s: sec });
          g.input.pulse(h, 0.45, 25);
        } else if (fire) {
          g.sfx.play('err');
          g.input.pulse(h, 0.8, 60);
        }
      } else if (fire && held && held.cust && this.aimScanner(hs.ray)) {
        this.scan(h, held.id);
      } else if (fire && flat && !held) {
        const hit = this.rayEnt(hs.ray, reach, h);
        if (hit && hit.e.cust) this.scan(h, hit.e.id);
      }
    }

    // grip
    if (flat) {
      if (hs.gripPressed) {
        if (lh) this.release(h, hs);
        else this.grab(h, hs, true);
      }
    } else {
      if (hs.gripPressed && !lh && !this.ghost[h]) this.grab(h, hs, false);
      if (hs.gripReleased) {
        if (lh) this.release(h, hs);
        else if (this.ghost[h]) this.pendingRelease[h] = true;
      }
    }

    // swipe customer items over the scanner
    if (held && held.cust && !this.scanned.has(held.id)) {
      _c.copy(heldMesh.position);
      _c.y += entSize(held)[1] / 2;
      if (_c.distanceTo(SCANNER) < 0.17) this.scan(h, held.id);
    }

    // label over a held box in VR so you know what's left
    const label = this.labels[h];
    if (!flat && held && held.k === 'b') {
      setLabel(label, held.n > 0 ? `${PRODUCTS[held.p].short} x${held.n}` : 'EMPTY');
      label.sprite.visible = true;
      label.sprite.position.copy(heldMesh.position);
      label.sprite.position.y += entSize(held)[1] + 0.07;
    } else label.sprite.visible = false;

    if (!flat) this.laser(h, hs, ui, held);
    return flat ? this.tooltip(hs, ui, held, sec, secOk) : '';
  }

  laser(h, hs, ui, held) {
    let len = 0, color = 0xffffff;
    if (ui) { len = ui.dist; color = ui.btn ? 0xffd54a : 0xffffff; }
    else if (held && held.cust && this.aimScanner(hs.ray)) { len = hs.ray.origin.distanceTo(SCANNER); color = 0xff6b6b; }
    else if (!held) {
      const hit = this.rayEnt(hs.ray, 6, h);
      if (hit) { len = hit.dist; color = 0x7fdcff; }
      else {
        const sh = this.g.shelves.rayHit(hs.ray.origin, hs.ray.dir, 1.4);
        if (sh && this.g.world.sections[sh.i] && this.g.world.sections[sh.i].n > 0) { len = sh.dist; color = 0x7fdcff; }
      }
    }
    hs.laser.visible = len > 0;
    hs.dot.visible = len > 0;
    if (len > 0) {
      hs.laser.scale.z = len;
      hs.laser.material.color.setHex(color);
      hs.dot.material.color.setHex(color);
      hs.dot.position.copy(hs.ray.origin).addScaledVector(hs.ray.dir, len);
    }
  }

  tooltip(hs, ui, held, sec, secOk) {
    const w = this.g.world;
    if (ui && ui.btn) return 'Click to press';
    if (held) {
      const name = PRODUCTS[held.p].name;
      if (held.k === 'b') {
        if (held.n <= 0) return 'Empty box. Toss it in the trash can   [E] drop';
        if (sec >= 0) return secOk ? `[Click] stock shelf (${held.n} left)   [E] drop` : 'That shelf is full or has something else on it';
        return `${name} box, ${held.n} left. Look at a shelf and click   [E] drop`;
      }
      if (held.cust) return 'Look at the scanner and click to scan   [E] put back';
      return `${name}. Drop it on a shelf to stock it   [E] drop`;
    }
    const hit = this.rayEnt(hs.ray, 3.2, 1);
    if (hit) {
      const e = hit.e;
      if (e.cust) return '[Click] scan   [E] pick up';
      return `[E] pick up ${PRODUCTS[e.p].name}${e.k === 'b' ? ` box (${e.n})` : ''}`;
    }
    const sh = this.g.shelves.rayHit(hs.ray.origin, hs.ray.dir, 3.2);
    if (sh && w.sections[sh.i] && w.sections[sh.i].n > 0) return `[E] take a ${PRODUCTS[w.sections[sh.i].p].name}`;
    return '';
  }

  pickPanel(ray, far) {
    this.rc.set(ray.origin, ray.dir);
    this.rc.far = far;
    const hits = this.rc.intersectObjects(this.g.panelMeshes, false);
    if (!hits.length) return null;
    const hit = hits[0];
    const panel = hit.object.userData.panel;
    return { panel, btn: hit.uv ? panel.hit(hit.uv) : null, dist: hit.distance };
  }

  rayEnt(ray, maxDist, h) {
    let best = null;
    for (const m of this.g.view.ents.values()) {
      const e = m.userData.e;
      if (!e || e.hold || this.heldElsewhere(e.id, h) || (this.g.localHold[h] && this.g.localHold[h].id === e.id)) continue;
      const size = entSize(e);
      _c.copy(m.position);
      _c.y += size[1] / 2;
      const r = Math.max(size[0], size[1], size[2]) * 0.5 + 0.02;
      _v.copy(_c).sub(ray.origin);
      const t = _v.dot(ray.dir);
      if (t < 0 || t > maxDist) continue;
      if (_v.lengthSq() - t * t > r * r) continue;
      if (!best || t < best.dist) best = { e, m, dist: t };
    }
    return best;
  }

  aimScanner(ray) {
    _v.copy(SCANNER).sub(ray.origin);
    const t = _v.dot(ray.dir);
    if (t < 0 || t > 3) return false;
    return _v.lengthSq() - t * t < 0.15 * 0.15;
  }

  relOffset(anchor, mesh) {
    anchor.updateWorldMatrix(true, false);
    mesh.updateWorldMatrix(true, false);
    _m.copy(anchor.matrixWorld).invert().multiply(mesh.matrixWorld);
    _m.decompose(_p, _q, _s);
    return [_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, _q.w].map((v) => +v.toFixed(4));
  }

  defaultOffset(e, flat) {
    const [, hgt, d] = entSize(e);
    if (flat) return e.k === 'b' ? [0, -hgt / 2 - 0.03, -0.08, 0, 0, 0, 1] : [0, -hgt / 2, 0, 0, 0, 0, 1];
    return e.k === 'b' ? [0, -hgt * 0.55, -d / 2 - 0.03, 0, 0, 0, 1] : [0, -hgt / 2, -0.035, 0, 0, 0, 1];
  }

  grab(h, hs, flat) {
    const g = this.g, w = g.world;
    const anchor = g.input.anchor(h);
    anchor.updateWorldMatrix(true, false);
    anchor.getWorldPosition(_a);
    let pick = null;
    if (!flat) {
      // something right in the hand?
      let bd = 0.08;
      for (const m of g.view.ents.values()) {
        const e = m.userData.e;
        if (!e || e.hold || this.heldElsewhere(e.id, h)) continue;
        const size = entSize(e);
        _c.copy(m.position);
        _c.y += size[1] / 2;
        const d = _a.distanceTo(_c) - Math.max(size[0], size[1], size[2]) * 0.5;
        if (d < bd) { bd = d; pick = { e, m }; }
      }
      if (!pick) {
        const s = g.shelves.around(_a, 0.06).find((x) => w.sections[x.i] && w.sections[x.i].n > 0);
        if (s) pick = { sec: s.i };
      }
    }
    if (!pick) {
      // reach out with the laser
      const hit = this.rayEnt(hs.ray, flat ? 3.2 : 6, h);
      const sh = g.shelves.rayHit(hs.ray.origin, hs.ray.dir, flat ? 3.2 : 1.4);
      const shOk = sh && w.sections[sh.i] && w.sections[sh.i].n > 0;
      if (hit && (!shOk || hit.dist <= sh.dist + 0.05)) pick = { e: hit.e, m: hit.m, far: true };
      else if (shOk) pick = { sec: sh.i, far: true };
    }
    if (!pick) return;
    if (pick.e) {
      const o = pick.far ? this.defaultOffset(pick.e, flat) : this.relOffset(anchor, pick.m);
      g.localHold[h] = { id: pick.e.id, o, t: performance.now() };
      g.act({ a: 'grab', id: pick.e.id, h, o });
    } else {
      const p = w.sections[pick.sec].p;
      const o = this.defaultOffset({ k: 'i', p }, flat);
      this.showGhost(h, p, o);
      g.act({ a: 'take', s: pick.sec, h, o });
    }
    g.sfx.play('grab');
    g.input.pulse(h, 0.4, 25);
  }

  release(h, hs) {
    const g = this.g;
    const lh = g.localHold[h];
    g.localHold[h] = null;
    this.clearGhost(h);
    if (!lh) return;
    const m = g.view.ents.get(lh.id);
    if (!m) return;
    m.updateWorldMatrix(true, false);
    let v = null;
    if (hs.side !== 'flat' && hs.vel.length() > 0.9) v = [r2(hs.vel.x), r2(hs.vel.y), r2(hs.vel.z)];
    if (!g.isHost) g.released.set(lh.id, { p: m.position.clone(), q: m.quaternion.clone(), t: performance.now() });
    g.act({ a: 'rel', id: lh.id, x: r3(m.position.x), y: r3(Math.max(0, m.position.y)), z: r3(m.position.z), ry: r3(yawOf(m.quaternion)), v });
    g.sfx.play('drop');
    g.input.pulse(h, 0.2, 15);
  }

  scan(h, id) {
    if (this.scanned.has(id)) return;
    this.scanned.add(id);
    this.g.act({ a: 'scan', id });
    this.g.input.pulse(h, 0.7, 40);
  }

  showGhost(h, p, o) {
    this.clearGhost(h);
    const m = new THREE.Mesh(this.g.view.productGeos[p], this.g.view.productMat);
    m.position.set(o[0], o[1], o[2]);
    m.quaternion.set(o[3], o[4], o[5], o[6]);
    m.userData.t = performance.now();
    this.g.input.anchor(h).add(m);
    this.ghost[h] = m;
  }

  clearGhost(h) {
    const m = this.ghost[h];
    if (m && m.parent) m.parent.remove(m);
    this.ghost[h] = null;
  }
}
