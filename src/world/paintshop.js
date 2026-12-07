// Drive-through paint shop (taller de pintura): a booth open at both ends. Stop inside, pick a color,
// spinning brushes and spray go over the vehicle and it comes out in the new color.
// Local frame: +X along the booth (drive-through axis), +Z toward the street side, origin at the center.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, frameMatrix } from './builder.js';

export class PaintShop {
  constructor() {
    const S = CONFIG.paintShop, K = S.colors;
    this.S = S;
    this.angle = THREE.MathUtils.degToRad(S.angleDeg);
    this.F = frameMatrix(S.at[0], S.at[1], S.angleDeg);
    this.group = new THREE.Group();
    this.group.name = 'paintShop';

    const hl = S.length / 2, hw = S.width / 2, H = S.height, t = S.wall;
    const b = new GeoBuilder({ baseShade: true });
    const box = (x, y, z, sx, sy, sz, c) => b.box(this.F, x, y, z, sx, sy, sz, color(c));
    // side walls, roof slab, trim bands and the open ends' header beams
    for (const s of [-1, 1]) {
      box(0, H / 2, s * (hw + t / 2), S.length, H, t, K.wall);
      box(0, 0.5, s * (hw + t + 0.02), S.length, 1, 0.04, K.trim); // base band outside
      for (const e of [-1, 1]) box(e * (hl - 0.2), H / 2, s * (hw + t / 2), 0.5, H + 0.05, t + 0.12, K.trim); // corner posts
    }
    box(0, H + S.roof / 2, 0, S.length + S.overhang * 2, S.roof, S.width + t * 2 + S.overhang * 2, K.trim);
    for (const e of [-1, 1]) box(e * (hl - 0.2), H - 0.35, 0, 0.5, 0.7, S.width, K.trim);
    // floor: dark pad with yellow guide lines
    box(0, 0.09, 0, S.length, 0.04, S.width, K.floor);
    for (const s of [-1, 1]) box(0, 0.12, s * 1.4, S.length - 1, 0.02, 0.12, K.door);
    // spray gantry frame in the middle
    for (const s of [-1, 1]) box(0, H / 2, s * (hw - 0.15), 0.25, H, 0.25, K.frame);
    box(0, H - 0.9, 0, 0.3, 0.3, S.width - 0.3, K.frame);
    // sign on the roof facing the street: a palette of the colors on offer
    const cols = CONFIG.avatar.carColors, sw = 1.1;
    const signW = cols.length * sw + 0.4, signY = H + S.roof + 1.0;
    box(0, signY, hw + t - 0.2, signW, 1.6, 0.2, K.trim);
    cols.forEach((c, i) => box((i - (cols.length - 1) / 2) * sw, signY, hw + t - 0.08, sw - 0.15, 1.1, 0.06, c));
    for (const x of [-signW / 2 + 0.6, signW / 2 - 0.6]) box(x, H + S.roof + 0.1, hw + t - 0.3, 0.15, 0.4, 0.15, K.frame);
    this.group.add(b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

    // two upright brushes (they spin and sweep along the vehicle while painting)
    const rb = new GeoBuilder();
    const r = S.rollerRadius, rh = Math.min(H - 1.4, 3.4);
    rb.geometry(new THREE.CylinderGeometry(r, r, rh, 8), new THREE.Matrix4().makeTranslation(0, rh / 2 + 0.25, 0), color(K.roller));
    rb.geometry(new THREE.CylinderGeometry(0.08, 0.08, H - 0.25, 5), new THREE.Matrix4().makeTranslation(0, (H - 0.25) / 2 + 0.25, 0), color(K.frame));
    const rgeo = rb.build();
    const rmat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.rollers = [-1, 1].map((s) => {
      const m = new THREE.Mesh(rgeo, rmat);
      m.userData.side = s;
      this.group.add(m);
      return m;
    });
    this.parkRollers();

    // spray puffs: one instanced mesh, hidden until painting
    this.mistMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
    this.mist = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.35, 0), this.mistMat, S.mist);
    this.mist.frustumCulled = false;
    this.mist.visible = false;
    this.group.add(this.mist);

    this.job = null; // {car, from, to, paint, t}
  }

  // the two side walls block people, vehicles and the camera
  addColliders(world) {
    const S = this.S, hl = S.length / 2, hw = S.width / 2, t = S.wall;
    for (const s of [-1, 1]) {
      const z0 = s * hw, z1 = s * (hw + t);
      world.addPolygon([[-hl, z0], [hl, z0], [hl, z1], [-hl, z1]].map(([x, z]) => this.toWorld(x, z)), { y1: S.height + S.roof });
    }
  }

  toWorld(x, z) {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return [this.S.at[0] + x * c - z * s, this.S.at[1] + x * s + z * c];
  }

  toLocal(x, z) {
    const dx = x - this.S.at[0], dz = z - this.S.at[1];
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return { u: dx * c + dz * s, v: -dx * s + dz * c };
  }

  // is a vehicle at (x, z) inside the booth (between the walls, under the roof)?
  inside(x, z) {
    const { u, v } = this.toLocal(x, z);
    return Math.abs(u) < this.S.length / 2 - 0.8 && Math.abs(v) < this.S.width / 2;
  }

  start(car, paint) {
    this.job = { car, from: new THREE.Color(car.paint), to: new THREE.Color(paint), paint, t: 0 };
    this.mistMat.color.set(paint);
    this.mist.visible = true;
  }

  parkRollers() {
    for (const m of this.rollers) {
      const [x, z] = this.toWorld(-this.S.length / 2 + 1.2, m.userData.side * (this.S.width / 2 - 0.7));
      m.position.set(x, 0, z);
    }
  }

  // advances the painting; returns true on the frame it finishes
  update(dt) {
    const J = this.job;
    if (!J) return false;
    const S = this.S, car = J.car;
    J.t += dt;
    const k = Math.min(1, J.t / S.duration);
    // color changes during the middle of the job
    const m = THREE.MathUtils.smoothstep(k, 0.2, 0.8);
    car.tint(_c.copy(J.from).lerp(J.to, m));

    // brushes sweep front-to-back along both sides of the vehicle and spin
    const f = car.fwd(), l = car.left();
    const half = car.C.size.length / 2 + 0.3, side = car.C.size.width / 2 + S.rollerRadius + 0.1;
    const along = -Math.cos(k * Math.PI * 2) * half;
    for (const r of this.rollers) {
      const s = r.userData.side;
      r.position.set(car.pos.x + f.x * along + l.x * side * s, 0, car.pos.z + f.z * along + l.z * side * s);
      r.rotation.y += S.rollerSpin * dt * s;
    }
    // spray puffs drifting around the body
    const H = car.C.size.height;
    for (let i = 0; i < S.mist; i++) {
      const ph = (J.t * 1.7 + i / S.mist) % 1;
      const a = i * 2.39996 + J.t * 0.8;
      const rr = side * (0.7 + 0.5 * ph);
      const y = 0.3 + ((i * 0.618) % 1) * (H + 0.4) + ph * 0.6;
      const sc = (0.5 + ph) * (1 - ph) * 1.6;
      _m.compose(_p.set(car.pos.x + Math.cos(a) * rr * 1.3 + f.x * along * 0.5, car.y + y, car.pos.z + Math.sin(a) * rr + f.z * along * 0.5),
        _q.identity(), _s.setScalar(Math.max(0.01, sc)));
      this.mist.setMatrixAt(i, _m);
    }
    this.mist.instanceMatrix.needsUpdate = true;
    if (k < 1) return false;
    car.setPaint(J.paint);
    this.job = null;
    this.mist.visible = false;
    this.parkRollers();
    return true;
  }
}

const _c = new THREE.Color(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
