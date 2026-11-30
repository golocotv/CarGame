// Peer-to-peer rooms through PeerJS (vendor/peerjs.min.js, global `Peer`). Star layout: the host relays.
// The room code is part of the host's peer id. Everything received from others is validated here.
//
// Messages (JSON):
//   client -> host : {t:'hello', name, look}            then {t:'s', d:[state]} at CONFIG.net.sendHz
//   host -> client : {t:'welcome', you, players:[{id, name, look}]}, {t:'join', p}, {t:'leave', id},
//                    {t:'s', id, d:[state]} (host's own and relayed), {t:'full'}
// state: [mode (0 on foot, 1 driving), px, py, pz, heading, speed, cx, cy, cz, cheading, cpitch, croll, steer, cspeed]
import { CONFIG } from '../config.js';
import { sanitizeLook, sanitizeName } from '../player/look.js';

const STATE_LEN = 14;

export class Net {
  constructor() {
    this.peer = null;
    this.isHost = false;
    this.code = '';
    this.you = 0; // our player id (slot): host = 0
    this.players = new Map(); // id -> {id, name, look} (others only)
    this.conns = new Map(); // host: id -> DataConnection; client: 0 -> connection to the host
    this.handlers = {};
  }

  on(event, fn) { this.handlers[event] = fn; return this; }
  emit(event, ...args) { this.handlers[event]?.(...args); }

  get count() { return this.players.size + 1; }

  // ------------------------------------------------------------ host
  static host(name, look) {
    const net = new Net();
    net.isHost = true;
    net.me = { id: 0, name: sanitizeName(name), look: sanitizeLook(look) };
    const N = CONFIG.net;
    return new Promise((resolve, reject) => {
      let tries = 0;
      const attempt = () => {
        net.code = randomCode();
        const peer = new Peer(N.roomPrefix + net.code, { debug: 0 });
        const timer = setTimeout(() => { peer.destroy(); reject(new Error('No se pudo conectar al servidor de salas')); }, N.connectTimeoutMs);
        peer.on('open', () => { clearTimeout(timer); net.peer = peer; net.watch(); resolve(net); });
        peer.on('error', (err) => {
          clearTimeout(timer);
          if (!net.peer) {
            peer.destroy();
            if (err.type === 'unavailable-id' && tries++ < 4) attempt(); // code taken: try another
            else reject(new Error(errorText(err)));
          }
        });
        peer.on('connection', (conn) => net.accept(conn));
        peer.on('disconnected', () => { if (net.peer && !peer.destroyed) peer.reconnect(); }); // keep the room code reachable
      };
      attempt();
    });
  }

  accept(conn) {
    let id = null;
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      conn.lastSeen = performance.now();
      if (id === null) {
        if (msg.t !== 'hello') return;
        if (this.count >= CONFIG.net.maxPlayers) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); return; }
        id = this.freeId();
        const p = { id, name: sanitizeName(msg.name), look: sanitizeLook(msg.look) };
        conn.send({ t: 'welcome', you: id, players: [this.me, ...this.players.values()] });
        this.broadcast({ t: 'join', p });
        this.players.set(id, p);
        this.conns.set(id, conn);
        this.emit('join', p);
        return;
      }
      if (msg.t === 's') {
        const d = cleanState(msg.d);
        if (!d) return;
        this.emit('state', id, d);
        this.broadcast({ t: 's', id, d }, id);
      }
    });
    const gone = () => {
      if (id === null || !this.players.has(id)) return;
      const p = this.players.get(id);
      this.players.delete(id);
      this.conns.delete(id);
      this.broadcast({ t: 'leave', id });
      this.emit('leave', p);
    };
    conn.on('close', gone);
    conn.on('error', gone);
    conn.gone = gone;
  }

  // drop anyone we haven't heard from in a while (a closed phone or a lost connection may never say goodbye)
  watch() {
    const limit = CONFIG.net.timeoutS * 1000;
    this.watchTimer = setInterval(() => {
      const now = performance.now();
      if (this.isHost) {
        for (const c of [...this.conns.values()]) if (now - (c.lastSeen || now) > limit) { c.gone?.(); c.close(); }
      } else if (now - this.lastFromHost > limit) {
        clearInterval(this.watchTimer);
        this.emit('closed');
      }
    }, 1000);
  }

  freeId() {
    for (let i = 1; i < CONFIG.net.maxPlayers; i++) if (!this.players.has(i)) return i;
    return -1;
  }

  broadcast(msg, except = -1) {
    for (const [id, c] of this.conns) if (id !== except && c.open) c.send(msg);
  }

  // ------------------------------------------------------------ client
  static join(code, name, look) {
    const net = new Net();
    const N = CONFIG.net;
    net.code = code;
    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      let done = false;
      const fail = (text) => { if (done) return; done = true; clearTimeout(timer); peer.destroy(); reject(new Error(text)); };
      const timer = setTimeout(() => fail(`No se encontró la sala ${code}`), N.connectTimeoutMs);
      peer.on('error', (err) => fail(err.type === 'peer-unavailable' ? `No existe la sala ${code}` : errorText(err)));
      peer.on('open', () => {
        const conn = peer.connect(N.roomPrefix + code, { serialization: 'json', reliable: true });
        conn.on('open', () => conn.send({ t: 'hello', name: sanitizeName(name), look: sanitizeLook(look) }));
        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          net.lastFromHost = performance.now();
          if (!done) {
            if (msg.t === 'full') fail('La sala está llena');
            if (msg.t !== 'welcome' || !Number.isInteger(msg.you)) return;
            done = true;
            clearTimeout(timer);
            net.peer = peer;
            net.you = msg.you;
            net.conns.set(0, conn);
            for (const p of Array.isArray(msg.players) ? msg.players : []) net.addRemote(p);
            net.watch();
            resolve(net);
            return;
          }
          net.fromHost(msg);
        });
        conn.on('close', () => { if (done) { clearInterval(net.watchTimer); net.emit('closed'); } else fail('La sala se cerró'); });
      });
    });
  }

  addRemote(p) {
    if (!p || !Number.isInteger(p.id) || p.id === this.you || p.id < 0 || p.id >= CONFIG.net.maxPlayers) return null;
    const clean = { id: p.id, name: sanitizeName(p.name), look: sanitizeLook(p.look) };
    this.players.set(clean.id, clean);
    return clean;
  }

  fromHost(msg) {
    if (msg.t === 'join') { const p = this.addRemote(msg.p); if (p) this.emit('join', p); }
    else if (msg.t === 'leave' && this.players.has(msg.id)) { const p = this.players.get(msg.id); this.players.delete(msg.id); this.emit('leave', p); }
    else if (msg.t === 's' && this.players.has(msg.id)) { const d = cleanState(msg.d); if (d) this.emit('state', msg.id, d); }
  }

  // ------------------------------------------------------------ both
  sendState(d) {
    if (this.isHost) this.broadcast({ t: 's', id: 0, d });
    else { const c = this.conns.get(0); if (c?.open) c.send({ t: 's', d }); }
  }

  close() {
    clearInterval(this.watchTimer);
    this.peer?.destroy();
    this.peer = null;
  }
}

function cleanState(d) {
  if (!Array.isArray(d) || d.length !== STATE_LEN) return null;
  for (const v of d) if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 5000) return null;
  return d;
}

function randomCode() {
  const N = CONFIG.net;
  let s = '';
  for (let i = 0; i < N.codeLength; i++) s += N.codeLetters[Math.floor(Math.random() * N.codeLetters.length)];
  return s;
}

function errorText(err) {
  if (err?.type === 'network' || err?.type === 'server-error' || err?.type === 'socket-error') return 'Sin conexión con el servidor de salas';
  if (err?.type === 'browser-incompatible') return 'Este navegador no permite multijugador';
  return 'Error de conexión';
}
