// Stunt ramps in open spots (big parking lots, parks, the edge of the plaza). Driving up one at speed launches
// you into the air (see Car.stunt). Placed automatically where there's room to land; same for everyone.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { pointInPoly } from './builder.js';

export class Ramps {
  constructor(city, world) {
    const R = CONFIG.ramps;
    this.list = place(city, world);
    this.group = new THREE.Group();
    this.group.name = 'ramps';
    const mega = megaRamp(city, world, this.list);
    if (mega) this.list.push(mega);
    const geo = wedge(R.length, R.width, R.height, '#F2C230');
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    for (const r of this.list) {
      const m = new THREE.Mesh(r.mega ? wedge(r.L, r.W, r.H, CONFIG.tricks.mega.color) : geo, mat);
      m.position.set(r.x, r.y, r.z);
      m.rotation.y = r.h;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.group.add(m);
    }
  }

  // ramp surface under (x, z): {height, ramp, u (0 at the bottom .. 1 at the lip)} or null
  at(x, z) {
    for (const r of this.list) {
      const dx = x - r.x, dz = z - r.z;
      if (Math.abs(dx) > r.L || Math.abs(dz) > r.L) continue;
      const u = dx * Math.sin(r.h) + dz * Math.cos(r.h); // along the ramp (from its middle)
      const v = dx * Math.cos(r.h) - dz * Math.sin(r.h);
      if (Math.abs(v) > r.W / 2 || u < -r.L / 2 || u > r.L / 2) continue;
      const k = (u + r.L / 2) / r.L;
      return { height: k * r.H, ramp: r, u: k };
    }
    return null;
  }
}

// find open spots: parking lots, parks and the plaza; the run-up and the landing must be clear
function clearLine(world, x, z, h, from, to, half) {
  for (let s = from; s <= to; s += 2) {
    const px = x + Math.sin(h) * s, pz = z + Math.cos(h) * s;
    if (world.blocked(px, pz, half + 0.5, true) || Math.hypot(px, pz) > 450) return false;
  }
  return true;
}

function place(city, world) {
  const R = CONFIG.ramps, out = [];
  const clear = (x, z, h, from, to) => clearLine(world, x, z, h, from, to, R.width / 2);
  const areas = city.areas.filter((a) => a.kind === 'parking' || a.kind === 'grass');
  if (city.plaza) areas.unshift(city.plaza);
  for (const a of areas) {
    if (out.length >= R.count) break;
    const c = a.pts.reduce((s, p) => [s[0] + p[0] / a.pts.length, s[1] + p[1] / a.pts.length], [0, 0]);
    if (Math.hypot(c[0], c[1]) > 420 || !pointInPoly(c, a.pts)) continue;
    // try a few directions and offsets; keep ramps apart
    let done = false;
    for (let k = 0; k < 16 && !done; k++) {
      const h = (k / 16) * Math.PI * 2, off = (k % 3) * 6;
      const x = c[0] - Math.sin(h) * off, z = c[1] - Math.cos(h) * off;
      if (out.some((r) => Math.hypot(r.x - x, r.z - z) < 60)) continue;
      if (!clear(x, z, h, -R.runUp, R.landing)) continue;
      out.push({ x, z, h, y: world.groundAt(x, z, CONFIG.ground.layers.road), L: R.length, W: R.width, H: R.height });
      done = true;
    }
  }
  return out;
}

// the secret mega ramp: far from the plaza, on a long straight with lots of room (not on the map)
function megaRamp(city, world, others) {
  const R = CONFIG.ramps, M = CONFIG.tricks.mega;
  const L = R.length * M.length, W = R.width * M.width, H = R.height * M.height;
  const cands = [];
  for (const st of city.streets) { // points every 10 m along the bigger streets, both ways
    if (!['primary', 'secondary', 'tertiary', 'residential'].includes(st.kind)) continue;
    for (let i = 0; i < st.pts.length - 1; i++) {
      const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      const h = Math.atan2(bx - ax, bz - az);
      for (let t = 0; t < len; t += 10) {
        const x = ax + Math.sin(h) * t, z = az + Math.cos(h) * t, d = Math.hypot(x, z);
        cands.push({ x, z, h, d }, { x, z, h: h + Math.PI, d });
      }
    }
  }
  cands.sort((a, b) => b.d - a.d); // the farthest first
  for (const c of cands) {
    if (c.d > 430 || c.d < 180 || others.some((r) => Math.hypot(r.x - c.x, r.z - c.z) < 80)) continue;
    if (!clearLine(world, c.x, c.z, c.h, -M.runUp, M.landing, W / 2)) continue;
    return { x: c.x, z: c.z, h: c.h, y: world.groundAt(c.x, c.z, CONFIG.ground.layers.road), L, W, H, mega: true };
  }
  return null;
}

// a wedge: low end at -L/2, lip at +L/2, with hazard stripes along the lip and arrows on the slope
function wedge(L, W, H, lip) {
  const pos = [], col = [];
  const yellow = new THREE.Color(lip), dark = new THREE.Color('#3B3D40'), side = new THREE.Color('#9A968E');
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const tri = (a, b, c, color) => { for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); col.push(color.r, color.g, color.b); } };
  const hw = W / 2, hl = L / 2;
  const A = v(-hw, 0, -hl), B = v(hw, 0, -hl), C = v(hw, 0, hl), D = v(-hw, 0, hl), E = v(hw, H, hl), F = v(-hw, H, hl);
  // slope in stripes across (light/dark) so speed reads well
  const n = 8;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, c = i === n - 1 ? yellow : i % 2 ? dark : side;
    const p0 = v(-hw, H * t0, -hl + L * t0), p1 = v(hw, H * t0, -hl + L * t0), p2 = v(hw, H * t1, -hl + L * t1), p3 = v(-hw, H * t1, -hl + L * t1);
    tri(p0, p2, p1, c); tri(p0, p3, p2, c);
  }
  tri(D, F, E, yellow); tri(D, E, C, yellow); // back face (the drop)
  tri(B, C, E, side); tri(A, F, D, side); // sides
  tri(A, B, C, dark); tri(A, C, D, dark); // bottom
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
