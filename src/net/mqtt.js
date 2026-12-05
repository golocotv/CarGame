// Minimal MQTT 3.1.1 client over WebSocket (QoS 0 only): connect (with a last will), subscribe, publish, ping.
// Just what the rooms need; no library. Messages are UTF-8 text (JSON).
const enc = new TextEncoder();
const dec = new TextDecoder();

export class MiniMqtt {
  // will: {topic, payload, retain} sent by the server if we vanish without saying goodbye
  static connect(url, { clientId, will = null, keepalive = 60, timeoutMs = 6000 }) {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(url, 'mqtt'); } catch (e) { reject(e); return; }
      ws.binaryType = 'arraybuffer';
      const client = new MiniMqtt(ws, keepalive);
      const timer = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, timeoutMs);
      ws.onopen = () => ws.send(connectPacket(clientId, will, keepalive));
      ws.onerror = () => { clearTimeout(timer); reject(new Error('websocket')); };
      client.onConnack = (code) => {
        clearTimeout(timer);
        if (code === 0) { client.startPing(); resolve(client); } else { ws.close(); reject(new Error(`refused ${code}`)); }
      };
    });
  }

  constructor(ws, keepalive) {
    this.ws = ws;
    this.keepalive = keepalive;
    this.buf = new Uint8Array(0);
    this.nextId = 1;
    this.onMessage = () => {};
    this.onClose = () => {};
    this.closed = false;
    ws.onmessage = (e) => this.receive(new Uint8Array(e.data));
    ws.onclose = () => { this.stop(); this.onClose(); };
  }

  startPing() {
    this.ping = setInterval(() => this.raw([0xc0, 0x00]), (this.keepalive * 1000) / 2);
  }

  stop() {
    this.closed = true;
    clearInterval(this.ping);
  }

  raw(bytes) {
    if (this.ws.readyState === 1) this.ws.send(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  }

  subscribe(filter) {
    const id = this.nextId++ & 0xffff || 1;
    this.raw(packet(0x82, [u16(id), str(filter), [0]]));
  }

  publish(topic, text, retain = false) {
    this.raw(packet(0x30 | (retain ? 1 : 0), [str(topic), enc.encode(text)]));
  }

  close() {
    if (this.closed) return;
    this.raw([0xe0, 0x00]); // DISCONNECT: a clean goodbye, so the will is not sent
    this.stop();
    this.ws.close();
  }

  // the stream may split or join packets: keep a buffer and cut complete packets out of it
  receive(chunk) {
    const b = new Uint8Array(this.buf.length + chunk.length);
    b.set(this.buf); b.set(chunk, this.buf.length);
    this.buf = b;
    for (;;) {
      if (this.buf.length < 2) return;
      let len = 0, mult = 1, i = 1, byte;
      do {
        if (i >= this.buf.length) return;
        byte = this.buf[i++];
        len += (byte & 127) * mult;
        mult *= 128;
      } while (byte & 128);
      if (this.buf.length < i + len) return;
      const type = this.buf[0], body = this.buf.subarray(i, i + len);
      this.buf = this.buf.slice(i + len);
      this.handle(type, body);
    }
  }

  handle(type, body) {
    const kind = type >> 4;
    if (kind === 2) this.onConnack?.(body[1]); // CONNACK
    else if (kind === 3) { // PUBLISH
      const tl = (body[0] << 8) | body[1];
      const topic = dec.decode(body.subarray(2, 2 + tl));
      let p = 2 + tl;
      if ((type >> 1) & 3) p += 2; // packet id (QoS > 0)
      this.onMessage(topic, dec.decode(body.subarray(p)));
    }
  }
}

function connectPacket(clientId, will, keepalive) {
  let flags = 0x02; // clean session
  const payload = [str(clientId)];
  if (will) {
    flags |= 0x04 | (will.retain ? 0x20 : 0);
    payload.push(str(will.topic), u16len(enc.encode(will.payload)));
  }
  return packet(0x10, [str('MQTT'), [4, flags], u16(keepalive), ...payload]);
}

function packet(header, parts) {
  const body = concat(parts.map((p) => (p instanceof Uint8Array ? p : new Uint8Array(p))));
  const len = [];
  let n = body.length;
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; len.push(d); } while (n > 0);
  return concat([new Uint8Array([header, ...len]), body]);
}

function str(s) { return u16len(enc.encode(s)); }
function u16len(bytes) { return concat([u16(bytes.length), bytes]); }
function u16(n) { return new Uint8Array([(n >> 8) & 0xff, n & 0xff]); }

function concat(arrays) {
  const out = new Uint8Array(arrays.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
}
