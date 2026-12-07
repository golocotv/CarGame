// Gold coins around town: on sidewalks, in the plaza, in parks, along streets (grab those driving),
// and a big one on top of the Basílica tower. Same spots on every device (seeded); one instanced mesh.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { pointInPoly } from '../world/builder.js';

export class Coins {
  // world: collision (to keep coins out of walls); towerTop: {x, y, z} or null; wallet: what's collected
  constructor(city, world, towerTop, wallet) {
    const C = CONFIG.coins;
    this.wallet = wallet;
    this.list = []; // {id, x, y, z, big}
    const rnd = mulberry32(C.seed);
    const ok = (x, z, r = 0.6) => Math.hypot(x, z) < C.maxRadius && !world.blocked(x, z, r)
      && this.list.every((c) => Math.hypot(c.x - x, c.z - z) > C.minSpacing);
    const add = (prefix, x, z) => {
      const y = world.groundAt(x, z, CONFIG.ground.layers.road);
      this.list.push({ id: `${prefix}${this.list.length}`, x, y: y + C.height, z, big: false });
    };
    // a random point inside a polygon
    const inPoly = (pts) => {
      const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
      for (let k = 0; k < 30; k++) {
        const x = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs));
        const z = Math.min(...zs) + rnd() * (Math.max(...zs) - Math.min(...zs));
        if (pointInPoly([x, z], pts)) return [x, z];
      }
      return null;
    };
    const fill = (prefix, n, pick, r) => {
      for (let tries = 0, got = 0; got < n && tries < n * 40; tries++) {
        const p = pick();
        if (p && ok(p[0], p[1], r)) { add(prefix, p[0], p[1]); got++; }
      }
    };
    const W = city.walk?.nodes || [];
    if (W.length) fill('w', C.sidewalk, () => W[Math.floor(rnd() * W.length)]);
    if (city.plaza) fill('p', C.plaza, () => inPoly(city.plaza.pts));
    const parks = city.areas.filter((a) => a.kind === 'grass' && a.pts.length > 4);
    if (parks.length) fill('g', C.park, () => inPoly(parks[Math.floor(rnd() * parks.length)].pts));
    const E = city.roads?.edges || [];
    if (E.length) {
      fill('s', C.street, () => {
        const e = E[Math.floor(rnd() * E.length)], pts = e.pts || [city.roads.nodes[e.a], city.roads.nodes[e.b]];
        const i = Math.floor(rnd() * (pts.length - 1)), t = rnd();
        return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
      }, 1.2);
    }
    if (towerTop) this.list.push({ id: 'tower', x: towerTop.x, y: towerTop.y + 0.6, z: towerTop.z, big: true });

    const geo = new THREE.CylinderGeometry(C.radius, C.radius, C.thick, 14).rotateX(Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ color: C.color, emissive: C.emissive, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.list.length);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'coins';
    this.time = 0;
    this.check = 0;
    this.refresh();
  }

  get tower() { return this.list.find((c) => c.big) || null; }

  // which coins are out (collected ones come back after CONFIG.coins.respawnMin)
  refresh() {
    const now = Date.now();
    for (const c of this.list) c.on = this.wallet.available(c.id, now);
  }

  update(dt) {
    const C = CONFIG.coins;
    this.time += dt;
    this.check -= dt;
    if (this.check <= 0) { this.check = 5; this.refresh(); }
    _q.setFromAxisAngle(_up, this.time * C.spin);
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i];
      if (!c.on) { this.mesh.setMatrixAt(i, ZERO); continue; }
      const s = c.big ? C.towerScale : 1;
      _m.compose(_p.set(c.x, c.y + Math.sin(this.time * 2 + i) * C.bob * s, c.z), _q, _s.setScalar(s));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // collect what these circles {x, z, r} touch; returns the coins taken
  collect(circles) {
    const out = [];
    for (const c of this.list) {
      if (!c.on || c.big) continue;
      for (const k of circles) {
        if (Math.abs(k.x - c.x) > 4 || Math.abs(k.z - c.z) > 4) continue;
        if (Math.hypot(k.x - c.x, k.z - c.z) < k.r + CONFIG.coins.radius) { this.takeCoin(c); out.push(c); break; }
      }
    }
    return out;
  }

  takeCoin(c) {
    c.on = false;
    this.wallet.take(c.id);
  }
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
