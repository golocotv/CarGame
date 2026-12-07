// Dogs wandering the plaza and the parks. Whistle (G / 🐶) and the nearest one runs to you and follows you
// around; whistle again and it sits and stays. Drawn with two instanced meshes (bodies, legs).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, pointInPoly } from '../world/builder.js';

export class Dogs {
  constructor(city, world) {
    const D = CONFIG.dogs;
    this.world = world;
    this.homes = homes(city);
    this.list = [];
    for (let i = 0; i < D.count; i++) {
      const h = this.homes[i % this.homes.length];
      const p = { x: h.x + (Math.random() - 0.5) * 6, z: h.z + (Math.random() - 0.5) * 6 };
      world.resolve(p, D.radius);
      this.list.push({ i, home: h, pos: p, heading: Math.random() * 6.28, target: null, mode: 'wander', wait: Math.random() * 3,
        phase: 0, speed: 0, size: D.sizes[i % D.sizes.length], coat: D.coats[i % D.coats.length], barkT: 2 + Math.random() * 6, sit: 0 });
    }
    this.bodies = new THREE.InstancedMesh(bodyGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), D.count);
    this.legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.32, 0.09).translate(0, -0.16, 0), new THREE.MeshLambertMaterial({ flatShading: true }), D.count * 4);
    this.list.forEach((d) => {
      this.bodies.setColorAt(d.i, _c.set(d.coat));
      for (let k = 0; k < 4; k++) this.legs.setColorAt(d.i * 4 + k, _c.set(d.coat).multiplyScalar(0.85));
    });
    for (const m of [this.bodies, this.legs]) { m.frustumCulled = false; m.instanceColor.needsUpdate = true; }
    this.group = new THREE.Group();
    this.group.name = 'dogs';
    this.group.add(this.bodies, this.legs);
    this.friend = null; // the dog following you
    this.circles = [];
  }

  // whistle from (x, z): the nearest dog comes (or, if one is following, it stays)
  whistle(x, z) {
    if (this.friend) { const d = this.friend; d.mode = 'stay'; d.sit = 1; this.friend = null; return { stay: d }; }
    let best = null, bd = CONFIG.dogs.hearing;
    for (const d of this.list) { const k = Math.hypot(d.pos.x - x, d.pos.z - z); if (k < bd) { bd = k; best = d; } }
    if (!best) return null;
    best.mode = 'follow'; best.sit = 0;
    this.friend = best;
    return { come: best };
  }

  // me: {x, z, heading, onFoot}; returns a dog that barked this frame (for the sound), or null
  update(dt, me) {
    const D = CONFIG.dogs;
    let barked = null;
    this.circles.length = 0;
    for (const d of this.list) {
      let tx = null, tz = null, want = 0;
      if (d.mode === 'follow') {
        const back = { x: me.x - Math.sin(me.heading) * D.followGap, z: me.z - Math.cos(me.heading) * D.followGap };
        const far = Math.hypot(back.x - d.pos.x, back.z - d.pos.z);
        if (far > D.lost) { d.pos.x = back.x; d.pos.z = back.z; this.world.resolve(d.pos, D.radius); } // caught up (e.g. after a drive)
        if (far > 0.8 && me.onFoot) { tx = back.x; tz = back.z; want = far > 6 ? D.run : D.walk * 1.3; }
        else if (!me.onFoot) d.sit = Math.min(1, d.sit + dt * 3); // you're in a vehicle: sit and wait
      } else if (d.mode === 'wander') {
        d.wait -= dt;
        if (!d.target && d.wait <= 0) {
          const a = Math.random() * 6.28, r = Math.random() * D.wander;
          d.target = { x: d.home.x + Math.cos(a) * r, z: d.home.z + Math.sin(a) * r };
        }
        if (d.target) { tx = d.target.x; tz = d.target.z; want = D.walk; }
      }
      if (tx !== null) {
        const dx = tx - d.pos.x, dz = tz - d.pos.z, len = Math.hypot(dx, dz);
        if (len < 0.5) { d.target = null; d.wait = 2 + Math.random() * 5; want = 0; }
        else {
          const h = Math.atan2(dx, dz);
          d.heading += Math.atan2(Math.sin(h - d.heading), Math.cos(h - d.heading)) * Math.min(1, dt * 8);
        }
      }
      d.speed += (want - d.speed) * Math.min(1, dt * 5);
      if (d.speed > 0.05) {
        const before = { x: d.pos.x, z: d.pos.z };
        this.world.move(d.pos, Math.sin(d.heading) * d.speed * dt, Math.cos(d.heading) * d.speed * dt, D.radius);
        const moved = Math.hypot(d.pos.x - before.x, d.pos.z - before.z);
        d.phase += moved * 7;
        if (moved < d.speed * dt * 0.2 && d.mode === 'wander') { d.target = null; d.wait = 1; } // bumped into something
        d.sit = Math.max(0, d.sit - dt * 4);
      } else if (d.mode === 'stay') d.sit = Math.min(1, d.sit + dt * 3);
      // bark now and then (more when it's your dog)
      d.barkT -= dt;
      if (d.barkT <= 0) { d.barkT = (d.mode === 'follow' ? 5 : 12) + Math.random() * 10; barked = barked || d; }
      this.circles.push({ x: d.pos.x, z: d.pos.z, r: D.radius, type: 'dog', speed: d.speed });
    }
    this.draw();
    return barked;
  }

  draw() {
    for (const d of this.list) {
      const s = d.size, y = this.world.groundAt(d.pos.x, d.pos.z, CONFIG.ground.layers.road);
      const sw = Math.sin(d.phase) * Math.min(1, d.speed) * 0.6;
      // sitting: the back end goes down, front legs straight
      _m.makeRotationY(d.heading).setPosition(d.pos.x, y + 0.36 * s - d.sit * 0.12 * s, d.pos.z);
      _m.multiply(_r.makeRotationX(-d.sit * 0.45)).scale(_v.set(s, s, s));
      this.bodies.setMatrixAt(d.i, _m);
      const legs = [[0.13, 0.25, sw], [-0.13, 0.25, -sw], [0.13, -0.25, -sw], [-0.13, -0.25, sw]];
      legs.forEach(([x, z, a], k) => {
        const back = z < 0 ? d.sit : 0;
        _l.copy(_m).multiply(_r.makeTranslation(x, 0, z)).multiply(_r2.makeRotationX(a - back * 1.2));
        this.legs.setMatrixAt(d.i * 4 + k, _l);
      });
    }
    this.bodies.instanceMatrix.needsUpdate = this.legs.instanceMatrix.needsUpdate = true;
  }
}

// places dogs hang around: the plaza and the bigger parks nearby
function homes(city) {
  const out = [];
  if (city.plaza) {
    const P = city.plaza.pts, c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length], [0, 0]);
    out.push({ x: c[0] + 20, z: c[1] }, { x: c[0] - 25, z: c[1] + 15 });
  }
  for (const a of city.areas) {
    if (a.kind !== 'grass' || a.pts.length < 6) continue;
    const c = a.pts.reduce((s, p) => [s[0] + p[0] / a.pts.length, s[1] + p[1] / a.pts.length], [0, 0]);
    if (Math.hypot(c[0], c[1]) < 380 && pointInPoly(c, a.pts)) out.push({ x: c[0], z: c[1] });
  }
  return out.length ? out : [{ x: 20, z: -20 }];
}

function bodyGeometry() {
  const b = new GeoBuilder(), id = new THREE.Matrix4(), w = color('#FFFFFF'), dark = color('#2A2420'), pink = color('#D77A7A');
  b.box(id, 0, 0, 0, 0.3, 0.26, 0.62, w); // torso
  b.box(id, 0, 0.14, 0.38, 0.22, 0.22, 0.24, w); // head
  b.box(id, 0, 0.09, 0.53, 0.12, 0.1, 0.12, w); // snout
  b.box(id, 0, 0.12, 0.6, 0.05, 0.04, 0.03, dark); // nose
  for (const x of [-1, 1]) {
    b.box(id, x * 0.09, 0.28, 0.35, 0.06, 0.12, 0.08, w); // ears
    b.box(id, x * 0.06, 0.18, 0.5, 0.03, 0.03, 0.02, dark); // eyes
  }
  b.box(id, 0, 0.03, 0.56, 0.06, 0.02, 0.05, pink); // tongue
  b.geometry(new THREE.BoxGeometry(0.05, 0.05, 0.28), new THREE.Matrix4().makeTranslation(0, 0.12, -0.38).multiply(new THREE.Matrix4().makeRotationX(0.7)), w); // tail
  return b.build();
}

const _m = new THREE.Matrix4(), _l = new THREE.Matrix4(), _r = new THREE.Matrix4(), _r2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _c = new THREE.Color();
