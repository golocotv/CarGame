// Trencito turístico: a little road train (locomotive + open wagons) going round the plaza, stopping by the
// Basílica. Where it is comes from the clock, so everyone in a room sees it in the same place.
// Other traffic stops for it; it doesn't stop for anyone (people in its way get bumped, harmlessly).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color } from './builder.js';

export class Trencito {
  // loop: closed polyline [{x, z}]; stopNear: {x, z} where it stops (the Basílica)
  constructor(loop, stopNear, world) {
    const T = CONFIG.trencito;
    this.world = world;
    this.path = smoothLoop(loop, T.cornerRadius);
    this.cum = [0];
    for (let i = 1; i < this.path.length; i++) this.cum.push(this.cum[i - 1] + dist(this.path[i - 1], this.path[i]));
    this.length = this.cum[this.cum.length - 1];
    // stop: the point of the loop closest to `stopNear`
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.path.length; i++) { const d = dist(this.path[i], stopNear); if (d < bd) { bd = d; best = i; } }
    this.sStop = this.cum[best];
    this.period = this.length / T.speed + T.stopTime;

    this.group = new THREE.Group();
    this.group.name = 'trencito';
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.cars = [];
    const loco = new THREE.Mesh(locoGeometry(), mat), wagon = wagonGeometry();
    this.cars.push(loco);
    for (let i = 0; i < T.wagons; i++) this.cars.push(new THREE.Mesh(wagon, mat));
    for (const c of this.cars) this.group.add(c);
    this.s = 0; this.speed = 0;
    this.circles = [];
    this.wasStopped = true;
  }

  // position along the loop now (from the clock)
  schedule(now = Date.now() / 1000) {
    const T = CONFIG.trencito, ph = now % this.period;
    if (ph < T.stopTime) return { s: this.sStop, v: 0 };
    const tm = this.length / T.speed, u = (ph - T.stopTime) / tm;
    // eased: starts and stops gently
    const e = u - Math.sin(u * Math.PI * 2) / (Math.PI * 2);
    return { s: (this.sStop + e * this.length) % this.length, v: T.speed * (1 - Math.cos(u * Math.PI * 2)) };
  }

  // returns 'depart' the moment it leaves the stop
  update() {
    const T = CONFIG.trencito, { s, v } = this.schedule();
    this.s = s; this.speed = v;
    this.circles.length = 0;
    this.cars.forEach((c, i) => {
      const p = this.pointAt(s - i * T.spacing), y = this.world.groundAt(p.x, p.z, CONFIG.ground.layers.road);
      c.position.set(p.x, y, p.z);
      c.rotation.y = p.h;
      c.userData.pose = { x: p.x, y, z: p.z, h: p.h };
      const f = { x: Math.sin(p.h), z: Math.cos(p.h) };
      for (const o of [-1.1, 1.1]) this.circles.push({ x: p.x + f.x * o, z: p.z + f.z * o, r: T.radius, vx: f.x * v, vz: f.z * v, type: 'train', speed: v });
    });
    const stopped = v < 0.05;
    const ev = this.wasStopped && !stopped ? 'depart' : null;
    this.wasStopped = stopped;
    return ev;
  }

  // point and heading at arc length s (wraps around)
  pointAt(s) {
    s = ((s % this.length) + this.length) % this.length;
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const a = this.path[i - 1], b = this.path[i], u = (s - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1] || 1);
    return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, h: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  // the wagon you could get on from (x, z), or -1
  wagonNear(x, z) {
    for (let i = 1; i < this.cars.length; i++) {
      const p = this.cars[i].userData.pose;
      if (p && Math.hypot(p.x - x, p.z - z) < CONFIG.trencito.boardReach) return i;
    }
    return -1;
  }
}

// ------------------------------------------------------------- shapes
function smoothLoop(pts, r) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const d0 = dist(p0, p1), d2 = dist(p1, p2), k0 = Math.min(r, d0 / 2) / d0, k2 = Math.min(r, d2 / 2) / d2;
    const a = { x: p1.x + (p0.x - p1.x) * k0, z: p1.z + (p0.z - p1.z) * k0 }, c = { x: p1.x + (p2.x - p1.x) * k2, z: p1.z + (p2.z - p1.z) * k2 };
    for (let t = 0; t <= 1.0001; t += 0.125) { // quadratic Bézier through the corner
      const u = 1 - t;
      out.push({ x: u * u * a.x + 2 * u * t * p1.x + t * t * c.x, z: u * u * a.z + 2 * u * t * p1.z + t * t * c.z });
    }
  }
  out.push({ ...out[0] });
  return out;
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

const id = new THREE.Matrix4();
function locoGeometry() {
  const T = CONFIG.trencito.colors, b = new GeoBuilder();
  const green = color(T.loco), red = color(T.trim), black = color('#1E1E1E'), gold = color('#E0B33A'), glass = color(CONFIG.palette.glass);
  b.box(id, 0, 0.75, 0, 1.7, 0.5, 4.2, black); // chassis
  b.geometry(new THREE.CylinderGeometry(0.62, 0.62, 2.2, 10).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 1.55, 0.85), green); // boiler
  b.box(id, 0, 1.75, -1.1, 1.6, 1.9, 1.5, green); // cab
  b.box(id, 0, 2.75, -1.1, 1.85, 0.12, 1.8, red); // cab roof
  for (const x of [-1, 1]) b.box(id, x * 0.81, 2.0, -1.1, 0.02, 0.6, 0.9, glass);
  b.geometry(new THREE.CylinderGeometry(0.22, 0.16, 0.8, 8), new THREE.Matrix4().makeTranslation(0, 2.4, 1.55), black); // chimney
  b.geometry(new THREE.CylinderGeometry(0.3, 0.22, 0.18, 8), new THREE.Matrix4().makeTranslation(0, 2.85, 1.55), red);
  b.geometry(new THREE.SphereGeometry(0.25, 8, 6), new THREE.Matrix4().makeTranslation(0, 2.2, 0.6), gold); // dome
  b.box(id, 0, 1.55, 1.97, 0.9, 0.9, 0.05, red); // front
  b.box(id, 0, 1.55, 2.0, 0.32, 0.32, 0.04, color('#FFF6D8')); // lamp
  for (const x of [-1, 1]) for (const z of [-1.4, 0, 1.4]) b.geometry(new THREE.CylinderGeometry(0.45, 0.45, 0.2, 10).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(x * 0.85, 0.45, z), red);
  return b.build();
}

function wagonGeometry() {
  const T = CONFIG.trencito.colors, b = new GeoBuilder();
  const body = color(T.wagon), trim = color(T.trim), wood = color(CONFIG.palette.wood), roof = color(T.roof), black = color('#1E1E1E');
  b.box(id, 0, 0.65, 0, 1.8, 0.35, 4.3, black); // floor
  for (const x of [-1, 1]) b.box(id, x * 0.88, 1.05, 0, 0.06, 0.5, 4.3, body); // low sides
  for (const z of [-1, 1]) b.box(id, 0, 1.05, z * 2.13, 1.8, 0.5, 0.06, body);
  for (const z of [-1.2, 0, 1.2]) b.box(id, 0, 1.0, z, 1.5, 0.12, 0.45, wood); // benches
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(id, x * 0.85, 1.85, z * 2.05, 0.08, 1.9, 0.08, trim); // posts
  b.box(id, 0, 2.85, 0, 2.0, 0.12, 4.6, roof); // roof
  b.box(id, 0, 2.75, 0, 2.02, 0.12, 4.62, trim); // fringe
  for (const x of [-1, 1]) for (const z of [-1.4, 1.4]) b.geometry(new THREE.CylinderGeometry(0.38, 0.38, 0.18, 10).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(x * 0.85, 0.4, z), trim);
  return b.build();
}
