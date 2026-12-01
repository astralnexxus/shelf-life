import * as THREE from 'three';
import { PRODUCTS } from './config.js';
import { productGeo, boxGeo, makeLabelAtlas, personLook, personGeos } from './art.js';
import { BUB, ST } from './sim.js';
import { canvasTex, FONT, rrect, damp, angDiff } from './util.js';

const Y = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();

function bubbleTex(kind) {
  const { ctx, tex } = canvasTex(128, 128);
  ctx.fillStyle = '#ffffff';
  rrect(ctx, 8, 8, 112, 92, 26);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(50, 98);
  ctx.lineTo(64, 122);
  ctx.lineTo(78, 98);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const t = (s, c, size = 64) => { ctx.fillStyle = c; ctx.font = `900 ${size}px ${FONT}`; ctx.fillText(s, 64, 58); };
  switch (kind) {
    case BUB.HAPPY:
      ctx.fillStyle = '#e8435a';
      ctx.beginPath();
      ctx.moveTo(64, 84);
      ctx.bezierCurveTo(20, 56, 34, 18, 64, 40);
      ctx.bezierCurveTo(94, 18, 108, 56, 64, 84);
      ctx.fill();
      break;
    case BUB.PRICEY: t('$$$', '#d63031', 44); break;
    case BUB.EMPTY: t('OUT', '#e17f00', 40); break;
    case BUB.MISSING: t('?', '#2e86de'); break;
    case BUB.WAIT:
      ctx.strokeStyle = '#e17f00';
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(64, 54, 30, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(64, 54); ctx.lineTo(64, 34); ctx.moveTo(64, 54); ctx.lineTo(80, 62); ctx.stroke();
      break;
    case BUB.ANGRY: t('!!', '#d63031'); break;
    case BUB.MEH: t('...', '#8b857b', 54); break;
  }
  return tex;
}

export class View {
  constructor(game) {
    this.g = game;
    this.scene = game.scene;
    this.productGeos = PRODUCTS.map(productGeo);
    this.atlas = makeLabelAtlas();
    this.boxGeos = PRODUCTS.map((p, i) => boxGeo(p, this.atlas, i));
    this.productMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.boxMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: this.atlas.tex });
    this.personMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.ents = new Map();
    this.custs = new Map();
    this.pops = [];
    this.bubbles = {};
    for (const k of Object.values(BUB)) if (k) this.bubbles[k] = new THREE.SpriteMaterial({ map: bubbleTex(k), depthWrite: false });
    const basket = [];
    basket.push(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.2), new THREE.MeshLambertMaterial({ color: 0xd63031 })));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 14, Math.PI), new THREE.MeshLambertMaterial({ color: 0x333333 }));
    handle.position.y = 0.07;
    basket.push(handle);
    this.basketParts = basket;
    this.cashier = null;
  }

  // where an entity is attached when somebody holds it
  holdAnchor(e) {
    const g = this.g;
    for (let h = 0; h < 2; h++) {
      const lh = g.localHold[h];
      if (lh && lh.id === e.id && (!e.hold || e.hold.pl === g.me)) return { obj: g.input.anchor(h), o: lh.o };
    }
    if (!e.hold) return null;
    if (e.hold.pl === g.me) return null; // we let go of it, server hasn't caught up
    const obj = g.avatars.anchor(e.hold.pl, e.hold.h);
    return obj ? { obj, o: e.hold.o } : null;
  }

  syncEnts(w, dt) {
    const g = this.g;
    const seen = new Set();
    for (const e of w.ents) {
      seen.add(e.id);
      let m = this.ents.get(e.id);
      const key = e.k + e.p;
      if (!m || m.userData.key !== key) {
        if (m) this.scene.remove(m);
        const isBox = e.k === 'b';
        m = new THREE.Mesh(isBox ? this.boxGeos[e.p] : this.productGeos[e.p], isBox ? this.boxMat : this.productMat);
        m.userData = { key, id: e.id, fresh: true };
        this.scene.add(m);
        this.ents.set(e.id, m);
      }
      m.userData.e = e;
      const rel = g.released.get(e.id);
      if (rel) {
        if (e.hold && e.hold.pl === g.me) {
          m.position.copy(rel.p);
          m.quaternion.copy(rel.q);
          continue;
        }
        g.released.delete(e.id);
        m.userData.fresh = false;
      }
      const at = this.holdAnchor(e);
      if (at) {
        const o = at.o;
        _p.set(o[0], o[1], o[2]);
        _q.set(o[3], o[4], o[5], o[6]);
        _m.compose(_p, _q, ONE);
        _m2.multiplyMatrices(at.obj.matrixWorld, _m);
        _m2.decompose(m.position, m.quaternion, _s);
        continue;
      }
      _q.setFromAxisAngle(Y, e.ry);
      _p.set(e.x, e.y, e.z);
      // host has the real numbers every frame so no smoothing there
      if (g.isHost || m.userData.fresh || m.position.distanceToSquared(_p) > 2.5) {
        m.position.copy(_p);
        m.quaternion.copy(_q);
      } else {
        const k = 1 - Math.exp(-14 * dt);
        m.position.lerp(_p, k);
        m.quaternion.slerp(_q, k);
      }
      m.userData.fresh = false;
    }
    for (const [id, m] of this.ents) {
      if (!seen.has(id)) {
        this.scene.remove(m);
        this.ents.delete(id);
      }
    }
  }

  makePerson(seed, apron) {
    const look = personLook(seed);
    const geos = personGeos(look, apron);
    const mat = this.personMat;
    const root = new THREE.Group();
    root.scale.setScalar(look.height);
    const body = new THREE.Group();
    root.add(body);
    const torso = new THREE.Mesh(geos.torso, mat);
    torso.scale.x = look.wide;
    const head = new THREE.Mesh(geos.head, mat);
    head.position.y = 1.62;
    const limb = (geo, x, y) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      pivot.add(new THREE.Mesh(geo, mat));
      body.add(pivot);
      return pivot;
    };
    body.add(torso, head);
    const armL = limb(geos.arm, -0.22 * look.wide, 1.38);
    const armR = limb(geos.arm, 0.22 * look.wide, 1.38);
    const legL = limb(geos.leg, -0.085, 0.84);
    const legR = limb(geos.leg, 0.085, 0.84);
    const basket = new THREE.Group();
    for (const p of this.basketParts) basket.add(p.clone());
    basket.position.set(0, -0.62, 0.06);
    basket.visible = false;
    armR.add(basket);
    const bubble = new THREE.Sprite(this.bubbles[BUB.HAPPY]);
    bubble.scale.set(0.34, 0.34, 1);
    bubble.position.y = 2.1;
    bubble.visible = false;
    root.add(bubble);
    this.scene.add(root);
    return { root, body, head, armL, armR, legL, legR, basket, bubble, geos, phase: Math.random() * 6, amp: 0, t: 0 };
  }

  disposePerson(v) {
    this.scene.remove(v.root);
    for (const k of ['head', 'torso', 'arm', 'leg']) v.geos[k].dispose();
  }

  animPerson(v, walking, dt, moved) {
    v.amp = damp(v.amp, walking ? 1 : 0, 8, dt);
    v.phase += moved * 6.5;
    const s = Math.sin(v.phase) * v.amp;
    v.legL.rotation.x = s * 0.55;
    v.legR.rotation.x = -s * 0.55;
    v.armL.rotation.x = -s * 0.45;
    v.armR.rotation.x = v.basket.visible ? -0.15 : s * 0.45;
    v.body.position.y = Math.abs(Math.cos(v.phase)) * 0.025 * v.amp;
    // idle sway so nobody stands perfectly still
    v.t += dt;
    v.head.rotation.y = Math.sin(v.t * 0.7 + v.phase) * 0.15 * (1 - v.amp);
  }

  syncCusts(w, dt) {
    const g = this.g;
    const seen = new Set();
    for (const c of w.custs) {
      seen.add(c.id);
      let v = this.custs.get(c.id);
      if (!v) {
        v = this.makePerson(c.seed);
        v.root.position.set(c.x, 0, c.z);
        v.root.rotation.y = c.ry;
        this.custs.set(c.id, v);
      }
      const px = v.root.position.x, pz = v.root.position.z;
      if (g.isHost) {
        v.root.position.set(c.x, 0, c.z);
        v.root.rotation.y = c.ry;
      } else {
        v.root.position.x = damp(px, c.x, 10, dt);
        v.root.position.z = damp(pz, c.z, 10, dt);
        v.root.rotation.y += angDiff(v.root.rotation.y, c.ry) * (1 - Math.exp(-10 * dt));
      }
      const moved = Math.hypot(v.root.position.x - px, v.root.position.z - pz) / v.root.scale.x;
      v.basket.visible = c.basket > 0;
      this.animPerson(v, c.walk, dt, moved);
      if (c.bub) {
        v.bubble.visible = true;
        v.bubble.material = this.bubbles[c.bub] || v.bubble.material;
        v.bubble.position.y = 2.1 + Math.sin(performance.now() / 250) * 0.03;
      } else v.bubble.visible = false;
      v.st = c.st;
    }
    for (const [id, v] of this.custs) {
      if (!seen.has(id)) {
        this.disposePerson(v);
        this.custs.delete(id);
      }
    }
    // hired help behind the counter
    if (w.cashier && !this.cashier) {
      this.cashier = this.makePerson(424242, 0x2f8f83);
      this.cashier.root.position.set(2.0, 0, 2.95);
      this.cashier.root.rotation.y = Math.PI;
    } else if (!w.cashier && this.cashier) {
      this.disposePerson(this.cashier);
      this.cashier = null;
    }
    if (this.cashier) {
      const busy = w.custs.some((c) => c.st === ST.PAY);
      this.animPerson(this.cashier, false, dt, 0);
      this.cashier.armR.rotation.x = busy ? -0.9 + Math.sin(performance.now() / 180) * 0.25 : 0;
    }
  }

  popText(txt, pos, color = '#ffffff') {
    const { ctx, tex } = canvasTex(256, 64);
    ctx.font = `900 44px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(txt, 128, 34);
    ctx.fillStyle = color;
    ctx.fillText(txt, 128, 34);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    s.renderOrder = 9;
    s.scale.set(0.22, 0.055, 1);
    s.position.set(pos[0], pos[1], pos[2]);
    this.scene.add(s);
    this.pops.push({ s, t: 0 });
    if (this.pops.length > 12) this.killPop(this.pops.shift());
  }

  killPop(p) {
    this.scene.remove(p.s);
    p.s.material.map.dispose();
    p.s.material.dispose();
  }

  update(w, dt) {
    this.syncEnts(w, dt);
    this.syncCusts(w, dt);
    for (const p of this.pops) {
      p.t += dt;
      p.s.position.y += dt * 0.3;
      p.s.material.opacity = Math.max(0, 1 - Math.max(0, p.t - 0.7) / 0.7);
    }
    while (this.pops.length && this.pops[0].t > 1.4) this.killPop(this.pops.shift());
  }

  // world pose of an entity's mesh, used when a player drops out while holding stuff
  entPose(id) {
    const m = this.ents.get(id);
    return m ? { x: m.position.x, y: Math.max(0, m.position.y), z: m.position.z } : null;
  }
}
