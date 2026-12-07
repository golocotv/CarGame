// Basílica de Luján, v1: nave + aisles + transept + apse, twin towers with spires,
// pointed portal, rose window, buttresses. Sized from the OSM footprint.
import * as THREE from 'three';
import { CONFIG } from '../../config.js';
import { GeoBuilder, color, frameMatrix } from '../builder.js';

// Convex solid from local-space faces; each face is wound to point away from the solid's center.
function convex(b, frame, faces, col) {
  const all = faces.flat().map((p) => p.clone().applyMatrix4(frame));
  const center = all.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / all.length);
  let i = 0;
  for (const f of faces) {
    const w = all.slice(i, i + f.length);
    i += f.length;
    const fc = w.reduce((s, p) => s.add(p.clone()), new THREE.Vector3()).multiplyScalar(1 / w.length);
    const facing = fc.sub(center);
    for (let k = 1; k < w.length - 1; k++) b.tri(w[0], w[k], w[k + 1], col, facing);
  }
}

// Gable roof with its ridge along local X, from xa to xb, centered on zc.
function gableRoofX(b, frame, xa, xb, zc, hw, y, rise, col) {
  const v = (x, yy, z) => new THREE.Vector3(x, yy, z);
  const A = v(xa, y, zc - hw), B = v(xb, y, zc - hw), C = v(xb, y, zc + hw), D = v(xa, y, zc + hw);
  const R1 = v(xa, y + rise, zc), R2 = v(xb, y + rise, zc);
  convex(b, frame, [[A, B, R2, R1], [D, R1, R2, C], [A, R1, D], [B, C, R2], [A, D, C, B]], col);
}

// Gable roof with its ridge along local Z.
function gableRoofZ(b, frame, za, zb, xc, hw, y, rise, col) {
  const rot = new THREE.Matrix4().makeTranslation(xc, 0, 0).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
  gableRoofX(b, frame.clone().multiply(rot), za, zb, 0, hw, y, rise, col);
}

function pointedArchShape(w, h) {
  // straight jambs to spring height, then two arcs meeting at the apex (equilateral arch)
  const s = new THREE.Shape();
  const spring = h - w * 0.866;
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, spring);
  s.absarc(-w / 2, spring, w, 0, Math.PI / 3, false);
  s.absarc(w / 2, spring, w, (2 * Math.PI) / 3, Math.PI, false);
  s.lineTo(-w / 2, 0);
  return s;
}

// Local frame: +X points from the apse toward the facade, and the facade faces the monument (origin).
function layout(lm) {
  const C = CONFIG.basilica;
  let angle = lm.angle;
  const a = THREE.MathUtils.degToRad(angle);
  const toOrigin = -lm.center[0] * Math.cos(a) - lm.center[1] * Math.sin(a);
  if (toOrigin < 0) angle += 180;
  const F = frameMatrix(lm.center[0], lm.center[1], angle);
  const L = lm.length, W = lm.width;
  const naveW = W * C.naveWidthFrac;
  const T = C.towerSize;
  return { F, angle, L, W, naveW, T, xF: L / 2 - 1, zTower: naveW / 2 + T / 2 - 3 };
}

// Where you walk in (in front of the main door) and where you stand on top of a front tower, in world space.
// door: {x, z, out: unit vector away from the facade}; top: {x, y, z, yaw (looking out over the plaza)}
export function basilicaSpots(lm) {
  const C = CONFIG.basilica, Tw = CONFIG.tower;
  const { F, angle, T, xF, zTower } = layout(lm);
  const w = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(F);
  const a = THREE.MathUtils.degToRad(angle);
  const out = { x: Math.cos(a), z: Math.sin(a) };
  const door = w(lm.length / 2 + Tw.doorOut, 0, 0);
  // the tower further north (−Z)
  const towers = [-1, 1].map((s) => w(xF - T / 2 + 1 + T / 2 - Tw.edgeInset, C.towerHeight + Tw.eye, s * zTower));
  const top = towers[0].z < towers[1].z ? towers[0] : towers[1];
  return {
    door: { x: door.x, z: door.z, out },
    top: { x: top.x, y: top.y, z: top.z, yaw: Math.atan2(-out.x, -out.z) },
  };
}

export function buildBasilica(lm) {
  const C = CONFIG.basilica;
  const P = CONFIG.palette;
  const stone = color(P.stone), shadow = color(P.stoneShadow);
  const glass = color(P.glass), wood = color(P.wood);

  const { F, L, W, naveW, T, xF, zTower } = layout(lm);
  const b = new GeoBuilder({ baseShade: true });
  const box = (x, y, z, sx, sy, sz, col) => b.box(F, x, y, z, sx, sy, sz, col);

  const aisleW = W * C.aisleWidthFrac;
  const naveLen = L * C.naveLengthFrac;
  const xB = xF - naveLen; // back of nave, apse starts here

  // nave + roof
  box((xF + xB) / 2, C.naveWallHeight / 2, 0, naveLen, C.naveWallHeight, naveW, stone);
  gableRoofX(b, F, xB, xF, 0, naveW / 2 + 0.6, C.naveWallHeight, C.naveRoofRise, shadow);

  // side aisles (lower, flat)
  box((xF - T + xB) / 2, C.aisleHeight / 2, 0, naveLen - T, C.aisleHeight, aisleW, stone);

  // transept + roof
  const xT = xF - L * C.transeptPosFrac;
  const tD = L * C.transeptDepthFrac;
  box(xT, C.transeptHeight / 2, 0, tD, C.transeptHeight, W, stone);
  gableRoofZ(b, F, -W / 2, W / 2, xT, tD / 2 + 0.6, C.transeptHeight, C.naveRoofRise * 0.85, shadow);

  // apse: half-prism + half-cone roof behind the nave
  const r = naveW / 2;
  const n = C.apseSegments * 2;
  const apseM = new THREE.Matrix4().makeTranslation(xB, C.naveWallHeight / 2, 0);
  b.geometry(new THREE.CylinderGeometry(r, r, C.naveWallHeight, n, 1, false, Math.PI, Math.PI), F.clone().multiply(apseM), stone);
  const coneM = new THREE.Matrix4().makeTranslation(xB, C.naveWallHeight + C.naveRoofRise / 2, 0);
  b.geometry(new THREE.ConeGeometry(r + 0.6, C.naveRoofRise, n, 1, true, Math.PI, Math.PI), F.clone().multiply(coneM), shadow);

  // twin towers + spires + corner pinnacles
  const spireH = C.spireHeight - C.towerHeight;
  for (const side of [-1, 1]) {
    const z = side * zTower;
    const x = xF - T / 2 + 1;
    box(x, C.towerHeight / 2, z, T, C.towerHeight, T, stone);
    box(x, C.towerHeight - 1, z, T + 1, 2, T + 1, shadow); // belfry cornice
    // dark belfry openings on the three exposed faces
    box(x + T / 2 + 0.05, C.towerHeight - 9, z, 0.2, 9, T * 0.4, glass);
    box(x, C.towerHeight - 9, z + side * (T / 2 + 0.05), T * 0.4, 9, 0.2, glass);
    const spire = new THREE.Matrix4().makeTranslation(x, C.towerHeight + spireH / 2, z)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / C.spireSides));
    b.geometry(new THREE.ConeGeometry(T * 0.42, spireH, C.spireSides), F.clone().multiply(spire), shadow);
    for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const pin = new THREE.Matrix4().makeTranslation(x + dx * (T / 2 - 0.6), C.towerHeight + 4, z + dz * (T / 2 - 0.6))
        .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4));
      b.geometry(new THREE.ConeGeometry(0.9, 8, 4), F.clone().multiply(pin), stone);
    }
  }

  // pointed portal: stone surround + dark doors
  const turnToX = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  const surround = new THREE.ExtrudeGeometry(pointedArchShape(C.portalWidth + 3, C.portalHeight + 2.5), { depth: 2, bevelEnabled: false, curveSegments: 6 });
  b.geometry(surround, F.clone().multiply(new THREE.Matrix4().makeTranslation(xF - 0.5, 0, 0)).multiply(turnToX), stone);
  const door = new THREE.ExtrudeGeometry(pointedArchShape(C.portalWidth, C.portalHeight), { depth: 2.2, bevelEnabled: false, curveSegments: 6 });
  b.geometry(door, F.clone().multiply(new THREE.Matrix4().makeTranslation(xF - 0.5, 0, 0)).multiply(turnToX), wood);

  // rose window: stone ring + dark glass disc
  const disc = new THREE.Matrix4().makeTranslation(xF + 0.3, C.roseHeight, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  b.geometry(new THREE.CylinderGeometry(C.roseRadius + 1, C.roseRadius + 1, 0.8, 16), F.clone().multiply(disc), stone);
  const disc2 = new THREE.Matrix4().makeTranslation(xF + 0.5, C.roseHeight, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  b.geometry(new THREE.CylinderGeometry(C.roseRadius, C.roseRadius, 0.8, 16), F.clone().multiply(disc2), glass);

  // front steps (atrium)
  for (let i = 0; i < 3; i++) {
    box(xF + 2 + i * 1.2 - 1.2, 0.2 + (2 - i) * 0.3 / 2, 0, 2.4, 0.4 + (2 - i) * 0.3, naveW + 2 * T - 6, shadow);
  }

  // buttresses along the aisle walls, skipping the transept and towers
  const [bw, bo] = C.buttressSize;
  for (let x = xF - T - 4; x > xB + 2; x -= C.buttressSpacing) {
    if (Math.abs(x - xT) < tD / 2 + bw) continue;
    for (const side of [-1, 1]) {
      box(x, C.buttressHeight / 2, side * (aisleW / 2 + bo / 2), bw, C.buttressHeight, bo, stone);
      // flying-buttress stub up to the nave wall
      box(x, C.aisleHeight + 4, side * (aisleW / 2 + naveW / 2) / 2, bw * 0.7, 2, (aisleW - naveW) / 2, shadow);
    }
  }

  const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = 'basilica';
  return mesh;
}
