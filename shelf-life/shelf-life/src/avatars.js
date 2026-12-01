import * as THREE from 'three';
import { PLAYER_COLORS } from './config.js';
import { avatarHeadGeo, avatarBodyGeo, makeHand } from './art.js';
import { canvasTex, FONT, rrect } from './util.js';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

function nameTag(name, color) {
  const { ctx, tex } = canvasTex(256, 64);
  ctx.fillStyle = 'rgba(20,24,30,0.75)';
  rrect(ctx, 2, 6, 252, 52, 22);
  ctx.fill();
  ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
  ctx.beginPath();
  ctx.arc(30, 32, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 30px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 50, 33);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  s.scale.set(0.4, 0.1, 1);
  return s;
}

// other players: floaty head, body that follows the head, two hands
export class Avatars {
  constructor(game) {
    this.g = game;
    this.list = new Map();
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  }

  create(p) {
    const color = PLAYER_COLORS[p.color % PLAYER_COLORS.length];
    const root = new THREE.Group();
    const head = new THREE.Mesh(avatarHeadGeo(color), this.mat);
    const body = new THREE.Mesh(avatarBodyGeo(color), this.mat);
    const tag = nameTag(p.name, color);
    const hands = [0, 1].map((i) => {
      const anchor = new THREE.Group();
      const mesh = makeHand(color, i === 0, this.mat);
      anchor.add(mesh);
      root.add(anchor);
      return { anchor, mesh, pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    });
    root.add(head, body, tag);
    this.g.scene.add(root);
    const a = { root, head, body, tag, hands, name: p.name, color: p.color, fresh: true, hp: new THREE.Vector3(), hq: new THREE.Quaternion() };
    this.list.set(p.id, a);
    return a;
  }

  remove(id) {
    const a = this.list.get(id);
    if (!a) return;
    this.g.scene.remove(a.root);
    a.head.geometry.dispose();
    a.body.geometry.dispose();
    a.tag.material.map.dispose();
    this.list.delete(id);
  }

  sync(players, dt) {
    const seen = new Set();
    for (const p of players) {
      if (p.id === this.g.me) continue;
      seen.add(p.id);
      let a = this.list.get(p.id);
      if (a && (a.name !== p.name || a.color !== p.color)) { this.remove(p.id); a = null; }
      if (!a) a = this.create(p);
      const pose = p.pose;
      if (!pose || pose.length < 24) { a.root.visible = false; continue; }
      a.root.visible = true;
      const k = a.fresh ? 1 : 1 - Math.exp(-16 * dt);
      a.fresh = false;
      a.head.position.lerp(a.hp.set(pose[0], pose[1], pose[2]), k);
      a.head.quaternion.slerp(a.hq.set(pose[3], pose[4], pose[5], pose[6]), k);
      // body hangs under the head and only follows its yaw
      _e.setFromQuaternion(a.head.quaternion, 'YXZ');
      a.body.position.set(a.head.position.x, a.head.position.y - 0.08, a.head.position.z);
      a.body.rotation.set(0, _e.y, 0);
      a.tag.position.set(a.head.position.x, a.head.position.y + 0.32, a.head.position.z);
      const flags = pose[21];
      for (let i = 0; i < 2; i++) {
        const hd = a.hands[i];
        const o = 7 + i * 7;
        hd.anchor.position.lerp(hd.pos.set(pose[o], pose[o + 1], pose[o + 2]), k);
        hd.anchor.quaternion.slerp(_q.set(pose[o + 3], pose[o + 4], pose[o + 5], pose[o + 6]), k);
        // desktop players only have the one floating hand
        hd.mesh.visible = !!(flags & (i ? 4 : 2)) && !!(flags & 1);
        if (hd.mesh.userData.curl) hd.mesh.userData.curl(pose[22 + i] || 0);
      }
    }
    for (const id of [...this.list.keys()]) if (!seen.has(id)) this.remove(id);
  }

  anchor(pid, h) {
    const a = this.list.get(pid);
    if (!a) return null;
    const flags = this.g.playerPose(pid)?.[21] || 0;
    return a.hands[flags & 1 ? h : 1].anchor;
  }
}
