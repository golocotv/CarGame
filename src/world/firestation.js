// Fire station (cuartel de bomberos), the fire truck's water cannon, and fires that break out around town.
// Station local frame: +X toward the street (the doors), origin at the lot center.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, frameMatrix } from './builder.js';
import { buildingTop } from './buildings.js';

export class FireStation {
  constructor() {
    const S = CONFIG.fireStation, B = S.building, K = S.colors;
    this.angle = THREE.MathUtils.degToRad(S.angleDeg);
    this.F = frameMatrix(S.at[0], S.at[1], S.angleDeg);
    this.group = new THREE.Group();
    this.group.name = 'fireStation';
    const b = new GeoBuilder({ baseShade: true });
    const box = (x, y, z, sx, sy, sz, c) => b.box(this.F, x, y, z, sx, sy, sz, color(c));
    const d = B.x1 - B.x0, cx = (B.x0 + B.x1) / 2, hw = B.width / 2, H = B.height;
    box(cx, H / 2, 0, d, H, B.width, K.brick); // main block
    box(cx, H + 0.25, 0, d + 0.4, 0.5, B.width + 0.4, K.trim); // cornice
    box(cx, H + 0.55, 0, d - 0.6, 0.1, B.width - 0.6, K.roof); // flat roof
    // two big garage doors on the street side, with a white frame; a band above
    for (const z of [-hw / 2, hw / 2]) {
      box(B.x1 + 0.03, 2.1, z, 0.06, 4.2, hw - 1.4, K.door);
      for (let k = 0; k < 6; k++) box(B.x1 + 0.07, 0.45 + k * 0.68, z, 0.03, 0.06, hw - 1.4, '#5E1712'); // door slats
      box(B.x1 + 0.05, 4.35, z, 0.08, 0.3, hw - 1.0, K.trim);
    }
    box(B.x1 + 0.05, 5.4, 0, 0.1, 0.8, B.width - 1, K.trim); // sign band
    box(B.x1 + 0.12, 5.4, 0, 0.06, 0.5, 2.6, K.light); // red emblem
    // windows on the upper floor
    for (const z of [-hw + 1.2, hw - 1.2]) box(B.x1 + 0.04, 6.3, z, 0.05, 1.1, 0.9, CONFIG.palette.glass);
    // hose tower at the back corner
    const tz = -hw + 1.6, tx = B.x0 + 1.6;
    box(tx, B.tower / 2, tz, 3.2, B.tower, 3.2, K.brick);
    box(tx, B.tower + 0.2, tz, 3.6, 0.4, 3.6, K.trim);
    for (const s of [-1, 1]) box(tx + s * 1.62, B.tower - 2, tz, 0.05, 1.4, 1.2, CONFIG.palette.glass);
    // red light on top
    b.geometry(new THREE.SphereGeometry(0.35, 8, 6), new THREE.Matrix4().makeTranslation(...this.world(tx, B.tower + 0.75, tz)), color(K.light));
    this.group.add(b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  }

  // local (x, y, z) -> world [x, y, z]
  world(x, y, z) {
    const c = Math.cos(this.angle), s = Math.sin(this.angle), S = CONFIG.fireStation;
    return [S.at[0] + x * c - z * s, y, S.at[1] + x * s + z * c];
  }

  addColliders(world) {
    const B = CONFIG.fireStation.building, hw = B.width / 2;
    const pts = [[B.x0, -hw], [B.x1, -hw], [B.x1, hw], [B.x0, hw]].map(([x, z]) => { const w = this.world(x, 0, z); return [w[0], w[2]]; });
    world.addPolygon(pts, { y1: B.tower });
  }

  // where the fire truck waits: in front of the doors, facing the street
  truckSpot() {
    const [x, , z] = this.world(CONFIG.fireStation.truckAt, 0, 0);
    const f = { x: Math.cos(this.angle), z: Math.sin(this.angle) };
    return { x, z, heading: Math.atan2(f.x, f.z) };
  }

  get door() { const [x, , z] = this.world(CONFIG.fireStation.truckAt, 0, 0); return { x, z }; }
}

// ------------------------------------------------------------- water cannon
export class WaterSpray {
  constructor() {
    const W = CONFIG.fireStation.water;
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(W.size, 0),
      new THREE.MeshBasicMaterial({ color: W.color, transparent: true, opacity: 0.75, depthWrite: false }), W.drops);
    this.mesh.frustumCulled = false;
    this.drops = Array.from({ length: W.drops }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.next = 0;
    this.acc = 0;
  }

  // spraying from `from` along the horizontal direction (dx, dz)
  emit(dt, from, dx, dz) {
    const W = CONFIG.fireStation.water;
    this.acc += dt * W.rate;
    while (this.acc >= 1) {
      this.acc--;
      const d = this.drops[this.next];
      this.next = (this.next + 1) % this.drops.length;
      const spread = (Math.random() - 0.5) * 0.12;
      const c = Math.cos(spread), s = Math.sin(spread);
      d.life = W.life;
      d.p.copy(from);
      d.v.set((dx * c - dz * s) * W.speed, W.up + Math.random() * 1.5, (dx * s + dz * c) * W.speed);
    }
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (d.life <= 0) { this.mesh.setMatrixAt(i, ZERO); continue; }
      any = true;
      d.life -= dt;
      d.v.y -= 9.8 * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < 0.05) d.life = 0;
      _m.makeTranslation(d.p.x, d.p.y, d.p.z);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.visible = any;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// where the water comes out of a fire truck (the nozzle on the roof) and which way it points
export function nozzle(car) {
  const f = car.fwd(), K = CONFIG.npc.kinds.firetruck;
  const along = K.length / 2 - 2.5;
  return { from: new THREE.Vector3(car.pos.x + f.x * along, car.y + K.height + 0.1, car.pos.z + f.z * along), dx: f.x, dz: f.z };
}

// ------------------------------------------------------------- fires
export class Fires {
  constructor(city) {
    const F = CONFIG.fireStation.fire;
    this.city = city;
    this.group = new THREE.Group();
    this.group.name = 'fires';
    this.flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.9, 2.6, 6), new THREE.MeshBasicMaterial({ color: '#FF7A1A' }), F.flames);
    this.cores = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.6, 6), new THREE.MeshBasicMaterial({ color: '#FFD23F' }), F.flames);
    this.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.4, 0), new THREE.MeshBasicMaterial({ color: '#4A4A4A', transparent: true, opacity: 0.55, depthWrite: false }), F.smoke);
    for (const m of [this.flames, this.cores, this.smoke]) { m.frustumCulled = false; this.group.add(m); }
    this.group.visible = false;
    this.fire = null; // {x, z, top, spots: [[x, z]], progress, t}
    this.timer = F.every[0] / 2;
    this.time = 0;
  }

  // me: where the player is; allowed: fires may break out now; returns an event: 'start' | 'gone' | null
  update(dt, me, allowed = true) {
    const F = CONFIG.fireStation.fire;
    this.time += dt;
    if (!this.fire) {
      if (!allowed) return null;
      this.timer -= dt;
      if (this.timer <= 0) { this.timer = F.every[0] + Math.random() * (F.every[1] - F.every[0]); if (this.start(me)) return 'start'; }
      return null;
    }
    const f = this.fire;
    f.t += dt;
    if (f.t > 240) { this.stop(); return 'gone'; } // burned out by itself
    const k = 1 - f.progress / F.putOut; // smaller as you put it out
    f.spots.forEach(([x, z], i) => {
      const fl = 0.75 + 0.35 * Math.sin(this.time * 11 + i * 1.7) + 0.15 * Math.sin(this.time * 23 + i);
      _m.compose(_p.set(x, f.top + 1.2 * fl * k, z), _q.identity(), _s.set(k, fl * k, k));
      this.flames.setMatrixAt(i, _m);
      _m.compose(_p.set(x, f.top + 0.8 * fl * k, z), _q.identity(), _s.set(k, fl * k, k));
      this.cores.setMatrixAt(i, _m);
    });
    for (let i = 0; i < F.smoke; i++) {
      const u = (this.time * 0.25 + i / F.smoke) % 1, sp = f.spots[i % f.spots.length];
      _m.compose(_p.set(sp[0] + Math.sin(i * 2.1 + this.time * 0.5) * 2 * u, f.top + 2 + u * 22, sp[1] + Math.cos(i * 1.3) * 2 * u), _q.identity(), _s.setScalar((0.6 + u * 2.2) * Math.max(0.3, k)));
      this.smoke.setMatrixAt(i, _m);
    }
    for (const m of [this.flames, this.cores, this.smoke]) m.instanceMatrix.needsUpdate = true;
    return null;
  }

  // is water from `from` heading (dx, dz) reaching the fire?
  reaches(from, dx, dz) {
    const f = this.fire, W = CONFIG.fireStation.water;
    if (!f) return false;
    const ex = f.x - from.x, ez = f.z - from.z, d = Math.hypot(ex, ez);
    const ang = Math.acos(Math.max(-1, Math.min(1, (ex * dx + ez * dz) / (d || 1))));
    return d <= W.reach + f.size && ang <= THREE.MathUtils.degToRad(W.coneDeg + 15);
  }

  // water on the fire: returns 'hit', 'out' (just put out) or null
  hose(dt, from, dx, dz) {
    const f = this.fire, F = CONFIG.fireStation.fire;
    if (!this.reaches(from, dx, dz)) return null;
    f.progress += dt;
    if (f.progress >= F.putOut) { this.stop(); return 'out'; }
    return 'hit';
  }

  start(me) {
    const F = CONFIG.fireStation.fire;
    const cands = this.city.buildings.filter((b) => {
      const c = centroid(b.pts), d = Math.hypot(c[0] - me.x, c[1] - me.z);
      return d > F.radius[0] && d < F.radius[1] && Math.hypot(c[0], c[1]) < 450;
    });
    if (!cands.length) return false;
    this.startOn(cands[Math.floor(Math.random() * cands.length)]);
    return true;
  }

  // a fire on this building
  startOn(b) {
    const c = centroid(b.pts);
    const top = buildingTop(b);
    const spots = [];
    for (let i = 0; i < CONFIG.fireStation.fire.flames; i++) {
      const p = b.pts[i % b.pts.length], u = 0.25 + Math.random() * 0.6;
      spots.push([c[0] + (p[0] - c[0]) * u, c[1] + (p[1] - c[1]) * u]);
    }
    const size = Math.max(...b.pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
    this.fire = { x: c[0], z: c[1], top, spots, size, progress: 0, t: 0 };
    this.group.visible = true;
  }

  stop() {
    this.fire = null;
    this.group.visible = false;
  }
}

function centroid(pts) { return pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]); }

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
