import * as THREE from 'three';
import {
  PRODUCTS, START_MONEY, DAY_START, DAY_END, MINUTES_PER_SEC, MAX_CUSTOMERS, MAX_ENTS, LEVELS,
  SHELF_COSTS, AD_COST, CASHIER_WAGE, CASHIER_LEVEL, BOX_SIZES, boxCost,
} from './config.js';
import {
  SURFACES, SCANNER, REGISTER_POS, COUNTER_SLOTS, TRASH, ROOM, DOOR, DOOR_IN, EXITS, PALLET, SHELF_SPOTS, queueSpot,
} from './store.js';
import { clamp, rand, randInt, pick, r2, r3, turnToward, money } from './util.js';

export const ST = { ENTER: 0, SHOP: 1, LOOK: 2, QUEUE: 3, PAY: 4, LEAVE: 5, THINK: 6 };
export const BUB = { NONE: 0, HAPPY: 1, PRICEY: 2, EMPTY: 3, MISSING: 4, WAIT: 5, ANGRY: 6, MEH: 7 };

const SAVE_KEY = 'shelflife-save-1';
const _v = new THREE.Vector3();

export const entSize = (e) => (e.k === 'b' ? BOX_SIZES[PRODUCTS[e.p].boxSize] : PRODUCTS[e.p].dim);

const newStats = () => ({ served: 0, sold: 0, revenue: 0, spent: 0, angry: 0, missed: 0 });

export function freshWorld() {
  const w = {
    money: START_MONEY, day: 1, time: DAY_START, open: false, closing: false, over: false,
    level: 1, xp: 0, rep: 50,
    prices: PRODUCTS.map((p) => p.price),
    units: 2, sections: [],
    cashier: false, ads: false,
    ents: [], custs: [], queue: [],
    stats: newStats(), last: null,
    nid: 1,
  };
  for (let i = 0; i < w.units * 6; i++) w.sections.push({ p: -1, n: 0 });
  return w;
}

export function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    return d && d.v === 1 ? d : null;
  } catch (e) {
    return null;
  }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode etc */ }
}

export class Sim {
  constructor(game, save) {
    this.g = game;
    this.w = freshWorld();
    this.events = [];
    this.orders = [];
    this.spawnT = 4;
    this.saveT = 20;
    this.cashT = 1;
    this.tick = 0;
    if (save) this.load(save);
    game.onUnits(this.w.units);
    if (!save) this.starterStock();
  }

  starterStock() {
    // a few free boxes so day one isn't just staring at empty shelves
    const spots = [[4.04, 0.54], [4.56, 0.54], [4.04, 1.06], [4.56, 1.06]];
    [0, 1, 2, 3].forEach((p, i) => {
      const e = this.addEnt('b', p, PRODUCTS[p].box, spots[i][0], PALLET.top, spots[i][1], rand(-0.1, 0.1));
      e.rest = true;
    });
  }

  // ---------- events (sounds, popups, toasts) get played locally + sent to clients ----------
  ev(e) { this.events.push(e); }
  sfx(s, p, to) { this.ev({ t: 'sfx', s, p: p ? [r2(p[0]), r2(p[1]), r2(p[2])] : null, to }); }
  pop(txt, p, c) { this.ev({ t: 'pop', txt, p, c }); }
  toast(txt, to) { this.ev({ t: 'toast', txt, to }); }

  // ---------- entities ----------
  addEnt(k, p, n, x, y, z, ry = 0) {
    if (this.w.ents.length >= MAX_ENTS) return null;
    const e = { id: this.w.nid++, k, p, n, x, y, z, ry, hold: null, cust: 0, slot: -1, vx: 0, vy: 0, vz: 0, rest: false, price: 0 };
    this.w.ents.push(e);
    return e;
  }

  ent(id) { return this.w.ents.find((e) => e.id === id); }

  removeEnt(e) {
    const i = this.w.ents.indexOf(e);
    if (i >= 0) this.w.ents.splice(i, 1);
  }

  support(x, z, yMax, self, withFalling) {
    let best = 0;
    for (const list of [SURFACES, this.g.shelves.surfaces]) {
      for (const s of list) {
        if (s.top <= yMax && s.top > best && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) best = s.top;
      }
    }
    for (const e of this.w.ents) {
      if (e === self || e.hold || (!e.rest && !withFalling)) continue;
      const [w, h, d] = entSize(e);
      const top = (withFalling && !e.rest ? e.y - 0.5 : e.y) + h;
      if (top > yMax || top <= best) continue;
      const r = Math.max(w, d) / 2;
      if (Math.abs(x - e.x) < r && Math.abs(z - e.z) < r) best = top;
    }
    return best;
  }

  keepInside(e) {
    const [w, h, d] = entSize(e);
    const r = Math.max(w, d) / 2;
    const inDoor = e.x > DOOR.x0 + r && e.x < DOOR.x1 - r;
    if (e.z < ROOM.z1) {
      if (e.x < ROOM.x0 + r) { e.x = ROOM.x0 + r; e.vx = Math.abs(e.vx) * 0.3; }
      if (e.x > ROOM.x1 - r) { e.x = ROOM.x1 - r; e.vx = -Math.abs(e.vx) * 0.3; }
      if (e.z < ROOM.z0 + r) { e.z = ROOM.z0 + r; e.vz = Math.abs(e.vz) * 0.3; }
      if (e.z > ROOM.z1 - r && !inDoor) { e.z = ROOM.z1 - r; e.vz = -Math.abs(e.vz) * 0.3; }
      if (e.y + h > ROOM.h) { e.y = ROOM.h - h; e.vy = Math.min(0, e.vy); }
    } else {
      if (e.z < ROOM.z1 + 0.15 + r && !inDoor) e.z = ROOM.z1 + 0.15 + r;
      e.x = clamp(e.x, -11.5, 11.5);
      if (e.z > 7.4) { e.z = 7.4; e.vz = 0; }
    }
  }

  physics(dt) {
    this.tick++;
    for (const e of this.w.ents) {
      if (e.hold || e.slot >= 0) continue;
      if (e.rest) {
        // whatever it was sitting on might be gone now
        if ((this.tick + e.id) % 20 === 0 && e.y > 0.001 && this.support(e.x, e.z, e.y + 0.01, e) < e.y - 0.01) e.rest = false;
        continue;
      }
      const py = e.y;
      e.vy -= 9.8 * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      this.keepInside(e);
      const s = this.support(e.x, e.z, py + 0.02, e);
      if (e.y <= s) {
        if (e.vy < -2.2) this.sfx(e.k === 'b' ? 'thud' : 'drop', [e.x, s, e.z]);
        e.y = s;
        e.vx = e.vy = e.vz = 0;
        e.rest = true;
        if (s < 0.05 && Math.hypot(e.x - TRASH.x, e.z - TRASH.z) < TRASH.r) {
          this.removeEnt(e);
          this.sfx('trash', [TRASH.x, TRASH.h, TRASH.z]);
          return; // array changed, rest gets handled next tick
        }
      }
    }
  }

  // ---------- main tick ----------
  update(dt) {
    const w = this.w;
    if (w.open) {
      w.time += dt * MINUTES_PER_SEC;
      if (w.time >= DAY_END) {
        w.time = DAY_END;
        w.open = false;
        w.closing = true;
        this.sfx('close', null);
        this.toast('Closing time! Finish up the last customers.');
      }
    }
    if (w.closing && !w.custs.length) this.endDay();
    if (w.open && w.time < DAY_END - 15 && w.custs.length < MAX_CUSTOMERS) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = this.spawnDelay();
        this.spawn();
      }
    }
    for (const c of w.custs) this.updateCust(c, dt);
    if (w.custs.some((c) => c.gone)) w.custs = w.custs.filter((c) => !c.gone);
    this.updateCashier(dt);
    this.physics(dt);
    this.updateOrders(dt);
    this.saveT -= dt;
    if (this.saveT <= 0) {
      this.saveT = 20;
      this.save();
    }
  }

  updateOrders(dt) {
    for (const o of this.orders) o.t -= dt;
    while (this.orders.length && this.orders[0].t <= 0) {
      const o = this.orders.shift();
      const [x, y, z] = this.palletSpot();
      const e = this.addEnt('b', o.p, PRODUCTS[o.p].box, x, y + 0.45, z, rand(-0.1, 0.1));
      if (!e) this.toast('Too much stuff lying around, delivery lost!');
    }
  }

  palletSpot() {
    const spots = [[4.04, 0.54], [4.56, 0.54], [4.04, 1.06], [4.56, 1.06]];
    let best = spots[0], by = Infinity;
    for (const [x, z] of spots) {
      const y = this.support(x, z, 50, null, true);
      if (y < by) { by = y; best = [x, z]; }
    }
    if (by > 1.0) return [rand(3.15, 3.45), 0, rand(0.3, 1.3)];
    return [best[0], by, best[1]];
  }

  // ---------- customers ----------
  spawnDelay() {
    const w = this.w;
    const h = w.time / 60;
    const rush = 0.75 + 0.45 * Math.exp(-((h - 12.5) ** 2) / 2) + 0.5 * Math.exp(-((h - 17.5) ** 2) / 2);
    const repF = 0.6 + (w.rep / 100) * 0.8;
    const carried = new Set(w.sections.filter((s) => s.p >= 0).map((s) => s.p)).size;
    const variety = 0.85 + Math.min(carried, 10) * 0.04;
    const ads = w.ads ? 1.5 : 1;
    return (14 / (rush * repF * variety * ads)) * rand(0.6, 1.4);
  }

  makeWants() {
    const w = this.w;
    const unlocked = PRODUCTS.map((p, i) => i).filter((i) => PRODUCTS[i].lvl <= w.level);
    const carried = [...new Set(w.sections.filter((s) => s.p >= 0).map((s) => s.p))];
    const n = Math.random() < 0.55 ? 1 : Math.random() < 0.75 ? 2 : 3;
    const wants = [];
    for (let k = 0; k < n; k++) {
      const pool = carried.length && Math.random() < 0.85 ? carried : unlocked;
      const p = pick(pool);
      if (!wants.some((x) => x.p === p)) wants.push({ p, q: Math.random() < 0.7 ? 1 : 2 });
    }
    return wants;
  }

  spawn() {
    const [sx, sz] = pick(EXITS);
    const c = {
      id: this.w.nid++, x: sx, z: sz + rand(-0.3, 0.3), ry: 0, st: ST.ENTER, seed: randInt(1, 2e9),
      mood: 70, wants: this.makeWants(), cart: [], pend: [], units: 0, scanned: 0, total: 0,
      path: null, t: 0, bub: 0, bubT: 0, sec: -1, q: -1, speed: rand(1.05, 1.35), pat: 0,
      walk: false, inside: false, basket: 0, face: null,
    };
    this.w.custs.push(c);
    this.walkTo(c, DOOR_IN[0], DOOR_IN[1]);
  }

  walkTo(c, x, z) {
    c.path = this.g.navC.path(c.x, c.z, x, z) || [[x, z]];
  }

  bubble(c, b, t = 2.6) {
    c.bub = b;
    c.bubT = t;
  }

  updateCust(c, dt) {
    const w = this.w;
    if (c.bubT > 0) {
      c.bubT -= dt;
      if (c.bubT <= 0) c.bub = 0;
    }
    c.walk = false;
    if (c.path) {
      const [tx, tz] = c.path[0];
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
      const step = c.speed * dt;
      if (d <= step) { c.x = tx; c.z = tz; c.path.shift(); }
      else { c.x += (dx / d) * step; c.z += (dz / d) * step; }
      if (d > 0.01) c.ry = turnToward(c.ry, Math.atan2(dx, dz), dt * 7);
      c.walk = true;
      const inside = c.z < ROOM.z1;
      if (inside !== c.inside) {
        c.inside = inside;
        if (inside) this.sfx('bell', [(DOOR.x0 + DOOR.x1) / 2, 2.2, ROOM.z1]);
      }
      if (!c.path.length) {
        c.path = null;
        this.arrive(c);
      }
      return;
    }
    if (c.face !== null) c.ry = turnToward(c.ry, c.face, dt * 5);
    switch (c.st) {
      case ST.LOOK:
        c.t -= dt;
        if (c.t <= 0) {
          this.decide(c);
          c.st = ST.THINK;
          c.t = 0.4;
        }
        break;
      case ST.THINK:
        c.t -= dt;
        if (c.t <= 0) this.think(c);
        break;
      case ST.QUEUE: {
        const idx = w.queue.indexOf(c.id);
        if (idx !== c.q) {
          c.q = idx;
          const [qx, qz] = queueSpot(idx);
          this.walkTo(c, qx, qz);
        } else if (idx === 0) this.startCheckout(c);
        break;
      }
      case ST.PAY:
        c.pat -= dt;
        if (c.pat < 14 && c.bub !== BUB.WAIT) this.bubble(c, BUB.WAIT, 99);
        if (c.pat <= 0) this.walkOut(c, true);
        break;
    }
  }

  arrive(c) {
    switch (c.st) {
      case ST.ENTER:
        this.think(c);
        break;
      case ST.SHOP:
        c.st = ST.LOOK;
        c.t = rand(0.9, 2.0);
        c.face = this.g.shelves.sections[c.sec] ? this.g.shelves.sections[c.sec].faceYaw : null;
        break;
      case ST.QUEUE: {
        if (c.q <= 0) { c.face = 0; break; }
        const [ax, az] = queueSpot(c.q - 1);
        c.face = Math.atan2(ax - c.x, az - c.z);
        break;
      }
      case ST.LEAVE:
        c.gone = true;
        break;
    }
  }

  think(c) {
    const w = this.w;
    while (c.wants.length) {
      const want = c.wants[0];
      let best = -1, bd = Infinity;
      w.sections.forEach((s, i) => {
        const sec = this.g.shelves.sections[i];
        if (s.p !== want.p || !sec) return;
        const d = Math.hypot(sec.stand[0] - c.x, sec.stand[1] - c.z) + (s.n > 0 ? 0 : 40);
        if (d < bd) { bd = d; best = i; }
      });
      if (best < 0) {
        // shop doesn't carry it
        c.wants.shift();
        c.mood -= 6;
        w.stats.missed++;
        this.bubble(c, BUB.MISSING);
        continue;
      }
      c.sec = best;
      c.st = ST.SHOP;
      c.face = null;
      const st = this.g.shelves.sections[best].stand;
      this.walkTo(c, st[0], st[1]);
      return;
    }
    if (c.cart.length) {
      c.st = ST.QUEUE;
      c.q = -1;
      c.face = null;
      w.queue.push(c.id);
    } else this.leave(c);
  }

  decide(c) {
    const w = this.w;
    const want = c.wants.shift();
    if (!want) return;
    const s = w.sections[c.sec];
    if (!s || s.p !== want.p || s.n <= 0) {
      c.mood -= 15;
      w.stats.missed++;
      this.bubble(c, BUB.EMPTY);
      return;
    }
    const price = w.prices[want.p];
    const ratio = price / PRODUCTS[want.p].price;
    let q = want.q;
    if (ratio > 1.03) {
      const chance = clamp(1 - (ratio - 1.03) / 0.55, 0, 1);
      if (Math.random() > chance) {
        c.mood -= 12;
        this.bubble(c, BUB.PRICEY);
        return;
      }
      c.mood -= Math.round((ratio - 1) * 30);
      if (ratio > 1.25) q = 1;
    } else c.mood += ratio < 0.92 ? 7 : 3;
    q = Math.min(q, s.n);
    s.n -= q;
    for (let k = 0; k < q; k++) c.cart.push({ p: want.p, price });
    c.basket = c.cart.length;
  }

  startCheckout(c) {
    c.st = ST.PAY;
    c.face = 0;
    c.pend = c.cart;
    c.cart = [];
    c.units = c.pend.length;
    c.scanned = 0;
    c.total = 0;
    c.pat = 45 + c.units * 7;
    c.basket = 0;
    this.fillCounter(c);
  }

  fillCounter(c) {
    const used = new Set(this.w.ents.filter((e) => e.slot >= 0).map((e) => e.slot));
    for (let s = 0; s < COUNTER_SLOTS.length && c.pend.length; s++) {
      if (used.has(s)) continue;
      const it = c.pend.shift();
      const [x, y, z] = COUNTER_SLOTS[s];
      const e = this.addEnt('i', it.p, 0, x, y, z, rand(-0.4, 0.4));
      if (!e) { c.pend.unshift(it); break; }
      e.cust = c.id;
      e.slot = s;
      e.price = it.price;
      e.rest = true;
    }
  }

  scan(pid, id) {
    const e = this.ent(id);
    if (!e || !e.cust) return;
    const c = this.w.custs.find((cc) => cc.id === e.cust);
    this.removeEnt(e);
    if (!c || c.st !== ST.PAY) return;
    c.scanned++;
    c.total = r2(c.total + e.price);
    this.sfx('beep', [SCANNER.x, SCANNER.y, SCANNER.z]);
    this.pop(money(e.price), [SCANNER.x, SCANNER.y + 0.2, SCANNER.z], '#ffffff');
    this.fillCounter(c);
    if (c.scanned >= c.units) this.pay(c);
  }

  pay(c) {
    const w = this.w;
    w.money = r2(w.money + c.total);
    w.stats.revenue = r2(w.stats.revenue + c.total);
    w.stats.sold += c.units;
    w.stats.served++;
    this.sfx('cash', [REGISTER_POS.x, REGISTER_POS.y, REGISTER_POS.z]);
    this.pop('+' + money(c.total), [1.2, 1.5, 2.1], '#7dff8a');
    const dr = c.mood >= 80 ? 2 : c.mood >= 55 ? 1 : c.mood < 35 ? -2 : 0;
    w.rep = clamp(w.rep + dr, 0, 100);
    this.bubble(c, c.mood >= 55 ? BUB.HAPPY : BUB.MEH);
    this.addXp(Math.round(c.total) + 2);
    w.queue = w.queue.filter((id) => id !== c.id);
    this.leave(c);
  }

  walkOut(c, angry) {
    const w = this.w;
    for (const e of [...w.ents]) if (e.cust === c.id) this.removeEnt(e);
    w.queue = w.queue.filter((id) => id !== c.id);
    if (angry) {
      w.rep = clamp(w.rep - 3, 0, 100);
      w.stats.angry++;
      this.bubble(c, BUB.ANGRY, 4);
      this.sfx('angry', [c.x, 1.6, c.z]);
    }
    this.leave(c);
  }

  leave(c) {
    c.st = ST.LEAVE;
    c.face = null;
    c.basket = 0;
    const [ex, ez] = pick(EXITS);
    this.walkTo(c, ex, ez);
  }

  updateCashier(dt) {
    if (!this.w.cashier) return;
    this.cashT -= dt;
    if (this.cashT > 0) return;
    const e = this.w.ents.find((x) => x.slot >= 0 && x.cust && !x.hold);
    this.cashT = e ? 1.5 : 0.3;
    if (e) this.scan(0, e.id);
  }

  addXp(n) {
    const w = this.w;
    w.xp += n;
    while (w.level < LEVELS.length && w.xp >= LEVELS[w.level]) {
      w.level++;
      const fresh = PRODUCTS.filter((p) => p.lvl === w.level).map((p) => p.name);
      this.sfx('level', null);
      this.toast(`Level ${w.level}!` + (fresh.length ? ' New stock: ' + fresh.join(', ') : ''));
    }
  }

  endDay() {
    const w = this.w;
    w.closing = false;
    w.over = true;
    w.open = false;
    if (w.cashier) {
      w.money = r2(w.money - CASHIER_WAGE);
      w.stats.spent = r2(w.stats.spent + CASHIER_WAGE);
    }
    w.ads = false;
    // empty boxes lying around get cleaned up overnight
    w.ents = w.ents.filter((e) => !(e.k === 'b' && e.n <= 0 && !e.hold));
    w.last = { day: w.day, ...w.stats, profit: r2(w.stats.revenue - w.stats.spent) };
    this.sfx('level', null);
    this.toast(`Day ${w.day} done! Profit ${money(w.last.profit)}`);
    this.save();
  }

  // ---------- player actions ----------
  handle(pid, a) {
    switch (a.a) {
      case 'grab': return this.grab(pid, a);
      case 'take': return this.take(pid, a);
      case 'rel': return this.release(pid, a);
      case 'place': return this.place(pid, a);
      case 'scan': {
        const e = this.ent(a.id);
        if (e && (!e.hold || e.hold.pl === pid)) this.scan(pid, a.id);
        return;
      }
      case 'buy': return this.buy(pid, a.p);
      case 'price': return this.setPrice(a.p, a.v);
      case 'upg': return this.upgrade(pid, a.u);
      case 'open': return this.toggleOpen(pid);
      case 'next': return this.nextDay();
    }
  }

  dropHand(pid, h) {
    for (const e of this.w.ents) {
      if (e.hold && e.hold.pl === pid && e.hold.h === h) {
        e.hold = null;
        e.rest = false;
      }
    }
  }

  grab(pid, a) {
    const e = this.ent(a.id);
    if (!e || e.hold) return;
    this.dropHand(pid, a.h);
    e.hold = { pl: pid, h: a.h, o: a.o };
    e.rest = false;
    e.vx = e.vy = e.vz = 0;
  }

  take(pid, a) {
    const s = this.w.sections[a.s];
    const sec = this.g.shelves.sections[a.s];
    if (!s || !sec || s.n <= 0 || s.p < 0) return;
    this.dropHand(pid, a.h);
    const e = this.addEnt('i', s.p, 0, sec.front.x, sec.front.y, sec.front.z);
    if (!e) return;
    s.n--;
    e.hold = { pl: pid, h: a.h, o: a.o };
  }

  release(pid, a) {
    const w = this.w;
    const e = this.ent(a.id);
    if (!e || !e.hold || e.hold.pl !== pid) return;
    e.hold = null;
    e.x = a.x; e.y = a.y; e.z = a.z;
    e.ry = a.ry || 0;
    e.vx = e.vy = e.vz = 0;
    e.rest = false;
    if (e.cust) {
      // customer stuff goes back on the counter
      [e.x, e.y, e.z] = COUNTER_SLOTS[e.slot];
      e.rest = true;
      return;
    }
    const size = entSize(e);
    const cx = e.x, cy = e.y + size[1] / 2, cz = e.z;
    if (e.k === 'i') {
      for (const hit of this.g.shelves.around(_v.set(cx, cy, cz), 0.1)) {
        if (!this.g.shelves.accepts(w, hit.i, e.p)) continue;
        const s = w.sections[hit.i];
        s.p = e.p;
        s.n++;
        this.removeEnt(e);
        this.sfx('pop', [cx, cy, cz]);
        return;
      }
      for (const b of w.ents) {
        if (b.k !== 'b' || b.hold || (b.n > 0 && b.p !== e.p) || b.n >= PRODUCTS[e.p].box) continue;
        const bs = entSize(b);
        if (Math.abs(cx - b.x) < bs[0] / 2 + 0.05 && Math.abs(cz - b.z) < bs[2] / 2 + 0.05 && cy > b.y && cy < b.y + bs[1] + 0.2) {
          b.p = e.p;
          b.n++;
          this.removeEnt(e);
          this.sfx('pop', [cx, cy, cz]);
          return;
        }
      }
    }
    if (Math.hypot(cx - TRASH.x, cz - TRASH.z) < TRASH.r + 0.12 && e.y < TRASH.h + 0.6) {
      this.removeEnt(e);
      this.sfx('trash', [TRASH.x, TRASH.h, TRASH.z]);
      return;
    }
    if (a.v) {
      e.vx = clamp(a.v[0], -7, 7);
      e.vy = clamp(a.v[1], -7, 7);
      e.vz = clamp(a.v[2], -7, 7);
    }
  }

  place(pid, a) {
    const b = this.ent(a.id);
    if (!b || b.k !== 'b' || !b.hold || b.hold.pl !== pid || b.n <= 0) return;
    const sec = this.g.shelves.sections[a.s];
    if (!sec || !this.g.shelves.accepts(this.w, a.s, b.p)) {
      this.sfx('err', null, pid);
      return;
    }
    const s = this.w.sections[a.s];
    s.p = b.p;
    s.n++;
    b.n--;
    this.sfx('pop', [sec.front.x, sec.front.y, sec.front.z]);
  }

  buy(pid, p) {
    const w = this.w;
    const prod = PRODUCTS[p];
    if (!prod || prod.lvl > w.level) return;
    const cost = boxCost(p);
    if (w.money < cost) {
      this.sfx('err', null, pid);
      this.toast('Not enough money', pid);
      return;
    }
    w.money = r2(w.money - cost);
    w.stats.spent = r2(w.stats.spent + cost);
    this.orders.push({ p, t: 1.5 + this.orders.length * 0.5 });
    this.sfx('buy', null, pid);
  }

  setPrice(p, v) {
    if (!PRODUCTS[p] || typeof v !== 'number' || !isFinite(v)) return;
    this.w.prices[p] = clamp(r2(v), 0.05, 999);
  }

  upgrade(pid, u) {
    const w = this.w;
    if (u === 'shelf') {
      if (w.units >= SHELF_SPOTS.length) return;
      const cost = SHELF_COSTS[w.units];
      if (w.money < cost) { this.sfx('err', null, pid); this.toast('Not enough money', pid); return; }
      w.money = r2(w.money - cost);
      w.stats.spent = r2(w.stats.spent + cost);
      w.units++;
      for (let i = 0; i < 6; i++) w.sections.push({ p: -1, n: 0 });
      this.g.onUnits(w.units);
      this.clearSpot(w.units - 1);
      this.sfx('build', null);
      this.toast('New shelf unit installed!');
    } else if (u === 'ads') {
      if (w.ads) return;
      if (w.money < AD_COST) { this.sfx('err', null, pid); this.toast('Not enough money', pid); return; }
      w.money = r2(w.money - AD_COST);
      w.stats.spent = r2(w.stats.spent + AD_COST);
      w.ads = true;
      this.sfx('buy', null);
      this.toast('Ads are running. Expect more customers today!');
    } else if (u === 'cashier') {
      if (w.level < CASHIER_LEVEL) return;
      w.cashier = !w.cashier;
      this.sfx('buy', null);
      this.toast(w.cashier ? `Hired a cashier (${money(CASHIER_WAGE)} a day)` : 'Cashier sent home');
    }
  }

  clearSpot(u) {
    // shove loose stuff out of the way of a brand new shelf
    const o = this.g.shelves.obstacles[u];
    const sec = this.g.shelves.sections[u * 6];
    if (!o || !sec) return;
    for (const e of this.w.ents) {
      if (e.hold || e.x < o.x0 - 0.1 || e.x > o.x1 + 0.1 || e.z < o.z0 - 0.1 || e.z > o.z1 + 0.1) continue;
      e.x = sec.stand[0] + rand(-0.3, 0.3);
      e.z = sec.stand[1] + rand(-0.1, 0.1);
      e.y = 0;
      e.rest = false;
    }
  }

  toggleOpen(pid) {
    const w = this.w;
    if (w.over) { this.toast('Day is over. Start the next one on the computer.', pid); return; }
    if (w.closing || (!w.open && w.time >= DAY_END)) return;
    w.open = !w.open;
    this.sfx(w.open ? 'open' : 'close', null);
    this.toast(w.open ? 'Store is OPEN' : 'Store is CLOSED');
  }

  nextDay() {
    const w = this.w;
    if (!w.over) return;
    w.day++;
    w.time = DAY_START;
    w.over = false;
    w.stats = newStats();
    this.sfx('open', null);
    this.toast(`Day ${w.day}. Restock and open up!`);
    this.save();
  }

  playerLeft(pid) {
    for (const e of this.w.ents) {
      if (!e.hold || e.hold.pl !== pid) continue;
      const p = this.g.entPose(e.id);
      e.hold = null;
      if (p) { e.x = p.x; e.y = p.y; e.z = p.z; }
      if (e.cust) [e.x, e.y, e.z] = COUNTER_SLOTS[e.slot];
      e.rest = !!e.cust;
    }
  }

  // ---------- save / load ----------
  save() {
    const w = this.w;
    const data = {
      v: 1, money: w.money, day: w.day, level: w.level, xp: w.xp, rep: w.rep,
      prices: w.prices, units: w.units, sections: w.sections, cashier: w.cashier, ads: w.ads,
      over: w.over, last: w.last, stats: w.stats,
      ents: w.ents.filter((e) => !e.cust).map((e) => [e.k, e.p, e.n, r3(e.x), r3(e.y), r3(e.z), r3(e.ry)]),
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch (e) { /* storage full or blocked */ }
  }

  load(d) {
    const w = this.w;
    const num = (v, def) => (typeof v === 'number' && isFinite(v) ? v : def);
    w.money = num(d.money, START_MONEY);
    w.day = num(d.day, 1);
    w.level = clamp(num(d.level, 1), 1, LEVELS.length);
    w.xp = num(d.xp, 0);
    w.rep = num(d.rep, 50);
    if (Array.isArray(d.prices)) PRODUCTS.forEach((p, i) => { w.prices[i] = num(d.prices[i], p.price); });
    w.units = clamp(num(d.units, 2), 2, SHELF_SPOTS.length);
    w.sections = [];
    for (let i = 0; i < w.units * 6; i++) {
      const s = d.sections && d.sections[i];
      const p = s && PRODUCTS[s.p] ? s.p : -1;
      w.sections.push({ p, n: p >= 0 ? clamp(num(s.n, 0), 0, 999) : 0 });
    }
    w.cashier = !!d.cashier;
    w.ads = !!d.ads;
    w.over = !!d.over;
    w.last = d.last || null;
    if (d.stats) w.stats = { ...newStats(), ...d.stats };
    for (const a of d.ents || []) {
      if (!PRODUCTS[a[1]]) continue;
      const e = this.addEnt(a[0] === 'b' ? 'b' : 'i', a[1], num(a[2], 0), num(a[3], 4), num(a[4], 0), num(a[5], 1), num(a[6], 0));
      if (e) e.rest = false;
    }
  }
}

// ---------- network snapshots ----------
export function encode(w) {
  return {
    g: [r2(w.money), w.day, r2(w.time), +w.open, +w.closing, +w.over, w.level, w.xp, w.rep, w.units, +w.cashier, +w.ads],
    pr: w.prices,
    sc: w.sections.flatMap((s) => [s.p, s.n]),
    en: w.ents.map((e) => [e.id, e.k === 'b' ? 1 : 0, e.p, e.n, r3(e.x), r3(e.y), r3(e.z), r3(e.ry),
      e.hold ? e.hold.pl : 0, e.hold ? e.hold.h : 0, e.hold ? e.hold.o : 0, e.cust, e.slot]),
    cu: w.custs.map((c) => [c.id, r2(c.x), r2(c.z), r2(c.ry), c.st, c.seed, c.bub, c.basket, +c.walk, c.units, c.scanned, c.total]),
    st: w.stats,
    la: w.last,
  };
}

export function decode(m, w) {
  const g = m.g;
  w.money = g[0]; w.day = g[1]; w.time = g[2];
  w.open = !!g[3]; w.closing = !!g[4]; w.over = !!g[5];
  w.level = g[6]; w.xp = g[7]; w.rep = g[8]; w.units = g[9];
  w.cashier = !!g[10]; w.ads = !!g[11];
  w.prices = m.pr;
  w.sections = [];
  for (let i = 0; i < m.sc.length; i += 2) w.sections.push({ p: m.sc[i], n: m.sc[i + 1] });
  w.ents = m.en.map((a) => ({
    id: a[0], k: a[1] ? 'b' : 'i', p: a[2], n: a[3], x: a[4], y: a[5], z: a[6], ry: a[7],
    hold: a[8] ? { pl: a[8], h: a[9], o: a[10] } : null, cust: a[11], slot: a[12],
  }));
  w.custs = m.cu.map((a) => ({
    id: a[0], x: a[1], z: a[2], ry: a[3], st: a[4], seed: a[5], bub: a[6], basket: a[7], walk: !!a[8],
    units: a[9], scanned: a[10], total: a[11],
  }));
  w.stats = m.st;
  w.last = m.la;
}
