// Monumento a Belgrano: stepped plinth, stone pedestal, simplified bronze horse and rider.
import * as THREE from 'three';
import { CONFIG } from '../../config.js';
import { GeoBuilder, color, frameMatrix } from '../builder.js';

export function buildMonument(pos, facingDeg) {
  const M = CONFIG.monument;
  const P = CONFIG.palette;
  const stone = color(P.stone), shadow = color(P.stoneShadow), bronze = color(P.bronze);
  const F = frameMatrix(pos[0], pos[1], facingDeg); // local +X = the way the horse faces
  const b = new GeoBuilder({ baseShade: true });
  const box = (x, y, z, sx, sy, sz, c, rotY) => b.box(F, x, y, z, sx, sy, sz, c, rotY);

  let y = 0;
  const stack = (dims, c) => {
    box(0, y + dims[1] / 2, 0, dims[0], dims[1], dims[2], c);
    y += dims[1];
  };
  stack(M.plinth, shadow);
  stack(M.base, stone);
  stack(M.pedestal, stone);
  stack(M.corniche, shadow);

  // horse + rider in a sub-frame on top of the pedestal
  const s = M.horseScale;
  const H = F.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0)).multiply(new THREE.Matrix4().makeScale(s, s, s));
  const hb = (x, yy, z, sx, sy, sz, rz = 0) => {
    const m = new THREE.Matrix4().makeTranslation(x, yy, z)
      .multiply(new THREE.Matrix4().makeRotationZ(rz))
      .multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
    b.geometry(UNIT, H.clone().multiply(m), bronze);
  };
  hb(0, 1.15, 0, 1.6, 0.6, 0.55); // body
  for (const [lx, lz] of [[0.6, 0.18], [0.6, -0.18], [-0.6, 0.18], [-0.6, -0.18]]) hb(lx, 0.45, lz, 0.16, 0.9, 0.16);
  hb(0.95, 1.6, 0, 0.35, 0.8, 0.3, -0.6); // neck
  hb(1.25, 1.85, 0, 0.55, 0.25, 0.25, -0.3); // head
  hb(-0.9, 1.0, 0, 0.12, 0.7, 0.12, 0.4); // tail
  hb(0.05, 1.85, 0, 0.35, 0.75, 0.4); // rider torso
  hb(0.05, 2.35, 0, 0.22, 0.25, 0.22); // head
  hb(0.1, 1.45, 0.25, 0.45, 0.15, 0.14); // legs
  hb(0.1, 1.45, -0.25, 0.45, 0.15, 0.14);
  hb(0.25, 2.25, 0.3, 0.12, 0.7, 0.12, -0.5); // raised arm
  hb(0.45, 2.6, 0.3, 0.06, 1.6, 0.06); // flagpole
  hb(0.85, 3.15, 0.3, 0.7, 0.45, 0.04); // flag

  const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = 'monument';
  return mesh;
}

const UNIT = new THREE.BoxGeometry(1, 1, 1);

// Plinth outline in world XZ plus total height, for collision.
export function monumentFootprint(pos, facingDeg) {
  const M = CONFIG.monument;
  const F = frameMatrix(pos[0], pos[1], facingDeg);
  const [hx, hz] = [M.plinth[0] / 2, M.plinth[2] / 2];
  const pts = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => {
    const v = new THREE.Vector3(x, 0, z).applyMatrix4(F);
    return [v.x, v.z];
  });
  const height = M.plinth[1] + M.base[1] + M.pedestal[1] + M.corniche[1] + 3 * M.horseScale;
  return { pts, height };
}
