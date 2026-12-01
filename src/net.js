import { Peer } from '../lib/peerjs.min.js';
import { PEER_PREFIX, NET_VERSION, MAX_PLAYERS } from './config.js';

// peer to peer over webrtc. the host runs the shop, everyone else just sends
// what they do and gets snapshots back. peerjs's free server only does the matchmaking.

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

function peerOptions() {
  // ?peer=host:port lets you point at your own peerjs server
  const q = new URLSearchParams(location.search).get('peer');
  const opts = { debug: 0 };
  if (q) {
    const [host, port] = q.split(':');
    Object.assign(opts, { host, port: Number(port) || 443, path: '/', secure: location.protocol === 'https:' && host !== 'localhost' });
  }
  return opts;
}

export class Net {
  constructor() {
    this.peer = null;
    this.code = null;
    this.isHost = false;
    this.conn = null; // client -> host
    this.clients = new Map(); // host: playerId -> { conn, name }
    this.nextId = 2;
    this.onMessage = () => {};
    this.onJoin = () => {};
    this.onLeave = () => {};
    this.onLost = () => {};
    this.lastHeard = 0;
  }

  openPeer(id) {
    return new Promise((resolve, reject) => {
      const peer = id ? new Peer(id, peerOptions()) : new Peer(peerOptions());
      let opened = false;
      const timer = setTimeout(() => { if (!opened) { peer.destroy(); reject(new Error('Could not reach the matchmaking server')); } }, 12000);
      peer.on('open', () => {
        opened = true;
        clearTimeout(timer);
        resolve(peer);
      });
      peer.on('error', (err) => {
        if (!opened) {
          clearTimeout(timer);
          peer.destroy();
          reject(err);
        } else if (this.onPeerError) this.onPeerError(err);
      });
      peer.on('disconnected', () => {
        // lost the matchmaking server, existing games keep working. try to get back for new joins
        if (!peer.destroyed) setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 3000);
      });
    });
  }

  async host() {
    this.isHost = true;
    for (let tries = 0; tries < 5; tries++) {
      const code = makeCode();
      try {
        this.peer = await this.openPeer(PEER_PREFIX + code);
        this.code = code;
        break;
      } catch (err) {
        if (err && err.type === 'unavailable-id') continue;
        throw err;
      }
    }
    if (!this.peer) throw new Error('Could not make a room, try again');
    this.peer.on('connection', (conn) => this.incoming(conn));
    return this.code;
  }

  incoming(conn) {
    let id = 0;
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (!id) {
        if (msg.t !== 'hello') return;
        if (msg.v !== NET_VERSION) { conn.send({ t: 'bye', why: 'Different game version, refresh the page' }); setTimeout(() => conn.close(), 500); return; }
        if (this.clients.size + 1 >= MAX_PLAYERS) { conn.send({ t: 'bye', why: 'Room is full' }); setTimeout(() => conn.close(), 500); return; }
        id = this.nextId++;
        const name = String(msg.n || 'Player').slice(0, 14);
        this.clients.set(id, { conn, name });
        this.onJoin(id, name);
        return;
      }
      this.onMessage(id, msg);
    });
    const gone = () => {
      if (id && this.clients.has(id)) {
        this.clients.delete(id);
        this.onLeave(id);
      }
    };
    conn.on('close', gone);
    conn.on('error', gone);
  }

  join(code, name) {
    this.isHost = false;
    return new Promise((resolve, reject) => {
      this.openPeer(null).then((peer) => {
        this.peer = peer;
        const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
        this.conn = conn;
        let done = false;
        const fail = (msg) => { if (!done) { done = true; clearTimeout(timer); reject(new Error(msg)); } };
        const timer = setTimeout(() => fail('No answer from that room'), 15000);
        this.onPeerError = (err) => {
          if (err && err.type === 'peer-unavailable') fail('Room not found. Check the code?');
          else if (!done) fail('Connection problem: ' + (err && err.type ? err.type : 'unknown'));
        };
        conn.on('open', () => conn.send({ t: 'hello', n: name, v: NET_VERSION }));
        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          this.lastHeard = performance.now();
          if (msg.t === 'bye') {
            if (done) this.onLost(msg.why);
            else fail(msg.why || 'Host said no');
            return;
          }
          if (msg.t === 'welcome' && !done) {
            done = true;
            clearTimeout(timer);
            this.code = code;
            resolve(msg);
          }
          this.onMessage(1, msg);
        });
        conn.on('close', () => { if (done) this.onLost('The host left the game'); else fail('Connection closed'); });
        conn.on('error', () => fail('Connection error'));
      }, reject);
    });
  }

  // host -> one client
  sendTo(id, msg) {
    const c = this.clients.get(id);
    if (c && c.conn.open) c.conn.send(msg);
  }

  // host -> everybody
  broadcast(msg) {
    for (const c of this.clients.values()) if (c.conn.open) c.conn.send(msg);
  }

  // client -> host
  send(msg) {
    if (this.conn && this.conn.open) this.conn.send(msg);
  }

  close() {
    try {
      if (this.isHost) this.broadcast({ t: 'bye', why: 'The host closed the game' });
      if (this.peer) this.peer.destroy();
    } catch (e) { /* already gone */ }
    this.peer = null;
    this.conn = null;
    this.clients.clear();
  }
}
