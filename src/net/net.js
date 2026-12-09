// Rooms through a public MQTT broker over WebSocket (src/net/mqtt.js). Every device only connects *out* to the
// broker, so it works on any Wi-Fi or mobile network. The host keeps the player list; states go to everyone.
// Anyone who knew a room code could read it (public broker): only nicknames, looks and positions are sent.
//
// Topics under <roomPrefix><CODE>/
//   room   (retained) host is here: {v}. Host's last will clears it, so a vanished host closes the room.
//   host   to the host: {t:'hello', nonce, name, look}, {t:'bye', nonce} (also each client's last will)
//   all    from the host: {t:'welcome', nonce, you, players}, {t:'join', p}, {t:'leave', id}, {t:'full', nonce}
//   s/<id> a player's state: {d:[...STATE_LEN numbers]} (see main.js sendState)
import { CONFIG } from '../config.js';
import { MiniMqtt } from './mqtt.js';
import { sanitizeLook, sanitizeName } from '../player/look.js';

export const STATE_LEN = 46;
const PROTOCOL = 9;

export class Net {
  constructor() {
    this.mqtt = null;
    this.isHost = false;
    this.code = '';
    this.you = 0; // our player id (slot): host = 0
    this.players = new Map(); // id -> {id, name, look} (others only)
    this.seen = new Map(); // id -> last time we heard from them (ms)
    this.nonces = new Map(); // host: client nonce -> id
    this.handlers = {};
  }

  on(event, fn) { this.handlers[event] = fn; return this; }
  emit(event, ...args) { this.handlers[event]?.(...args); }
  get count() { return this.players.size + 1; }
  topic(t) { return `${CONFIG.net.roomPrefix}${this.code}/${t}`; }
  pub(t, msg, retain = false) { this.mqtt?.publish(this.topic(t), JSON.stringify(msg), retain); }

  // ------------------------------------------------------------ host
  static async host(name, look) {
    const net = new Net();
    net.isHost = true;
    net.me = { id: 0, name: sanitizeName(name), look: sanitizeLook(look), app: CONFIG.version };
    // the room code goes in the last will, so connect first with a code and change it if it's taken
    for (let tries = 0; tries < 4; tries++) {
      net.code = randomCode();
      const mqtt = await firstConnection((url) => connectTo(url, { clientId: clientId(), will: { topic: net.topic('room'), payload: '', retain: true } }));
      if (!mqtt) break;
      if (await roomExists(mqtt, net.topic('room'))) { mqtt.close(); continue; } // code in use: another code
      net.mqtt = mqtt;
      net.broker = mqtt.url;
      mqtt.onMessage = (topic, text) => net.hostMessage(topic, text);
      mqtt.onClose = () => net.lost();
      mqtt.subscribe(net.topic('host'));
      mqtt.subscribe(net.topic('s/+'));
      net.pub('room', { v: PROTOCOL }, true);
      net.watch();
      return net;
    }
    throw new Error('No se pudo conectar al servidor de salas');
  }

  hostMessage(topic, text) {
    const msg = parse(text);
    if (!msg) return;
    if (topic === this.topic('host')) {
      const nonce = typeof msg.nonce === 'string' ? msg.nonce.slice(0, 40) : null;
      if (!nonce) return;
      if (msg.t === 'hello') {
        let id = this.nonces.get(nonce);
        if (id === undefined) {
          id = this.freeId();
          if (id < 0) { this.pub('all', { t: 'full', nonce }); return; }
          this.nonces.set(nonce, id);
        }
        const p = { id, name: sanitizeName(msg.name), look: sanitizeLook(msg.look), app: cleanApp(msg.app) };
        const isNew = !this.players.has(id);
        this.players.set(id, p);
        this.seen.set(id, performance.now());
        this.pub('all', { t: 'welcome', nonce, you: id, players: [this.me, ...[...this.players.values()].filter((q) => q.id !== id)] });
        if (isNew) { this.pub('all', { t: 'join', p }); this.emit('join', p); }
      } else if (msg.t === 'bye') {
        const id = this.nonces.get(nonce);
        if (id !== undefined) this.drop(id);
      }
      return;
    }
    this.stateMessage(topic, msg);
  }

  freeId() {
    const used = new Set(this.nonces.values());
    for (let i = 1; i < CONFIG.net.maxPlayers; i++) if (!used.has(i)) return i;
    return -1;
  }

  drop(id) {
    for (const [n, i] of this.nonces) if (i === id) this.nonces.delete(n);
    this.seen.delete(id);
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.pub('all', { t: 'leave', id });
    this.emit('leave', p);
  }

  // ------------------------------------------------------------ client
  static async join(code, name, look) {
    const net = new Net();
    net.code = code;
    net.nonce = clientId();
    // ask every broker at once; the room is on whichever one its host reached (a broker that's down costs no time)
    let reached = 0;
    const mqtt = await new Promise((resolve) => {
      let left = CONFIG.net.brokers.length, won = null;
      const done = () => { if (--left === 0 && !won) resolve(null); };
      for (const url of CONFIG.net.brokers) {
        connectTo(url, { clientId: clientId(), will: { topic: net.topic('host'), payload: JSON.stringify({ t: 'bye', nonce: net.nonce }), retain: false } })
          .then(async (m) => {
            reached++;
            const here = !won && await roomExists(m, net.topic('room'));
            if (here && !won) { won = m; resolve(m); } else m.close();
            done();
          }, done);
      }
    });
    if (mqtt) {
      const url = mqtt.url;
      net.mqtt = mqtt;
      net.broker = url;
      const welcome = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), CONFIG.net.connectTimeoutMs);
        mqtt.onMessage = (topic, text) => {
          const msg = parse(text);
          if (!msg || topic !== net.topic('all') || msg.nonce !== net.nonce) return;
          if (msg.t === 'full' || msg.t === 'welcome') { clearTimeout(timer); resolve(msg); }
        };
        mqtt.subscribe(net.topic('all'));
        setTimeout(() => net.pub('host', { t: 'hello', nonce: net.nonce, name: sanitizeName(name), look: sanitizeLook(look), app: CONFIG.version }), 300);
      });
      if (!welcome) { mqtt.close(); throw new Error(`La sala ${code} no responde`); }
      if (welcome.t === 'full') { mqtt.close(); throw new Error('La sala está llena'); }
      if (!Number.isInteger(welcome.you) || welcome.you < 1 || welcome.you >= CONFIG.net.maxPlayers) { mqtt.close(); throw new Error('Error de conexión'); }
      net.you = welcome.you;
      for (const p of Array.isArray(welcome.players) ? welcome.players : []) net.addRemote(p);
      net.seen.set(0, performance.now());
      mqtt.onMessage = (topic, text) => net.clientMessage(topic, text);
      mqtt.onClose = () => net.lost();
      mqtt.subscribe(net.topic('s/+'));
      mqtt.subscribe(net.topic('room'));
      net.watch();
      return net;
    }
    throw new Error(reached ? `No existe la sala ${code}` : 'No se pudo conectar al servidor de salas');
  }

  addRemote(p) {
    if (!p || !Number.isInteger(p.id) || p.id === this.you || p.id < 0 || p.id >= CONFIG.net.maxPlayers) return null;
    const clean = { id: p.id, name: sanitizeName(p.name), look: sanitizeLook(p.look), app: cleanApp(p.app) };
    this.players.set(clean.id, clean);
    this.seen.set(clean.id, performance.now());
    return clean;
  }

  clientMessage(topic, text) {
    if (topic === this.topic('room')) { if (!text) this.lost(); return; } // the host left: room cleared
    const msg = parse(text);
    if (!msg) return;
    if (topic === this.topic('all')) {
      if (msg.t === 'join') {
        const isNew = !this.players.has(msg.p?.id);
        const p = this.addRemote(msg.p);
        if (p && isNew) this.emit('join', p);
      } else if (msg.t === 'leave' && this.players.has(msg.id)) {
        const p = this.players.get(msg.id);
        this.players.delete(msg.id);
        this.emit('leave', p);
      }
      return;
    }
    this.stateMessage(topic, msg);
  }

  // ------------------------------------------------------------ both
  stateMessage(topic, msg) {
    const prefix = this.topic('s/');
    if (!topic.startsWith(prefix)) return;
    const id = Number(topic.slice(prefix.length));
    if (!Number.isInteger(id) || id === this.you || !this.players.has(id)) return;
    const d = cleanState(msg.d);
    if (!d) return;
    this.seen.set(id, performance.now());
    this.emit('state', id, d);
  }

  sendState(d) {
    this.pub(`s/${this.you}`, { d });
  }

  // host: drop silent players; client: notice a silent host
  watch() {
    const limit = CONFIG.net.timeoutS * 1000;
    this.watchTimer = setInterval(() => {
      const now = performance.now();
      if (this.isHost) {
        for (const id of [...this.players.keys()]) if (now - (this.seen.get(id) || now) > limit) this.drop(id);
      } else if (now - (this.seen.get(0) || now) > limit) this.lost();
    }, 1000);
  }

  // connection to the broker lost (or, for a client, the host is gone)
  lost() {
    if (this.gone) return;
    this.gone = true;
    clearInterval(this.watchTimer);
    this.emit('closed');
  }

  close() {
    clearInterval(this.watchTimer);
    this.gone = true;
    if (this.mqtt && !this.mqtt.closed) {
      if (this.isHost) this.mqtt.publish(this.topic('room'), '', true); // clear the room
      else this.pub('host', { t: 'bye', nonce: this.nonce });
      this.mqtt.close();
    }
    this.mqtt = null;
  }
}

function connectTo(url, opts) {
  return MiniMqtt.connect(url, { ...opts, timeoutMs: CONFIG.net.connectTimeoutMs }).then((m) => { m.url = url; return m; });
}

// connect to every broker at once and keep the first that answers (a broker that's down costs no time)
function firstConnection(connect) {
  return new Promise((resolve) => {
    let left = CONFIG.net.brokers.length, won = null;
    for (const url of CONFIG.net.brokers) {
      connect(url).then((m) => {
        if (won) m.close(); else { won = m; resolve(m); }
      }, () => { if (--left === 0 && !won) resolve(null); });
    }
  });
}

// does the retained "room" message exist? (a retained message arrives right after subscribing)
function roomExists(mqtt, topic) {
  return new Promise((resolve) => {
    const prev = mqtt.onMessage;
    const timer = setTimeout(() => { mqtt.onMessage = prev; resolve(false); }, CONFIG.net.roomCheckMs);
    mqtt.onMessage = (t, text) => {
      if (t !== topic) return prev(t, text);
      clearTimeout(timer);
      mqtt.onMessage = prev;
      resolve(!!text);
    };
    mqtt.subscribe(topic);
  });
}

function parse(text) {
  if (!text || text.length > 4000) return null;
  try { const m = JSON.parse(text); return m && typeof m === 'object' ? m : null; } catch { return null; }
}

// States from other versions are fine: fields are only ever added at the end, so a shorter state is padded
// with zeros (the feature is just off) and a longer one is cut (fields we don't know yet).
const MIN_STATE = 18;
function cleanState(d) {
  if (!Array.isArray(d) || d.length < MIN_STATE || d.length > 64) return null;
  for (const v of d) if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 5000) return null;
  const out = d.slice(0, STATE_LEN);
  while (out.length < STATE_LEN) out.push(0);
  return out;
}

// game version of a player ("25.0"), or '' if they didn't say (older versions)
function cleanApp(v) { return typeof v === 'string' && /^\d{1,3}(\.\d{1,3})?$/.test(v) ? v : ''; }

// is version a newer than b? ("25.0" vs "24.1")
export function newerVersion(a, b) {
  const [a1, a2 = 0] = String(a).split('.').map(Number), [b1, b2 = 0] = String(b).split('.').map(Number);
  return a1 > b1 || (a1 === b1 && a2 > b2);
}

function randomCode() {
  const N = CONFIG.net;
  let s = '';
  for (let i = 0; i < N.codeLength; i++) s += N.codeLetters[Math.floor(Math.random() * N.codeLetters.length)];
  return s;
}

function clientId() {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return 'lujan-' + [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
