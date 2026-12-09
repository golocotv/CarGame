// All sounds are synthesized with the Web Audio API (no audio files, no library).
// Sounds with a position get quieter with distance and pan left/right from the listener (the camera).
// Browsers only allow audio after a tap/click/key: unlock() runs on the first one.
import { CONFIG } from '../config.js';

let ctx = null, master = null, noiseBuf = null;
let muted = false;
const L = { x: 0, z: 0, yaw: 0 }; // listener
const voices = new Map(); // looping sounds by key: engine, sirens, horns

try { muted = localStorage.getItem('lujan-muted') === '1'; } catch { /* private mode */ }

export const Sound = {
  get muted() { return muted; },

  unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : CONFIG.sound.volume;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iOS */ }
    }
    if (ctx.state === 'suspended') ctx.resume();
  },

  setMuted(m) {
    muted = m;
    try { localStorage.setItem('lujan-muted', m ? '1' : '0'); } catch { /* private mode */ }
    if (master) master.gain.setTargetAtTime(m ? 0 : CONFIG.sound.volume, ctx.currentTime, 0.05);
  },

  listener(x, z, yaw) { L.x = x; L.z = z; L.yaw = yaw; },

  // for tests (?debug): is audio running, and which loops are playing
  state() { return { ctx: ctx?.state || 'none', loops: [...voices.keys()] }; },

  // ------------------------------------------------------------- one-shots
  coin() { chord([1318.5, 1975.5], 0.09, 0.22, 'square', 0.18); },
  buy() { chord([784, 988, 1175, 1568], 0.07, 0.35, 'triangle', 0.25); },
  reward() { chord([523, 659, 784, 1047], 0.08, 0.4, 'triangle', 0.22); },
  clap(x, z) { noise(0.09, 1800, 0.9, at(x, z, 30)); },
  jump() { sweep(260, 520, 0.12, 'sine', 0.12); },
  land() { noise(0.07, 300, 0.5, 0.35); },
  step(run) { noise(0.045, run ? 900 : 700, 1.2, run ? 0.22 : 0.15); },
  door() { noise(0.08, 250, 0.7, 0.45); sweep(160, 90, 0.08, 'square', 0.06); },
  bonk(x, z) { sweep(180, 60, 0.25, 'triangle', 0.5 * at(x, z, 40)); noise(0.12, 500, 0.6, 0.4 * at(x, z, 40)); },
  spray(time) { noise(time, 4000, 0.5, 0.18, 0.3); },
  skid() { noise(0.09, 2600, 3, 0.1); },
  thud() { sweep(140, 50, 0.22, 'sine', 0.45); noise(0.12, 300, 0.8, 0.35); },
  whoosh() { sweep(300, 950, 0.18, 'sine', 0.1); },
  boing() { sweep(420, 110, 0.3, 'triangle', 0.28); },
  secret() { chord([523, 659, 784, 1047, 1319, 1568], 0.09, 0.9, 'triangle', 0.25); },
  turbo() { noise(0.7, 1100, 0.7, 0.35, 0.05); sweep(120, 420, 0.5, 'sawtooth', 0.12); },
  pop() { sweep(600, 1200, 0.06, 'sine', 0.15); },
  chat() { chord([880, 1320], 0.05, 0.12, 'sine', 0.12); },
  whistle() { sweep(1400, 2200, 0.12, 'sine', 0.2); setTimeout(() => sweep(1400, 2400, 0.2, 'sine', 0.2), 160); },
  bark(x, z) { const g = at(x, z, 60); if (g > 0.01) { sweep(500, 300, 0.09, 'sawtooth', 0.25 * g); setTimeout(() => sweep(520, 280, 0.1, 'sawtooth', 0.25 * g), 150); } },
  // church bell: a few tolls from (x, z)
  bells(x, z, n = 3) {
    const g = at(x, z, CONFIG.sound.bellRange);
    if (g < 0.01) return;
    for (let i = 0; i < n; i++) setTimeout(() => bell(196, g, pan(x, z)), i * 1600);
  },
  // a bird somewhere around you
  chirp() {
    if (!ok()) return;
    const p = Math.random() * 2 - 1, base = 2500 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) setTimeout(() => sweep(base, base * 1.35, 0.07, 'sine', 0.06, p), i * 110);
  },
  // train horn
  trainHorn(x, z) { const g = at(x, z, 400); if (g > 0.01) { tone([311, 370, 466], 1.2, 'sawtooth', 0.12 * g, pan(x, z)); } },

  // ------------------------------------------------------------- loops (call every frame with the state; key = which one)
  // engine of the vehicle you drive: speed (m/s), throttle 0..1, kind
  engine(key, on, speed = 0, throttle = 0, kind = 'own') {
    if (!ok() || !on || kind === 'bike') { stop(key); return; }
    const E = CONFIG.sound.engine[kind] || CONFIG.sound.engine.car;
    let v = voices.get(key);
    if (!v) {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'square';
      f.type = 'lowpass'; f.Q.value = 2;
      g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(master);
      o1.start(); o2.start();
      v = { nodes: [o1, o2], o1, o2, f, g, out: g };
      voices.set(key, v);
    }
    const t = ctx.currentTime, rpm = E.idle + Math.abs(speed) * E.perMs + throttle * E.rev;
    v.o1.frequency.setTargetAtTime(rpm, t, 0.08);
    v.o2.frequency.setTargetAtTime(rpm * 0.502, t, 0.08);
    v.f.frequency.setTargetAtTime(400 + rpm * 6 + throttle * 600, t, 0.1);
    v.g.gain.setTargetAtTime(E.volume * (0.55 + 0.45 * throttle), t, 0.1);
  },

  // a horn held down at (x, z) (null = right here); kind: what's honking
  horn(key, on, kind = 'own', x = null, z = null) {
    if (!ok() || !on) { stop(key, 0.04); return; }
    const g0 = x === null ? 1 : at(x, z, CONFIG.sound.hornRange);
    let v = voices.get(key);
    if (!v) {
      if (kind === 'bike') { bellRing(g0, x === null ? 0 : pan(x, z)); voices.set(key, { nodes: [], once: true }); return; }
      const H = CONFIG.sound.horn[kind] || CONFIG.sound.horn.car;
      const g = ctx.createGain(), p = ctx.createStereoPanner(), f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 2200;
      g.gain.value = 0;
      const nodes = H.map((hz) => { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = hz; o.connect(f); o.start(); return o; });
      f.connect(g); g.connect(p); p.connect(master);
      v = { nodes, g, p, out: g };
      voices.set(key, v);
    }
    if (v.once) return;
    v.g.gain.setTargetAtTime(0.16 * g0, ctx.currentTime, 0.02);
    v.p.pan.setTargetAtTime(x === null ? 0 : pan(x, z), ctx.currentTime, 0.05);
  },

  // a wailing siren at (x, z) (null = you're driving it)
  siren(key, on, x = null, z = null) {
    const g0 = !on || !ok() ? 0 : x === null ? 0.6 : at(x, z, CONFIG.sound.sirenRange);
    if (g0 < 0.01) { stop(key, 0.2); return; }
    let v = voices.get(key);
    if (!v) {
      const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(), p = ctx.createStereoPanner();
      o.type = 'triangle'; o.frequency.value = 780;
      lfo.type = 'square'; lfo.frequency.value = 1.4; lg.gain.value = 170;
      lfo.connect(lg); lg.connect(o.frequency);
      g.gain.value = 0;
      o.connect(g); g.connect(p); p.connect(master);
      o.start(); lfo.start();
      v = { nodes: [o, lfo], g, p, out: g };
      voices.set(key, v);
    }
    v.g.gain.setTargetAtTime(0.13 * g0, ctx.currentTime, 0.1);
    v.p.pan.setTargetAtTime(x === null ? 0 : pan(x, z), ctx.currentTime, 0.1);
  },

  // stop every loop whose key isn't in `keep` (e.g. sirens of ambulances that left)
  prune(prefix, keep) {
    for (const k of voices.keys()) if (k.startsWith(prefix) && !keep.has(k)) stop(k, 0.2);
  },
};

// ------------------------------------------------------------- helpers
function ok() { return !!ctx && ctx.state === 'running' && !muted; }

// gain from distance (1 close, 0 at `range` m)
function at(x, z, range) {
  if (x === undefined || x === null) return 1;
  const d = Math.hypot(x - L.x, z - L.z);
  const k = Math.max(0, 1 - d / range);
  return k * k;
}

// -1 left .. 1 right, relative to where the listener looks (forward = (−sin yaw, −cos yaw))
function pan(x, z) {
  const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz) || 1;
  const right = (dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d;
  return Math.max(-1, Math.min(1, right)) * 0.8;
}

function stop(key, fade = 0.08) {
  const v = voices.get(key);
  if (!v) return;
  voices.delete(key);
  if (!ctx || !v.out) return;
  v.out.gain.setTargetAtTime(0, ctx.currentTime, fade);
  setTimeout(() => { for (const n of v.nodes) { try { n.stop(); } catch { /* already */ } n.disconnect(); } v.out.disconnect(); }, fade * 6000 + 50);
}

function env(g, t, peak, attack, dur) {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function out(p = 0) {
  if (!p) return master;
  const s = ctx.createStereoPanner();
  s.pan.value = p;
  s.connect(master);
  return s;
}

function chord(freqs, step, dur, type, vol) {
  if (!ok()) return;
  freqs.forEach((hz, i) => {
    const t = ctx.currentTime + i * step, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = hz;
    env(g, t, vol, 0.005, dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  });
}

function tone(freqs, dur, type, vol, p = 0) {
  if (!ok()) return;
  const t = ctx.currentTime, g = ctx.createGain(), f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 1500;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.08);
  g.gain.setValueAtTime(vol, t + dur - 0.15);
  g.gain.linearRampToValueAtTime(0, t + dur);
  f.connect(g); g.connect(out(p));
  for (const hz of freqs) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
}

function sweep(f0, f1, dur, type, vol, p = 0) {
  if (!ok() || vol < 0.003) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, vol, 0.01, dur);
  o.connect(g); g.connect(out(p));
  o.start(t); o.stop(t + dur + 0.05);
}

function noise(dur, freq, q, vol, attack = 0.003) {
  if (!ok() || vol < 0.003) return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  env(g, t, vol, Math.min(attack, dur / 2), dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

// bell: a few inharmonic partials with a long decay
function bell(hz, vol, p) {
  if (!ok()) return;
  const t = ctx.currentTime, o = out(p);
  for (const [k, a, d] of [[1, 1, 4], [2, 0.6, 3], [2.4, 0.4, 2.5], [3, 0.3, 2], [4.2, 0.2, 1.5]]) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = hz * k;
    env(g, t, 0.22 * vol * a, 0.005, d);
    osc.connect(g); g.connect(o);
    osc.start(t); osc.stop(t + d + 0.1);
  }
}

// bicycle bell: "ring ring"
function bellRing(vol, p) {
  if (!ok()) return;
  for (let i = 0; i < 2; i++) setTimeout(() => {
    const t = ctx.currentTime, o = out(p);
    for (const hz of [2100, 2650]) {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = hz;
      env(g, t, 0.1 * vol, 0.003, 0.35);
      osc.connect(g); g.connect(o);
      osc.start(t); osc.stop(t + 0.4);
    }
  }, i * 180);
}
