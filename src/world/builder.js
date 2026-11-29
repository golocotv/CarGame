// Accumulates flat-shaded, vertex-colored triangles into one BufferGeometry.
// Every static mesh in the city goes through this, so each builder = one draw call.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const _v = new THREE.Vector3();
const _c = new THREE.Color();

export class GeoBuilder {
  // baseShade: darken vertices near y=0 (fake ambient occlusion at wall bases)
  constructor({ baseShade = false } = {}) {
    this.pos = [];
    this.col = [];
    this.baseShade = baseShade;
  }

  get triangleCount() {
    return this.pos.length / 9;
  }

  _push(p, color) {
    this.pos.push(p.x, p.y, p.z);
    let k = 1;
    if (this.baseShade) {
      const { baseDarken, baseFadeHeight } = CONFIG.shading;
      const t = Math.min(Math.max(p.y / baseFadeHeight, 0), 1);
      k = baseDarken + (1 - baseDarken) * t;
    }
    this.col.push(color.r * k, color.g * k, color.b * k);
  }

  // Triangle; if `facing` is given the winding is flipped so the normal points along it.
  tri(a, b, c, color, facing) {
    if (facing) {
      const n = _v.subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      if (n.dot(facing) < 0) [b, c] = [c, b];
    }
    this._push(a, color);
    this._push(b, color);
    this._push(c, color);
  }

  quad(a, b, c, d, color, facing) {
    this.tri(a, b, c, color, facing);
    this.tri(a, c, d, color, facing);
  }

  // Horizontal polygon (array of [x,z]) at height y, facing up (or down if up=false).
  polygon(pts, y, color, up = true) {
    const contour = pts.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const facing = new THREE.Vector3(0, up ? 1 : -1, 0);
    for (const [i, j, k] of tris) {
      this.tri(
        new THREE.Vector3(pts[i][0], y, pts[i][1]),
        new THREE.Vector3(pts[j][0], y, pts[j][1]),
        new THREE.Vector3(pts[k][0], y, pts[k][1]),
        color, facing,
      );
    }
  }

  // Vertical walls along a closed ring, from y0 to y1, facing outward.
  walls(pts, y0, y1, color) {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const area = signedArea(pts);
    for (let i = 0; i < pts.length; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[(i + 1) % pts.length];
      // outward normal from polygon orientation (robust for concave shapes)
      const dx = x1 - x0, dz = z1 - z0;
      const out = area > 0 ? new THREE.Vector3(dz, 0, -dx) : new THREE.Vector3(-dz, 0, dx);
      if (area === 0) out.set(x0 - cx, 0, z0 - cz);
      this.quad(
        new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y0, z1),
        new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x0, y1, z0),
        color, out,
      );
    }
  }

  // Extruded prism: walls + top cap.
  prism(pts, y0, y1, color, roofColor = color) {
    this.walls(pts, y0, y1, color);
    this.polygon(pts, y1, roofColor, true);
  }

  // Append any THREE geometry (indexed or not) transformed by `matrix`, in one color.
  geometry(geom, matrix, color) {
    const g = geom.index ? geom.toNonIndexed() : geom;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this._push(_v, color);
    }
    if (g !== geom) g.dispose();
  }

  // Box centered at (x, y, z) in a local frame described by `frame` (Matrix4), rotY about its own center.
  box(frame, x, y, z, sx, sy, sz, color, rotY = 0) {
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    if (rotY) m.multiply(new THREE.Matrix4().makeRotationY(rotY));
    m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
    if (frame) m.premultiply(frame);
    this.geometry(UNIT_BOX, m, color);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  mesh(material) {
    const m = new THREE.Mesh(this.build(), material);
    m.matrixAutoUpdate = false;
    return m;
  }
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

export function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[(i + pts.length - 1) % pts.length];
    const [x1, z1] = pts[i];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

export function centroid(pts) {
  let x = 0, z = 0;
  for (const p of pts) { x += p[0]; z += p[1]; }
  return [x / pts.length, z / pts.length];
}

export function pointInPoly([x, z], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Deterministic 0..1 hash from a string id (stable variety between loads).
export function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

export function color(hex) {
  return _c.set(hex).clone();
}

// Frame matrix: local +X along `angleDeg` (degrees from +X toward +Z), origin at (cx, 0, cz).
export function frameMatrix(cx, cz, angleDeg) {
  const a = THREE.MathUtils.degToRad(angleDeg);
  return new THREE.Matrix4().makeTranslation(cx, 0, cz).multiply(new THREE.Matrix4().makeRotationY(-a));
}
