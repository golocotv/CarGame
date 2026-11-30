// Instanced low-poly models for NPCs. Every model is split into a "tinted" part (white vertex colors,
// colored per instance: body paint, shirt, skin...) and a "fixed" part (glass, tires, trim).
// One InstancedMesh per part, so all NPCs together cost a fixed ~13 draw calls.
// Local space like the player's car: +Z forward, +X = left side, y = 0 on the ground.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color } from '../world/builder.js';
import { frustum } from '../vehicle/carModel.js';

const WHITE = new THREE.Color(1, 1, 1);
const id = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _c = new THREE.Color();

function material() {
  return new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
}

function instanced(geo, count, tinted) {
  const mesh = new THREE.InstancedMesh(geo, material(), Math.max(count, 1));
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (tinted) mesh.setColorAt(0, WHITE); // creates instanceColor
  mesh.frustumCulled = false; // instances move all over the town; the bounding sphere would be stale
  mesh.count = 0;
  return mesh;
}

function wheel(b, x, y, z, r, w, sides, col) {
  b.geometry(new THREE.CylinderGeometry(r, r, w, sides).rotateZ(Math.PI / 2), _m.makeTranslation(x, y, z), col);
}

// ------------------------------------------------------------------ vehicles
// Seat: where a rider's hips go (vehicle space) for moto and bike.
export const SEATS = { moto: { y: 0.82, z: -0.25, lean: 0.35 }, bike: { y: 0.98, z: -0.28, lean: 0.3 } };

function sedan(K) {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const N = CONFIG.npc, glass = color(CONFIG.palette.glass), trim = color(N.vehicleTrim), tire = color(N.tire);
  const hw = K.width / 2, hl = K.length / 2, H = K.height, yb0 = 0.3, yb1 = 0.86;
  frustum(tint, yb0, yb1, [hw, -hl, hl], [hw - 0.03, -hl + 0.05, hl - 0.08], WHITE);
  frustum(fixed, yb1, H - 0.01, [hw - 0.08, -1.2, 0.9], [hw - 0.2, -0.92, 0.32], glass);
  tint.box(id, 0, H, -0.3, K.width - 0.4, 0.05, 1.26, WHITE);
  for (const x of [-1, 1]) tint.box(id, x * (hw - 0.14), (yb1 + H) / 2, -0.3, 0.05, H - yb1, 0.12, WHITE);
  for (const z of [-1, 1]) fixed.box(id, 0, 0.42, z * (hl + 0.04), K.width + 0.02, 0.18, 0.12, trim);
  lights(fixed, hw, hl);
  for (const x of [-1, 1]) for (const z of [-1, 1]) wheel(fixed, x * (hw - 0.12), 0.31, z * 1.3, 0.31, 0.2, 8, tire);
  return { tint: tint.build(), fixed: fixed.build() };
}

function pickup(K) {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const N = CONFIG.npc, glass = color(CONFIG.palette.glass), trim = color(N.vehicleTrim), tire = color(N.tire);
  const hw = K.width / 2, hl = K.length / 2, H = K.height, yb0 = 0.38, yb1 = 0.98;
  const cabBack = 0.05; // the bed is behind this z
  frustum(tint, yb0, yb1, [hw, cabBack, hl], [hw - 0.03, cabBack, hl - 0.1], WHITE); // hood + cab bottom
  frustum(fixed, yb1, H - 0.01, [hw - 0.08, cabBack, 1.0], [hw - 0.16, cabBack + 0.08, 0.45], glass);
  tint.box(id, 0, H, (cabBack + 0.08 + 0.45) / 2, K.width - 0.32, 0.05, 0.45 - cabBack - 0.04, WHITE);
  // bed: floor, two sides, tailgate
  const bedL = hl + cabBack;
  fixed.box(id, 0, yb0 + 0.12, -hl + bedL / 2, K.width - 0.1, 0.1, bedL, trim);
  for (const x of [-1, 1]) tint.box(id, x * (hw - 0.05), (yb0 + yb1) / 2, -hl + bedL / 2, 0.1, yb1 - yb0, bedL, WHITE);
  tint.box(id, 0, (yb0 + yb1) / 2, -hl + 0.05, K.width, yb1 - yb0, 0.1, WHITE);
  for (const z of [-1, 1]) fixed.box(id, 0, 0.48, z * (hl + 0.04), K.width + 0.02, 0.2, 0.12, trim);
  lights(fixed, hw, hl);
  for (const x of [-1, 1]) for (const z of [-1, 1]) wheel(fixed, x * (hw - 0.13), 0.36, z * 1.55, 0.36, 0.24, 8, tire);
  return { tint: tint.build(), fixed: fixed.build() };
}

function lights(b, hw, hl) {
  const L = CONFIG.car.lightColors;
  for (const x of [-1, 1]) {
    b.box(id, x * (hw - 0.28), 0.7, hl + 0.01, 0.36, 0.13, 0.02, color(L.head));
    b.box(id, x * (hw - 0.22), 0.72, -hl - 0.01, 0.34, 0.13, 0.02, color(L.tail));
  }
}

function moto() {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const N = CONFIG.npc, tire = color(N.tire), trim = color(N.vehicleTrim), metal = color('#9A9EA3');
  for (const z of [-0.68, 0.68]) wheel(fixed, 0, 0.3, z, 0.3, 0.11, 10, tire);
  fixed.box(id, 0, 0.42, 0, 0.26, 0.3, 0.55, metal); // engine
  fixed.box(id, 0, 0.78, -0.3, 0.26, 0.09, 0.62, trim); // seat
  fixed.box(id, 0, 0.98, 0.52, 0.66, 0.04, 0.04, trim); // handlebar
  fixed.box(id, 0, 0.62, 0.62, 0.05, 0.62, 0.05, metal, 0); // fork
  tint.box(id, 0, 0.76, 0.22, 0.3, 0.22, 0.45, WHITE); // tank
  tint.box(id, 0, 0.7, -0.62, 0.22, 0.2, 0.36, WHITE); // tail
  tint.box(id, 0, 0.62, 0.72, 0.16, 0.06, 0.34, WHITE); // front fender
  fixed.box(id, 0, 0.8, 0.78, 0.16, 0.12, 0.05, color(CONFIG.car.lightColors.head)); // headlight
  // helmet on the rider's head
  const S = SEATS.moto;
  fixed.box(id, 0, S.y + 0.76, S.z + 0.2, 0.27, 0.27, 0.29, color(N.helmet));
  return { tint: tint.build(), fixed: fixed.build() };
}

function bike() {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const tire = color(CONFIG.npc.tire), trim = color(CONFIG.npc.vehicleTrim);
  for (const z of [-0.55, 0.55]) { // thin tire ring + hub
    fixed.geometry(new THREE.TorusGeometry(0.32, 0.03, 4, 14).rotateY(Math.PI / 2), _m.makeTranslation(0, 0.34, z), tire);
    fixed.box(id, 0, 0.34, z, 0.06, 0.07, 0.07, tire);
  }
  const tube = (x0, y0, z0, x1, y1, z1) => { // thin box between two points (in the YZ plane)
    const len = Math.hypot(y1 - y0, z1 - z0);
    _m.makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
      .multiply(_m2.makeRotationX(-Math.atan2(y1 - y0, z1 - z0)))
      .multiply(new THREE.Matrix4().makeScale(0.05, 0.05, len));
    tint.geometry(UNIT_BOX, _m, WHITE);
  };
  tube(0, 0.34, -0.55, 0, 0.36, -0.05); // chain stay
  tube(0, 0.36, -0.05, 0, 0.9, -0.25); // seat tube
  tube(0, 0.9, -0.25, 0, 0.88, 0.4); // top tube
  tube(0, 0.36, -0.05, 0, 0.88, 0.4); // down tube
  tube(0, 0.34, -0.55, 0, 0.9, -0.25); // seat stay
  tube(0, 0.34, 0.55, 0, 0.98, 0.42); // fork
  fixed.box(id, 0, 0.95, -0.27, 0.12, 0.05, 0.22, trim); // saddle
  fixed.box(id, 0, 1.0, 0.42, 0.5, 0.035, 0.035, trim); // handlebar
  return { tint: tint.build(), fixed: fixed.build() };
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();

const BUILD = { car: sedan, pickup, moto, bike };

// One kind of vehicle: two instanced meshes (paint + fixed parts).
export class VehicleMeshes {
  constructor(kind, count) {
    const K = CONFIG.npc.kinds[kind];
    const geo = BUILD[kind](K);
    this.tint = instanced(geo.tint, count, true);
    this.fixed = instanced(geo.fixed, count, false);
    this.count = count;
  }

  add(group) { group.add(this.tint, this.fixed); }

  setColor(i, hex) {
    this.tint.setColorAt(i, _c.set(hex));
    this.tint.instanceColor.needsUpdate = true;
  }

  setMatrix(i, m) {
    this.tint.setMatrixAt(i, m);
    this.fixed.setMatrixAt(i, m);
  }

  finish(n) {
    this.tint.count = this.fixed.count = n;
    this.tint.instanceMatrix.needsUpdate = this.fixed.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ people
// Same proportions as the player's character (1.75 m tall at scale 1). Limbs pivot at shoulders/hips.
const HIP_Y = 0.89, SHOULDER_Y = 1.42, ARM_X = 0.24, LEG_X = 0.1;
export const PERSON_HIP = HIP_Y;

function taper(b, y0, y1, rTop, rBottom, col) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, y0 - y1, 4).rotateY(Math.PI / 4);
  b.geometry(g, _m.makeTranslation(0, (y0 + y1) / 2, 0), col);
}

function personParts() {
  const shoes = color('#3A3A3A'); // multiplied by the pants color: dark shoes
  const body = { shirt: new GeoBuilder(), skin: new GeoBuilder(), pants: new GeoBuilder(), hair: new GeoBuilder() };
  taper(body.shirt, 1.47, 0.92, 0.27, 0.22, WHITE);
  body.pants.box(id, 0, 0.9, 0, 0.36, 0.12, 0.22, WHITE);
  body.skin.box(id, 0, 1.52, 0, 0.1, 0.1, 0.1, WHITE);
  body.skin.box(id, 0, 1.63, 0.01, 0.21, 0.24, 0.22, WHITE);
  body.skin.box(id, 0, 1.62, 0.125, 0.04, 0.05, 0.03, WHITE);
  body.hair.box(id, 0, 1.73, -0.015, 0.23, 0.07, 0.24, WHITE);
  body.hair.box(id, 0, 1.65, -0.11, 0.23, 0.18, 0.05, WHITE);
  const sleeve = new GeoBuilder(), forearm = new GeoBuilder(), leg = new GeoBuilder();
  taper(sleeve, 0, -0.3, 0.07, 0.06, WHITE);
  taper(forearm, -0.3, -0.58, 0.05, 0.045, WHITE);
  forearm.box(id, 0, -0.63, 0, 0.07, 0.1, 0.08, WHITE);
  taper(leg, 0, -0.82, 0.09, 0.065, WHITE);
  leg.box(id, 0, -0.85, 0.04, 0.11, 0.07, 0.25, shoes);
  return { body, sleeve, forearm, leg };
}

// Merges a list of [builder, slots] into one geometry per channel; each person uses `slots` instances.
export class PeopleMeshes {
  constructor(count) {
    const P = personParts();
    // channel -> list of part geometries; each part is one instance per person
    const built = new Map(); // build each part once: the left and right limb share one geometry
    const ch = (parts) => parts.map((b) => built.get(b) || built.set(b, b.build()).get(b));
    this.parts = {
      shirt: ch([P.body.shirt, P.sleeve, P.sleeve]),
      skin: ch([P.body.skin, P.forearm, P.forearm]),
      pants: ch([P.body.pants, P.leg, P.leg]),
      hair: ch([P.body.hair]),
    };
    // one InstancedMesh per (channel, part geometry); parts of the same channel share instance colors
    this.meshes = [];
    for (const [channel, geos] of Object.entries(this.parts)) {
      // merge identical geometries per channel: body part + limb part (limb used twice: L and R)
      const uniq = [...new Set(geos)];
      for (const g of uniq) {
        const per = geos.filter((x) => x === g).length;
        const mesh = instanced(g, count * per, true);
        this.meshes.push({ channel, geo: g, per, mesh, role: geos.indexOf(g) === 0 ? 'body' : 'limb' });
      }
    }
    this.count = count;
  }

  add(group) { for (const m of this.meshes) group.add(m.mesh); }

  setColors(i, colors) { // {shirt, skin, pants, hair}
    for (const m of this.meshes) {
      _c.set(colors[m.channel]);
      for (let k = 0; k < m.per; k++) m.mesh.setColorAt(i * m.per + k, _c);
      m.mesh.instanceColor.needsUpdate = true;
    }
  }

  // root: person's feet frame (world), scale applied by caller; pose: {legL, legR, armL, armR, lean}
  set(i, root, pose) {
    // body leans around the hips
    const body = _body.copy(root)
      .multiply(_m.makeTranslation(0, HIP_Y, 0)).multiply(_m2.makeRotationX(pose.lean)).multiply(_m.makeTranslation(0, -HIP_Y, 0));
    for (const m of this.meshes) {
      if (m.role === 'body') { m.mesh.setMatrixAt(i, body); continue; }
      const arms = m.channel === 'shirt' || m.channel === 'skin';
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? 1 : -1; // +X = left
        let mat;
        if (arms) {
          mat = _limb.copy(body).multiply(_m.makeTranslation(side * ARM_X, SHOULDER_Y, 0))
            .multiply(_m2.makeRotationX(side > 0 ? pose.armL : pose.armR));
        } else {
          mat = _limb.copy(root).multiply(_m.makeTranslation(side * LEG_X, HIP_Y, 0))
            .multiply(_m2.makeRotationX(side > 0 ? pose.legL : pose.legR));
        }
        m.mesh.setMatrixAt(i * 2 + k, mat);
      }
    }
  }

  finish(n) {
    for (const m of this.meshes) {
      m.mesh.count = n * m.per;
      m.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
const _body = new THREE.Matrix4();
const _limb = new THREE.Matrix4();

// ------------------------------------------------------------------ contact shadows
export class Shadows {
  constructor(count) {
    const geo = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: CONFIG.npc.shadowOpacity, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.n = 0;
  }

  begin() { this.n = 0; }

  push(x, y, z, heading, rx, rz) {
    _m.makeRotationY(heading).scale(_s.set(rx, 1, rz)).setPosition(x, y + 0.01, z);
    this.mesh.setMatrixAt(this.n++, _m);
  }

  finish() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const _s = new THREE.Vector3();
