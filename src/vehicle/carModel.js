// Generic boxy 80s/90s sedan. No brand, no logo. Local space: +Z forward, +X = left side, y = 0 on the ground.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color } from '../world/builder.js';

// Box-like solid from a bottom rectangle and a (smaller) top rectangle: [halfWidth, zBack, zFront].
export function frustum(b, y0, y1, bottom, top, col) {
  const [bw, bz0, bz1] = bottom, [tw, tz0, tz1] = top;
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const B = [v(-bw, y0, bz0), v(bw, y0, bz0), v(bw, y0, bz1), v(-bw, y0, bz1)];
  const T = [v(-tw, y1, tz0), v(tw, y1, tz0), v(tw, y1, tz1), v(-tw, y1, tz1)];
  const c = new THREE.Vector3(0, (y0 + y1) / 2, (bz0 + bz1 + tz0 + tz1) / 4);
  const faces = [
    [B[0], B[1], B[2], B[3]], [T[0], T[1], T[2], T[3]],
    [B[0], B[1], T[1], T[0]], [B[3], B[2], T[2], T[3]],
    [B[0], B[3], T[3], T[0]], [B[1], B[2], T[2], T[1]],
  ];
  for (const f of faces) {
    const fcol = Array.isArray(col) ? col[faces.indexOf(f)] : col;
    if (fcol === null) continue; // face left to another builder
    const fc = f.reduce((s, p) => s.add(p.clone()), new THREE.Vector3()).multiplyScalar(0.25).sub(c);
    b.quad(f[0], f[1], f[2], f[3], fcol, fc);
  }
}

export class CarModel {
  constructor(paint = CONFIG.car.color) {
    const C = CONFIG.car;
    const P = CONFIG.palette;
    const { length: L, width: W, height: H } = C.size;
    const body = color(paint), glass = color(P.glass), trim = color(C.trim);
    const id = new THREE.Matrix4();
    const hw = W / 2, hl = L / 2;
    const yb0 = 0.3, yb1 = 0.88; // lower body (sills to belt line)

    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.group = new THREE.Group();
    this.group.name = 'car';
    this.body = new THREE.Group(); // pitches/rolls with the suspension
    this.group.add(this.body);

    // painted parts are white in their own mesh, tinted by the material color (repainting = one color change)
    const b = new GeoBuilder(), pb = new GeoBuilder();
    const white = color('#FFFFFF');
    // lower body, slightly narrower hood/trunk tops for a boxy wedge
    frustum(pb, yb0, yb1, [hw, -hl, hl], [hw - 0.03, -hl + 0.05, hl - 0.08], white);
    // greenhouse: glass sides/front/back, body-colored roof (face order: bottom, top, back, front, left, right)
    const gb = [hw - 0.08, -1.25, 0.95], gt = [hw - 0.2, -0.95, 0.35];
    frustum(pb, yb1, H, gb, gt, [white, white, null, null, null, null]);
    frustum(b, yb1, H, gb, gt, [null, null, glass, glass, glass, glass]);
    pb.box(id, 0, H + 0.02, -0.3, W - 0.42, 0.04, 1.28, white); // roof skin
    for (const x of [-1, 1]) pb.box(id, x * (hw - 0.14), (yb1 + H) / 2, -0.3, 0.05, H - yb1, 0.12, white); // B-pillars
    this.paintMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: body });
    this.body.add(new THREE.Mesh(pb.build(), this.paintMaterial));
    // bumpers, grille, wheel arches
    b.box(id, 0, 0.42, hl + 0.04, W + 0.02, 0.18, 0.12, trim);
    b.box(id, 0, 0.42, -hl - 0.04, W + 0.02, 0.18, 0.12, trim);
    b.box(id, 0, 0.66, hl + 0.005, 0.9, 0.16, 0.02, trim);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      b.box(id, x * (hw - 0.02), 0.42, z * C.wheelbase / 2, 0.06, 0.26, 0.85, trim);
    }
    // side trim strip and door handles
    for (const x of [-1, 1]) b.box(id, x * (hw + 0.005), 0.62, 0, 0.02, 0.05, L - 0.4, trim);
    this.body.add(new THREE.Mesh(b.build(), material));

    // lights (unlit material so they read as lights)
    const lights = new GeoBuilder();
    const head = color(C.lightColors.head), tail = color(C.lightColors.tail);
    for (const x of [-1, 1]) {
      lights.box(id, x * (hw - 0.3), 0.7, hl + 0.01, 0.42, 0.14, 0.02, head);
      lights.box(id, x * (hw - 0.25), 0.72, -hl - 0.01, 0.4, 0.14, 0.02, tail);
    }
    this.body.add(new THREE.Mesh(lights.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));

    // wheels: steer pivot (front only) -> spinning wheel
    const tire = new GeoBuilder();
    const wr = C.wheelRadius, ww = C.wheelWidth;
    tire.geometry(new THREE.CylinderGeometry(wr, wr, ww, C.wheelSides).rotateZ(Math.PI / 2), id, color('#1E1E1E'));
    tire.geometry(new THREE.CylinderGeometry(wr * 0.55, wr * 0.55, ww + 0.02, 6).rotateZ(Math.PI / 2), id, color('#A9A9A9'));
    const tireGeo = tire.build();
    this.wheels = [];
    this.steerPivots = [];
    for (const z of [1, -1]) for (const x of [1, -1]) {
      const pivot = new THREE.Group();
      pivot.position.set(x * C.track / 2, wr, z * C.wheelbase / 2);
      const wheel = new THREE.Mesh(tireGeo, material);
      pivot.add(wheel);
      this.group.add(pivot);
      this.wheels.push(wheel);
      if (z > 0) this.steerPivots.push(pivot);
    }

    // contact shadow
    const S = C.shadow;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(S.width, S.length).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: S.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20 }),
    );
    shadow.position.y = 0.01;
    this.group.add(shadow);
    this.shadow = shadow;

    this.spin = 0;
  }

  // steer: radians (+ = left), speed: m/s along heading, pitch/roll: radians
  pose(dt, steer, speed, pitch, roll, bodyLift) {
    this.spin += (speed * dt) / CONFIG.car.wheelRadius;
    for (const w of this.wheels) w.rotation.x = this.spin;
    for (const p of this.steerPivots) p.rotation.y = steer;
    this.body.rotation.set(-pitch, 0, roll);
    this.body.position.y = bodyLift;
  }
}
