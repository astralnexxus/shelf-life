import * as THREE from 'three';
import {
  PRODUCTS, LEVELS, SHELF_COSTS, AD_COST, CASHIER_WAGE, CASHIER_LEVEL, GAME_NAME, PLAYER_COLORS, boxCost,
} from './config.js';
import { SHELF_SPOTS, PC_POS, REGISTER_POS, BOARD_POS, SIGN_POS } from './store.js';
import { ST } from './sim.js';
import { drawIcon } from './art.js';
import { canvasTex, FONT, rrect, money, clock, fitText, hex, r2 } from './util.js';

// a canvas drawn onto a plane. buttons get re-registered every redraw
export class Panel {
  constructor(pw, ph, mw, mh) {
    const { canvas, ctx, tex } = canvasTex(pw, ph);
    this.canvas = canvas;
    this.ctx = ctx;
    this.tex = tex;
    this.pw = pw;
    this.ph = ph;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), new THREE.MeshBasicMaterial({ map: tex }));
    this.mesh.userData.panel = this;
    this.buttons = [];
    this.hover = [null, null];
    this.key = null;
  }

  button(id, x, y, w, h, label, opt = {}) {
    const ctx = this.ctx;
    const on = opt.enabled !== false;
    const hov = on && this.hover.includes(id);
    ctx.fillStyle = !on ? '#cfc9be' : hov ? '#ffd54a' : opt.color || '#2f8f83';
    rrect(ctx, x, y, w, h, opt.r ?? 12);
    ctx.fill();
    ctx.fillStyle = !on ? '#8b857b' : hov ? '#26221d' : opt.text || '#ffffff';
    fitText(ctx, label, w - 16, opt.size || 26, opt.weight || 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (on) this.buttons.push({ id, x, y, w, h, fn: opt.fn, repeat: !!opt.repeat });
  }

  text(str, x, y, size, color = '#26221d', weight = 'bold', align = 'left') {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
    ctx.textAlign = 'left';
  }

  hit(uv) {
    const px = uv.x * this.pw, py = (1 - uv.y) * this.ph;
    return this.buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null;
  }

  refresh(game) {
    const key = this.stateKey(game) + '#' + this.hover.join(',');
    if (key === this.key) return;
    this.key = key;
    this.buttons = [];
    this.draw(game);
    this.tex.needsUpdate = true;
  }

  stateKey() { return ''; }
  draw() {}
}

function stock(w) {
  const shelf = PRODUCTS.map(() => 0), boxes = PRODUCTS.map(() => 0);
  for (const s of w.sections) if (s.p >= 0) shelf[s.p] += s.n;
  for (const e of w.ents) if (e.k === 'b' && e.n > 0) boxes[e.p] += e.n;
  return { shelf, boxes };
}

const priceStep = (v) => (v < 3 ? 0.05 : v < 10 ? 0.1 : 0.5);

export class Computer extends Panel {
  constructor() {
    super(1024, 640, 1.0, 0.625);
    this.tab = 'order';
    this.page = 0;
    this.mesh.position.copy(PC_POS);
    this.mesh.rotation.y = Math.PI;
  }

  stateKey(g) {
    const w = g.world;
    const s = stock(w);
    return [this.tab, this.page, w.money, w.level, w.xp, w.units, +w.over, +w.open, +w.closing, +w.cashier, +w.ads, w.prices.join(','),
      s.shelf.join(','), s.boxes.join(','), Math.floor(w.time / 5), w.rep, g.roomCode || '', g.playerList().map((p) => p.name).join(',')].join('|');
  }

  draw(g) {
    const ctx = this.ctx, w = g.world;
    if (w.over && this.tab !== 'store' && !this.sawSummary) { this.tab = 'store'; this.sawSummary = true; }
    if (!w.over) this.sawSummary = false;
    ctx.fillStyle = '#f7f3ea';
    ctx.fillRect(0, 0, 1024, 640);
    ctx.fillStyle = '#1f4f4a';
    ctx.fillRect(0, 0, 1024, 70);
    this.text(GAME_NAME.toUpperCase(), 24, 46, 30, '#fff4d6', '900');
    this.text(`DAY ${w.day}   ${clock(w.time)}`, 600, 46, 26, '#bfe6df', 'bold', 'right');
    this.text(money(w.money), 1000, 47, 32, '#ffe27a', '900', 'right');
    const tabs = [['order', 'ORDER STOCK'], ['prices', 'PRICES'], ['upgrades', 'UPGRADES'], ['store', w.over ? 'END OF DAY' : 'STORE']];
    tabs.forEach(([id, label], i) => {
      const on = this.tab === id;
      this.button('tab:' + id, 16 + i * 252, 84, 240, 56, label, {
        color: on ? '#f2c12e' : '#2f8f83', text: on ? '#26221d' : '#ffffff',
        fn: () => { this.tab = id; this.page = 0; },
      });
    });
    if (this.tab === 'order') this.drawOrder(g);
    else if (this.tab === 'prices') this.drawPrices(g);
    else if (this.tab === 'upgrades') this.drawUpgrades(g);
    else this.drawStore(g);
  }

  pager(count, per) {
    const pages = Math.ceil(count / per);
    if (pages <= 1) return;
    this.page = Math.min(this.page, pages - 1);
    this.button('pg:prev', 16, 590, 160, 42, '< PREV', { enabled: this.page > 0, fn: () => this.page-- });
    this.button('pg:next', 848, 590, 160, 42, 'NEXT >', { enabled: this.page < pages - 1, fn: () => this.page++ });
    this.text(`page ${this.page + 1} / ${pages}`, 512, 620, 22, '#8b857b', 'bold', 'center');
  }

  drawOrder(g) {
    const w = g.world, ctx = this.ctx;
    const per = 8;
    const s = stock(w);
    this.pager(PRODUCTS.length, per);
    for (let k = 0; k < per; k++) {
      const i = this.page * per + k;
      const p = PRODUCTS[i];
      if (!p) break;
      const x = 16 + (k % 4) * 252, y = 154 + Math.floor(k / 4) * 216;
      const locked = p.lvl > w.level;
      ctx.fillStyle = '#ffffff';
      rrect(ctx, x, y, 240, 206, 16);
      ctx.fill();
      ctx.strokeStyle = '#e3dccd';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = locked ? 0.35 : 1;
      drawIcon(ctx, p, x + 10, y + 10, 70);
      ctx.globalAlpha = 1;
      fitText(ctx, p.name, 145, 24);
      ctx.fillStyle = locked ? '#a39c90' : '#26221d';
      ctx.fillText(p.name, x + 86, y + 38);
      this.text(`box of ${p.box}`, x + 86, y + 66, 19, '#8b857b');
      this.text(`$${p.cost.toFixed(2)} each`, x + 86, y + 92, 19, '#8b857b');
      if (locked) {
        ctx.fillStyle = '#ece6da';
        rrect(ctx, x + 12, y + 140, 216, 50, 12);
        ctx.fill();
        this.text(`unlocks at level ${p.lvl}`, x + 120, y + 172, 22, '#8b857b', 'bold', 'center');
        continue;
      }
      this.text(`on shelf ${s.shelf[i]}   in boxes ${s.boxes[i]}`, x + 14, y + 124, 18, '#2f8f83');
      const cost = boxCost(i);
      this.button('buy:' + i, x + 12, y + 140, 216, 52, `BUY  ${money(cost)}`, {
        enabled: w.money >= cost, fn: () => g.act({ a: 'buy', p: i }),
      });
    }
  }

  drawPrices(g) {
    const w = g.world, ctx = this.ctx;
    const per = 7;
    this.pager(PRODUCTS.length, per);
    this.text('PRODUCT', 76, 172, 18, '#8b857b');
    this.text('YOU PAY', 330, 172, 18, '#8b857b');
    this.text('NORMAL', 450, 172, 18, '#8b857b');
    this.text('YOUR PRICE', 690, 172, 18, '#8b857b', 'bold', 'center');
    this.text('PROFIT', 840, 172, 18, '#8b857b');
    for (let k = 0; k < per; k++) {
      const i = this.page * per + k;
      const p = PRODUCTS[i];
      if (!p) break;
      const y = 184 + k * 54;
      const locked = p.lvl > w.level;
      ctx.fillStyle = k % 2 ? '#f1ebdf' : '#fbf8f2';
      ctx.fillRect(16, y, 992, 52);
      ctx.globalAlpha = locked ? 0.35 : 1;
      drawIcon(ctx, p, 22, y + 3, 46);
      ctx.globalAlpha = 1;
      fitText(ctx, p.name, 240, 23);
      ctx.fillStyle = locked ? '#a39c90' : '#26221d';
      ctx.fillText(p.name, 76, y + 34);
      this.text(money(p.cost), 330, y + 34, 22, '#6b6156', 'normal');
      this.text(money(p.price), 450, y + 34, 22, '#6b6156', 'normal');
      if (locked) {
        this.text(`level ${p.lvl}`, 690, y + 34, 22, '#a39c90', 'bold', 'center');
        continue;
      }
      const cur = w.prices[i];
      const st = priceStep(cur);
      this.button('p-:' + i, 566, y + 4, 54, 44, '-', { size: 32, repeat: true, fn: () => g.act({ a: 'price', p: i, v: r2(cur - st) }) });
      const ratio = cur / p.price;
      const col = ratio > 1.3 ? '#d63031' : ratio > 1.05 ? '#d68910' : '#26221d';
      this.text(money(cur), 690, y + 36, 28, col, '900', 'center');
      this.button('p+:' + i, 760, y + 4, 54, 44, '+', { size: 32, repeat: true, fn: () => g.act({ a: 'price', p: i, v: r2(cur + st) }) });
      const margin = Math.round(((cur - p.cost) / p.cost) * 100);
      this.text((margin >= 0 ? '+' : '') + margin + '%', 840, y + 34, 22, margin < 0 ? '#d63031' : '#2f8f83');
      this.button('p=:' + i, 920, y + 4, 82, 44, 'RESET', { size: 18, color: '#8b857b', enabled: Math.abs(cur - p.price) > 0.001, fn: () => g.act({ a: 'price', p: i, v: p.price }) });
    }
    this.text('Price it way over normal and people put it back.', 512, 578, 18, '#8b857b', 'normal', 'center');
  }

  drawUpgrades(g) {
    const w = g.world, ctx = this.ctx;
    const rows = [];
    const maxed = w.units >= SHELF_SPOTS.length;
    const shelfCost = SHELF_COSTS[w.units] || 0;
    rows.push({
      title: `New shelf unit  (${w.units}/${SHELF_SPOTS.length})`, desc: '6 more spots to put products on',
      label: maxed ? 'MAXED' : `BUY  ${money(shelfCost)}`, ok: !maxed && w.money >= shelfCost, id: 'up:shelf',
      fn: () => g.act({ a: 'upg', u: 'shelf' }),
    });
    rows.push({
      title: 'Ad campaign', desc: 'about 50% more customers for the rest of the day',
      label: w.ads ? 'RUNNING' : `BUY  ${money(AD_COST)}`, ok: !w.ads && w.money >= AD_COST, id: 'up:ads',
      fn: () => g.act({ a: 'upg', u: 'ads' }),
    });
    const canHire = w.level >= CASHIER_LEVEL;
    rows.push({
      title: 'Cashier', desc: canHire ? `scans customers for you. costs ${money(CASHIER_WAGE)} at the end of each day` : `unlocks at level ${CASHIER_LEVEL}`,
      label: w.cashier ? 'SEND HOME' : 'HIRE', ok: canHire, id: 'up:cashier', color: w.cashier ? '#c0392b' : undefined,
      fn: () => g.act({ a: 'upg', u: 'cashier' }),
    });
    rows.forEach((r, k) => {
      const y = 160 + k * 130;
      ctx.fillStyle = '#ffffff';
      rrect(ctx, 16, y, 992, 116, 16);
      ctx.fill();
      ctx.strokeStyle = '#e3dccd';
      ctx.lineWidth = 3;
      ctx.stroke();
      this.text(r.title, 40, y + 48, 30, '#26221d', '900');
      this.text(r.desc, 40, y + 88, 21, '#8b857b', 'normal');
      this.button(r.id, 760, y + 30, 228, 58, r.label, { enabled: r.ok, fn: r.fn, color: r.color });
    });
  }

  drawStore(g) {
    const w = g.world, ctx = this.ctx;
    if (w.over && w.last) {
      const L = w.last;
      ctx.fillStyle = '#ffffff';
      rrect(ctx, 16, 156, 992, 400, 18);
      ctx.fill();
      this.text(`DAY ${L.day} RESULTS`, 512, 214, 40, '#1f4f4a', '900', 'center');
      const lines = [
        ['Customers served', String(L.served)],
        ['Items sold', String(L.sold)],
        ['Walked out angry', String(L.angry)],
        ['Money in', money(L.revenue)],
        ['Money spent', money(L.spent)],
      ];
      lines.forEach(([a, b], k) => {
        this.text(a, 200, 270 + k * 44, 26, '#6b6156', 'normal');
        this.text(b, 824, 270 + k * 44, 26, '#26221d', 'bold', 'right');
      });
      this.text('PROFIT', 200, 512, 32, '#26221d', '900');
      this.text(money(L.profit), 824, 512, 34, L.profit >= 0 ? '#1e9e5a' : '#d63031', '900', 'right');
      this.button('next', 312, 568, 400, 62, `START DAY ${w.day + 1}`, { color: '#1e9e5a', size: 30, fn: () => g.act({ a: 'next' }) });
      return;
    }
    // status + open/close
    ctx.fillStyle = w.open ? '#1e9e5a' : '#c0392b';
    rrect(ctx, 16, 156, 480, 120, 18);
    ctx.fill();
    this.text(w.open ? 'OPEN' : w.closing ? 'CLOSING' : 'CLOSED', 256, 236, 64, '#ffffff', '900', 'center');
    this.button('open', 520, 170, 488, 92, w.open ? 'CLOSE THE STORE' : 'OPEN THE STORE', {
      enabled: !w.closing, color: w.open ? '#c0392b' : '#1e9e5a', size: 34, fn: () => g.act({ a: 'open' }),
    });
    // today
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 16, 292, 480, 290, 18);
    ctx.fill();
    this.text('TODAY', 40, 334, 24, '#8b857b');
    const st = w.stats || {};
    const rows = [['Customers', String(st.served || 0)], ['Money in', money(st.revenue || 0)], ['Money spent', money(st.spent || 0)], ['Walked out', String(st.angry || 0)]];
    rows.forEach(([a, b], k) => {
      this.text(a, 40, 384 + k * 48, 25, '#6b6156', 'normal');
      this.text(b, 470, 384 + k * 48, 25, '#26221d', 'bold', 'right');
    });
    // level + rating
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 520, 292, 488, 136, 18);
    ctx.fill();
    const next = LEVELS[w.level];
    const prev = LEVELS[w.level - 1] || 0;
    this.text(`LEVEL ${w.level}`, 544, 336, 30, '#1f4f4a', '900');
    this.text(next ? `${w.xp - prev} / ${next - prev} xp` : 'max level', 984, 336, 20, '#8b857b', 'bold', 'right');
    ctx.fillStyle = '#ece6da';
    rrect(ctx, 544, 352, 440, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#f2c12e';
    const t = next ? Math.min(1, (w.xp - prev) / (next - prev)) : 1;
    rrect(ctx, 544, 352, Math.max(22, 440 * t), 22, 11);
    ctx.fill();
    drawStars(ctx, 544, 386, w.rep);
    this.text('rating', 984, 412, 20, '#8b857b', 'bold', 'right');
    // online box
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 520, 444, 488, 138, 18);
    ctx.fill();
    if (g.roomCode) {
      this.text('ROOM CODE', 544, 482, 20, '#8b857b');
      this.text(g.roomCode, 544, 540, 52, '#1f4f4a', '900');
      g.playerList().forEach((p, k) => {
        ctx.fillStyle = hex(PLAYER_COLORS[p.color % PLAYER_COLORS.length]);
        ctx.beginPath();
        ctx.arc(790, 476 + k * 30, 9, 0, Math.PI * 2);
        ctx.fill();
        fitText(ctx, p.name, 180, 22);
        ctx.fillStyle = '#26221d';
        ctx.fillText(p.name, 808, 484 + k * 30);
      });
    } else {
      this.text('PLAYING SOLO', 544, 494, 24, '#8b857b');
      this.text('host an online game from the', 544, 530, 20, '#8b857b', 'normal');
      this.text('menu to play with friends', 544, 556, 20, '#8b857b', 'normal');
    }
  }
}

function drawStars(ctx, x, y, rep) {
  const n = rep / 20;
  for (let i = 0; i < 5; i++) {
    const f = Math.max(0, Math.min(1, n - i));
    star(ctx, x + 18 + i * 40, y + 18, 16, '#e3dccd');
    if (f > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 2 + i * 40, y, 32 * f, 40);
      ctx.clip();
      star(ctx, x + 18 + i * 40, y + 18, 16, '#f2c12e');
      ctx.restore();
    }
  }
}

function star(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

export class Register extends Panel {
  constructor() {
    super(512, 256, 0.24, 0.12);
    this.mesh.position.set(REGISTER_POS.x, REGISTER_POS.y, REGISTER_POS.z + 0.004);
    this.mesh.rotation.x = -0.3;
  }

  current(g) {
    return g.world.custs.find((c) => c.st === ST.PAY);
  }

  stateKey(g) {
    const c = this.current(g);
    const w = g.world;
    return c ? `${c.id}|${c.scanned}|${c.units}|${c.total}` : `none|${+w.open}|${+w.closing}`;
  }

  draw(g) {
    const ctx = this.ctx, w = g.world;
    ctx.fillStyle = '#0d1f1c';
    ctx.fillRect(0, 0, 512, 256);
    const c = this.current(g);
    const lcd = '#7dffb0';
    if (!c) {
      this.text(w.open || w.closing ? 'NEXT PLEASE' : 'CLOSED', 256, 140, 54, lcd, '900', 'center');
      return;
    }
    this.text(`ITEMS ${c.scanned} / ${c.units}`, 32, 80, 40, lcd, 'bold');
    this.text('TOTAL', 32, 190, 36, lcd, 'bold');
    this.text(money(c.total), 480, 196, 64, lcd, '900', 'right');
  }
}

export class Board extends Panel {
  constructor() {
    super(1024, 256, 2.4, 0.6);
    this.mesh.position.copy(BOARD_POS);
  }

  stateKey(g) {
    const w = g.world;
    return [w.day, Math.floor(w.time), w.money, +w.open, +w.closing, +w.over, w.level, w.xp, w.rep, g.roomCode || ''].join('|');
  }

  draw(g) {
    const ctx = this.ctx, w = g.world;
    ctx.fillStyle = '#1f4f4a';
    rrect(ctx, 0, 0, 1024, 256, 26);
    ctx.fill();
    ctx.strokeStyle = '#f2c12e';
    ctx.lineWidth = 8;
    rrect(ctx, 8, 8, 1008, 240, 20);
    ctx.stroke();
    this.text(`DAY ${w.day}`, 40, 90, 44, '#bfe6df', '900');
    this.text(clock(w.time), 40, 150, 52, '#ffffff', '900');
    this.text(money(w.money), 512, 128, 84, '#ffe27a', '900', 'center');
    const state = w.over ? 'DAY OVER' : w.open ? 'OPEN' : w.closing ? 'CLOSING' : 'CLOSED';
    ctx.fillStyle = w.open ? '#1e9e5a' : '#c0392b';
    rrect(ctx, 790, 40, 196, 76, 16);
    ctx.fill();
    fitText(ctx, state, 180, 40, '900');
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(state, 888, 92);
    ctx.textAlign = 'left';
    this.text(`LV ${w.level}`, 790, 166, 32, '#bfe6df', '900');
    drawStars(ctx, 790, 180, w.rep);
    if (g.roomCode) this.text(`ROOM ${g.roomCode}`, 40, 214, 30, '#f2c12e', '900');
    else this.text(GAME_NAME.toUpperCase(), 40, 214, 26, '#6fa59c', '900');
    const next = LEVELS[w.level], prev = LEVELS[w.level - 1] || 0;
    ctx.fillStyle = '#163b37';
    rrect(ctx, 330, 186, 360, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#f2c12e';
    rrect(ctx, 330, 186, Math.max(22, 360 * (next ? Math.min(1, (w.xp - prev) / (next - prev)) : 1)), 22, 11);
    ctx.fill();
  }
}

export class Watch extends Panel {
  constructor() {
    super(256, 128, 0.07, 0.035);
  }

  stateKey(g) {
    const w = g.world;
    return `${Math.floor(w.time)}|${w.money}|${+w.open}`;
  }

  draw(g) {
    const ctx = this.ctx, w = g.world;
    ctx.fillStyle = '#101418';
    rrect(ctx, 0, 0, 256, 128, 24);
    ctx.fill();
    this.text(clock(w.time), 128, 54, 42, '#ffffff', '900', 'center');
    ctx.fillStyle = w.open ? '#3ddc84' : '#ff5c5c';
    ctx.beginPath();
    ctx.arc(26, 96, 9, 0, Math.PI * 2);
    ctx.fill();
    this.text(money(w.money), 140, 108, 36, '#ffe27a', '900', 'center');
  }
}

export class Sign extends Panel {
  constructor(outside) {
    super(512, 256, 0.56, 0.28);
    this.mesh.position.copy(SIGN_POS);
    if (outside) this.mesh.position.z += 0.012;
    else {
      this.mesh.position.z -= 0.012;
      this.mesh.rotation.y = Math.PI;
    }
  }

  stateKey(g) {
    const w = g.world;
    return `${+w.open}|${+w.closing}|${+w.over}`;
  }

  draw(g) {
    const ctx = this.ctx, w = g.world;
    const hov = this.hover.some(Boolean);
    ctx.fillStyle = w.open ? '#1e9e5a' : '#c0392b';
    rrect(ctx, 0, 0, 512, 256, 36);
    ctx.fill();
    ctx.strokeStyle = hov ? '#ffd54a' : '#ffffff';
    ctx.lineWidth = hov ? 18 : 10;
    rrect(ctx, 14, 14, 484, 228, 26);
    ctx.stroke();
    this.text(w.open ? 'OPEN' : 'CLOSED', 256, 162, 112, '#ffffff', '900', 'center');
    this.buttons.push({ id: 'sign', x: 0, y: 0, w: 512, h: 256, fn: () => g.act({ a: 'open' }) });
  }
}

// little floating text banner for messages while in VR
export class Toast extends Panel {
  constructor() {
    super(1024, 128, 0.9, 0.1125);
    this.msg = '';
    this.mesh.material.transparent = true;
    this.mesh.material.depthTest = false;
    this.mesh.renderOrder = 10;
  }

  stateKey() { return this.msg; }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, 1024, 128);
    if (!this.msg) return;
    ctx.fillStyle = 'rgba(20, 36, 34, 0.88)';
    rrect(ctx, 4, 8, 1016, 112, 30);
    ctx.fill();
    fitText(ctx, this.msg, 960, 44);
    ctx.fillStyle = '#fff4d6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.msg, 512, 66);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
}

