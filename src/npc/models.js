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
  const g = sedanBuilders(K);
  return { tint: g.tint.build(), fixed: g.fixed.build() };
}

function sedanBuilders(K) {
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
  return { tint, fixed };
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

function lights(b, hw, hl, y = 0.7) {
  const L = CONFIG.car.lightColors;
  for (const x of [-1, 1]) {
    b.box(id, x * (hw - 0.28), y, hl + 0.01, 0.36, 0.13, 0.02, color(L.head));
    b.box(id, x * (hw - 0.22), y + 0.02, -hl - 0.01, 0.34, 0.13, 0.02, color(L.tail));
  }
}

// Buenos Aires taxi: the sedan, black, with a yellow roof and a roof sign
function taxi(K) {
  const g = sedanBuilders(K);
  const yellow = color('#F2C230');
  g.fixed.box(id, 0, K.height + 0.03, -0.3, K.width - 0.38, 0.03, 1.3, yellow);
  g.fixed.box(id, 0, K.height + 0.15, -0.15, 0.55, 0.18, 0.2, yellow);
  return { tint: g.tint.build(), fixed: g.fixed.build() };
}

// colectivo: tall box, window band, doors on the right (-X), destination sign
function bus(K) {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const N = CONFIG.npc, glass = color(CONFIG.palette.glass), trim = color(N.vehicleTrim), tire = color(N.tire);
  const W = K.width, L = K.length, H = K.height, hw = W / 2, hl = L / 2;
  tint.box(id, 0, (0.38 + H) / 2, 0, W, H - 0.38, L, WHITE);
  for (const x of [-1, 1]) fixed.box(id, x * (hw + 0.01), 1.95, -0.4, 0.02, 0.95, L - 2.8, glass); // side windows
  fixed.box(id, 0, 1.75, hl + 0.01, W - 0.24, 1.5, 0.02, glass); // windshield
  fixed.box(id, 0, 2.0, -hl - 0.01, W - 0.5, 0.8, 0.02, glass); // rear window
  fixed.box(id, 0, H - 0.25, hl + 0.02, 1.7, 0.28, 0.02, color('#2A2A2A')); // destination sign
  fixed.box(id, 0, H - 0.25, hl + 0.03, 1.3, 0.14, 0.02, color('#F2A33A'));
  for (const z of [hl - 1.0, -0.6]) fixed.box(id, -hw - 0.015, 1.25, z, 0.02, 2.0, 1.1, color('#2A2A2A')); // doors
  fixed.box(id, 0, H + 0.01, 0, W - 0.1, 0.02, L - 0.2, color('#E8E4DA')); // light roof
  for (const z of [-1, 1]) fixed.box(id, 0, 0.5, z * (hl + 0.05), W + 0.02, 0.3, 0.12, trim);
  lights(fixed, hw, hl, 0.85);
  for (const x of [-1, 1]) for (const z of [hl - 2.3, -hl + 2.9]) wheel(fixed, x * (hw - 0.2), 0.5, z, 0.5, 0.32, 10, tire);
  return { tint: tint.build(), fixed: fixed.build() };
}

// ambulance: van (low hood + tall box), red stripes; the flashing lights are a separate mesh (SirenMeshes)
export const SIREN = { y: 0.08, z: -1.25, x: 0.45 }; // light bar: on the box roof, near the front
function ambulance(K) {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const N = CONFIG.npc, glass = color(CONFIG.palette.glass), trim = color(N.vehicleTrim), tire = color(N.tire), red = color('#C9302C');
  const W = K.width, L = K.length, H = K.height, hw = W / 2, hl = L / 2;
  const hood = 1.0; // the box starts this far behind the front
  tint.box(id, 0, (0.4 + 1.15) / 2, hl - hood / 2, W - 0.1, 1.15 - 0.4, hood, WHITE); // hood
  tint.box(id, 0, (0.4 + H) / 2, -hood / 2, W, H - 0.4, L - hood, WHITE); // body
  fixed.box(id, 0, 1.7, hl - hood + 0.01, W - 0.3, 0.6, 0.02, glass); // windshield
  for (const x of [-1, 1]) {
    fixed.box(id, x * (hw + 0.01), 1.7, hl - hood - 0.6, 0.02, 0.55, 0.9, glass); // cab windows
    fixed.box(id, x * (hw + 0.01), 1.1, -hood / 2, 0.02, 0.22, L - hood - 0.2, red); // stripe
  }
  fixed.box(id, 0, 1.1, -hl - 0.01, W - 0.2, 0.22, 0.02, red);
  fixed.box(id, 0, 1.9, -hl - 0.01, W - 0.8, 0.6, 0.02, glass); // rear windows
  for (const z of [-1, 1]) fixed.box(id, 0, 0.5, z * (hl + 0.04), W + 0.02, 0.2, 0.12, trim);
  fixed.box(id, 0, H + SIREN.y - 0.06, hl - hood + SIREN.z + 1.0, 1.2, 0.05, 0.3, trim); // light bar base
  lights(fixed, hw, hl, 0.8);
  for (const x of [-1, 1]) for (const z of [hl - 1.0, -hl + 1.1]) wheel(fixed, x * (hw - 0.15), 0.38, z, 0.38, 0.24, 8, tire);
  return { tint: tint.build(), fixed: fixed.build() };
}

// fire truck: red cab and body, white stripe, ladder on top, light bar
function firetruck(K) {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const N = CONFIG.npc, glass = color(CONFIG.palette.glass), trim = color(N.vehicleTrim), tire = color(N.tire);
  const white = color('#F2F0EA'), steel = color('#A9AEB3'), W = K.width, L = K.length, H = K.height, hw = W / 2, hl = L / 2;
  const cabLen = 2.1, bodyH = H - 0.25;
  tint.box(id, 0, (0.45 + H) / 2, hl - cabLen / 2, W, H - 0.45, cabLen, WHITE); // cab
  tint.box(id, 0, (0.6 + bodyH) / 2, (hl - cabLen - hl) / 2 - 0.05, W, bodyH - 0.6, L - cabLen - 0.1, WHITE); // body
  fixed.box(id, 0, H - 0.75, hl + 0.01, W - 0.25, 0.8, 0.02, glass);
  for (const x of [-1, 1]) {
    fixed.box(id, x * (hw + 0.01), H - 0.75, hl - cabLen / 2, 0.02, 0.7, cabLen - 0.5, glass);
    fixed.box(id, x * (hw + 0.015), 1.25, -cabLen / 2, 0.02, 0.18, L - 0.3, white); // stripe
    for (let k = 0; k < 3; k++) fixed.box(id, x * (hw + 0.02), 1.9, hl - cabLen - 1.2 - k * 1.5, 0.02, 0.9, 1.2, color('#9E2020')); // lockers
  }
  // ladder on the roof
  for (const x of [-0.45, 0.45]) fixed.box(id, x, bodyH + 0.18, -0.6, 0.1, 0.1, L - 1.6, steel);
  for (let z = -hl + 1.2; z < hl - 2.3; z += 0.55) fixed.box(id, 0, bodyH + 0.18, z, 0.9, 0.05, 0.06, steel);
  fixed.box(id, 0, bodyH + 0.06, hl - cabLen - 0.4, 0.5, 0.25, 0.5, steel); // nozzle mount
  for (const z of [-1, 1]) fixed.box(id, 0, 0.55, z * (hl + 0.04), W + 0.02, 0.22, 0.12, trim);
  fixed.box(id, 0, H + SIREN.y - 0.06, hl - 1.25, 1.2, 0.05, 0.3, trim); // light bar base
  lights(fixed, hw, hl, 0.85);
  for (const x of [-1, 1]) for (const z of [hl - 1.2, -hl + 1.4, -hl + 2.6]) wheel(fixed, x * (hw - 0.15), 0.45, z, 0.45, 0.3, 8, tire);
  return { tint: tint.build(), fixed: fixed.build() };
}

// delivery truck: cab in the paint color, white cargo box
function truck(K) {
  return boxTruck(K, color('#EDEBE6'), 1.9);
}

// garbage truck: light cab, green compactor body
function garbage(K) {
  return boxTruck(K, color('#3F6B45'), 2.0, true);
}

function boxTruck(K, boxColor, cabLen, compactor = false) {
  const tint = new GeoBuilder(), fixed = new GeoBuilder();
  const N = CONFIG.npc, glass = color(CONFIG.palette.glass), trim = color(N.vehicleTrim), tire = color(N.tire);
  const W = K.width, L = K.length, H = K.height, hw = W / 2, hl = L / 2;
  const cabH = 2.45, boxFront = hl - cabLen - 0.1;
  tint.box(id, 0, (0.45 + cabH) / 2, hl - cabLen / 2, W, cabH - 0.45, cabLen, WHITE); // cab
  fixed.box(id, 0, 1.85, hl + 0.01, W - 0.25, 0.75, 0.02, glass);
  for (const x of [-1, 1]) fixed.box(id, x * (hw + 0.01), 1.85, hl - cabLen / 2, 0.02, 0.6, cabLen - 0.5, glass);
  fixed.box(id, 0, (0.95 + H) / 2, (boxFront - hl) / 2, W, H - 0.95, boxFront + hl, boxColor); // cargo / compactor
  fixed.box(id, 0, 0.75, (boxFront - hl) / 2, W - 0.3, 0.3, boxFront + hl, trim); // chassis
  if (compactor) {
    fixed.box(id, 0, (0.8 + H - 0.4) / 2, -hl - 0.25, W - 0.2, H - 1.2, 0.5, color('#2F4F35')); // rear hopper
    for (const x of [-1, 1]) fixed.box(id, x * (hw + 0.01), 1.6, (boxFront - hl) / 2, 0.02, 0.18, boxFront + hl - 0.4, color('#E8E4DA'));
  }
  for (const z of [-1, 1]) fixed.box(id, 0, 0.55, z * (hl + 0.05), W + 0.02, 0.2, 0.12, trim);
  lights(fixed, hw, hl, 0.85);
  for (const x of [-1, 1]) for (const z of [hl - 1.2, -hl + 1.5]) wheel(fixed, x * (hw - 0.2), 0.48, z, 0.48, 0.32, 10, tire);
  return { tint: tint.build(), fixed: fixed.build() };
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

function bakePaint(target, base, c) {
  const col = target.attributes.color, b = base.attributes.color;
  for (let i = 0; i < col.count; i++) col.setXYZ(i, b.getX(i) * c.r, b.getY(i) * c.g, b.getZ(i) * c.b);
  col.needsUpdate = true;
}

// repaint a vehicleModel() group (its first child is the painted mesh)
export function tintVehicle(group, kind, c) {
  bakePaint(group.children[0].geometry, vehicleGeometry(kind).tint, c);
}

const BUILD = { car: sedan, pickup, moto, bike, taxi, bus, ambulance, truck, garbage, firetruck };
const cache = new Map();

// geometry of a vehicle kind: {tint (white, gets the paint color), fixed}; built once, shared
export function vehicleGeometry(kind) {
  if (!cache.has(kind)) cache.set(kind, BUILD[kind](CONFIG.npc.kinds[kind]));
  return cache.get(kind);
}

// A single vehicle as an ordinary mesh (the one you drive or left parked): paint baked into the colors
export function vehicleModel(kind, paint) {
  const geo = vehicleGeometry(kind);
  const tint = geo.tint.clone();
  bakePaint(tint, geo.tint, _c.set(paint));
  geo.fixed.userData.shared = true; // cached: never dispose
  UNIT_BOX.userData.shared = true;
  const group = new THREE.Group();
  group.add(new THREE.Mesh(tint, material()), new THREE.Mesh(geo.fixed, material()));
  if (CONFIG.npc.kinds[kind].siren) {
    const K = CONFIG.npc.kinds[kind];
    group.userData.siren = [-1, 1].map((side, i) => {
      const m = new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: CONFIG.npc.sirenColors[i] }));
      m.scale.set(0.42, 0.14, 0.24);
      m.position.set(side * SIREN.x, K.height + SIREN.y, K.length / 2 + SIREN.z);
      group.add(m);
      return m;
    });
  }
  return group;
}

// flashing: which of the two lights is on at time t (seconds)
export function sirenPhase(t, offset = 0) {
  return Math.floor((t + offset) * CONFIG.npc.sirenHz * 2) % 2;
}

// Ambulance light bars for traffic: one instanced box per light, color switched every flash
export class SirenMeshes {
  constructor(count) {
    this.mesh = new THREE.InstancedMesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, count * 2));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, WHITE);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.on = [new THREE.Color(CONFIG.npc.sirenColors[0]), new THREE.Color(CONFIG.npc.sirenColors[1])];
    this.off = new THREE.Color('#3A3A3A');
  }

  // vehicle matrix m, flash phase 0/1
  set(i, m, phase) {
    const K = CONFIG.npc.kinds.ambulance;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      _m2.makeTranslation(side * SIREN.x, K.height + SIREN.y, K.length / 2 + SIREN.z).multiply(_ms.makeScale(0.42, 0.14, 0.24));
      this.mesh.setMatrixAt(i * 2 + k, _m3.multiplyMatrices(m, _m2));
      this.mesh.setColorAt(i * 2 + k, phase === k ? this.on[k] : this.off);
    }
  }

  finish(n) {
    this.mesh.count = n * 2;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
const _ms = new THREE.Matrix4(), _m3 = new THREE.Matrix4();

// One kind of vehicle: two instanced meshes (paint + fixed parts).
export class VehicleMeshes {
  constructor(kind, count) {
    const geo = vehicleGeometry(kind);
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
