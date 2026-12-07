// Time-trial races. Each race has a start/finish gate (checkered banner) and checkpoints shown one at a time
// as a light column. Go through the gate to start (walking or driving), hit every checkpoint, come back
// through the gate. Best times are saved; friends in the room see your times.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class Races {
  // hooks: {award(n, text), toast(text), sound, wallet}
  constructor(city, world, hooks) {
    this.hooks = hooks;
    this.group = new THREE.Group();
    this.group.name = 'races';
    this.list = buildRaces(city, world);
    this.active = null; // {race, i (next checkpoint; = cps.length -> finish), t}
    this.cool = 0; // s before a gate can start a race again
    this.finishes = 0; // counter sent to friends
    this.last = null; // {race index, time}
    this.roomBest = {}; // race id -> {name, time}

    for (const r of this.list) this.group.add(gate(r));
    const C = CONFIG.races;
    const mat = new THREE.MeshBasicMaterial({ color: C.color, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(C.reach * 0.7, C.reach * 0.7, 30, 20, 1, true), mat);
    this.beacon.visible = false;
    this.group.add(this.beacon);
    this.ui = { el: document.getElementById('race'), text: document.querySelector('#race .r-text') };
    document.querySelector('#race .r-cancel').addEventListener('click', (e) => { e.stopPropagation(); this.stop(); });
  }

  // me: {x, z} where you are; busy: a mission is running (no racing then)
  update(dt, me, busy) {
    const C = CONFIG.races;
    this.cool = Math.max(0, this.cool - dt);
    const A = this.active;
    if (!A) {
      if (busy || this.cool > 0) return;
      for (const r of this.list) if (Math.hypot(r.start.x - me.x, r.start.z - me.z) < C.gateReach) { this.start(r); break; }
      return;
    }
    A.t += dt;
    const target = A.i < A.race.cps.length ? A.race.cps[A.i] : A.race.start;
    this.beacon.position.set(target.x, 15, target.z);
    if (A.t > C.maxTime) { this.hooks.toast('Carrera terminada: tardaste mucho'); this.stop(); return; }
    if (Math.hypot(target.x - me.x, target.z - me.z) < (A.i < A.race.cps.length ? C.reach : C.gateReach)) {
      if (A.i < A.race.cps.length) { A.i++; this.hooks.sound.pop(); }
      else { this.finish(); return; }
    }
    const best = this.hooks.wallet.records[A.race.id];
    const room = this.roomBest[A.race.id];
    this.ui.text.textContent = `🏁 ${A.race.name} · ${fmt(A.t)} · ${Math.min(A.i + 1, A.race.cps.length + 1)}/${A.race.cps.length + 1}`
      + (best ? ` · récord ${fmt(best)}` : '') + (room ? ` · sala: ${room.name} ${fmt(room.time)}` : '');
  }

  start(r) {
    this.active = { race: r, i: 0, t: 0 };
    this.beacon.visible = true;
    document.body.classList.add('racing');
    this.hooks.toast(`¡Carrera! ${r.name}: seguí las luces`);
    this.hooks.sound.reward();
  }

  stop() {
    this.active = null;
    this.beacon.visible = false;
    this.cool = CONFIG.races.restartDelay;
    document.body.classList.remove('racing');
  }

  finish() {
    const A = this.active, R = CONFIG.races, W = this.hooks.wallet;
    const t = A.t, id = A.race.id, best = W.records[id];
    this.stop();
    this.finishes++;
    this.last = { race: this.list.indexOf(A.race), time: t };
    const record = !best || t < best;
    if (record) { W.records[id] = t; W.save(); }
    this.noteRoom(id, 'vos', t);
    let coins = 0;
    if (W.once(`race:${id}`)) coins += R.firstReward;
    if (record && best) coins += R.recordReward;
    const text = `¡Llegaste! ${fmt(t)}${record && best ? ' · ¡récord!' : ''}`;
    if (coins) this.hooks.award(coins, text); else { this.hooks.toast(text); this.hooks.sound.reward(); }
  }

  // a friend finished a race (from their state)
  friendFinished(name, raceIndex, time) {
    const r = this.list[raceIndex];
    if (!r || !(time > 0)) return;
    this.noteRoom(r.id, name, time);
    this.hooks.toast(`${name}: ${r.name} en ${fmt(time)}`);
  }

  noteRoom(id, name, time) {
    const b = this.roomBest[id];
    if (!b || time < b.time) this.roomBest[id] = { name, time };
  }

  pins() {
    const out = this.list.map((r) => ({ x: r.start.x, z: r.start.z, icon: '🏁', edge: false }));
    if (this.active) {
      const A = this.active, t = A.i < A.race.cps.length ? A.race.cps[A.i] : A.race.start;
      out.push({ x: t.x, z: t.z, icon: '🔵', edge: true });
    }
    return out;
  }
}

export function fmt(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

// ------------------------------------------------------------- the races
function buildRaces(city, world) {
  const free = (x, z) => !world.blocked(x, z, 2.5, true);
  const out = [];
  // 1. around the plaza: its four extreme corners, pushed out until there's room for a car
  if (city.plaza) {
    const P = city.plaza.pts, c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length], [0, 0]);
    const ext = (fx, fz) => P.reduce((a, b) => (b[0] * fx + b[1] * fz > a[0] * fx + a[1] * fz ? b : a));
    const corners = [ext(1, -1), ext(1, 1), ext(-1, 1), ext(-1, -1)].map(([x, z]) => {
      const dx = x - c[0], dz = z - c[1], d = Math.hypot(dx, dz) || 1;
      for (const k of [10, 14, 7, 18, 4, 22]) {
        const q = { x: x + (dx / d) * k, z: z + (dz / d) * k };
        if (free(q.x, q.z)) return q;
      }
      return { x, z };
    });
    // start halfway along the first side
    const s = { x: (corners[3].x + corners[0].x) / 2, z: (corners[3].z + corners[0].z) / 2 };
    out.push({ id: 'plaza', name: 'Vuelta a la plaza', start: free(s.x, s.z) ? s : corners[3], cps: corners });
  }
  // 2. a big loop through the streets: road intersections at ~250 m, going around the center
  const N = city.roads?.nodes || [];
  if (N.length) {
    const R = CONFIG.races.bigRadius, cps = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2, tx = Math.cos(a) * R, tz = Math.sin(a) * R;
      const [x, z] = N.reduce((b, n) => (Math.hypot(n[0] - tx, n[1] - tz) < Math.hypot(b[0] - tx, b[1] - tz) ? n : b));
      if (!cps.some((q) => Math.hypot(q.x - x, q.z - z) < 60)) cps.push({ x, z });
    }
    if (cps.length >= 4) out.push({ id: 'grande', name: 'Gran vuelta', start: cps[0], cps: cps.slice(1) });
  }
  return out;
}

// start/finish gate: two posts and a checkered banner across, facing the first checkpoint
function gate(r) {
  const g = new THREE.Group();
  const C = CONFIG.races, w = C.gateWidth, h = C.gateHeight;
  const to = r.cps[0], a = Math.atan2(to.x - r.start.x, to.z - r.start.z);
  const post = new THREE.MeshLambertMaterial({ color: '#E8E8E8' });
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, h, 0.3), post);
    m.position.set(s * w / 2, h / 2, 0);
    g.add(m);
  }
  // checkered banner: one geometry with vertex colors
  const cols = 12, rows = 2, geo = new THREE.BoxGeometry(w, 1, 0.12, cols, rows, 1).toNonIndexed();
  const pos = geo.attributes.position, colors = [];
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const dark = (Math.floor((cx / w + 0.5) * cols) + Math.floor((cy + 0.5) * rows)) % 2 === 0;
    for (let k = 0; k < 3; k++) colors.push(dark ? 0.08 : 0.95, dark ? 0.08 : 0.95, dark ? 0.08 : 0.95);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const banner = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  banner.position.y = h - 0.5;
  g.add(banner);
  g.position.set(r.start.x, 0, r.start.z);
  g.rotation.y = a; // local X (the banner) runs across the way
  return g;
}
