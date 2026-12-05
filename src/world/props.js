// Phase 1 props: colonial lamp posts around the plaza and trees on nearby grass areas (InstancedMesh).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, centroid, pointInPoly, signedArea, hash01 } from './builder.js';

function lampGeometry() {
  const P = CONFIG.palette, h = CONFIG.props.lampHeight;
  const b = new GeoBuilder();
  const iron = color(P.lampIron);
  const id = new THREE.Matrix4();
  b.box(id, 0, 0.3, 0, 0.45, 0.6, 0.45, iron);
  b.geometry(new THREE.CylinderGeometry(0.07, 0.1, h, 6), new THREE.Matrix4().makeTranslation(0, h / 2, 0), iron);
  b.box(id, 0, h + 0.05, 0, 0.5, 0.1, 0.5, iron);
  b.geometry(new THREE.CylinderGeometry(0.22, 0.15, 0.6, 6), new THREE.Matrix4().makeTranslation(0, h + 0.4, 0), color(P.lampGlobe));
  b.geometry(new THREE.ConeGeometry(0.32, 0.3, 6), new THREE.Matrix4().makeTranslation(0, h + 0.85, 0), iron);
  return b.build();
}

function treeGeometry() {
  const P = CONFIG.palette;
  const b = new GeoBuilder();
  // unit tree: 1 m crown radius, 1 m total height; scaled per instance
  b.geometry(new THREE.CylinderGeometry(0.06, 0.09, 0.5, 5), new THREE.Matrix4().makeTranslation(0, 0.25, 0), color(P.trunk));
  b.geometry(new THREE.IcosahedronGeometry(1, 0), new THREE.Matrix4().makeTranslation(0, 0.68, 0).multiply(new THREE.Matrix4().makeScale(1, 0.32, 1)), color(P.foliage));
  return b.build();
}

// Points every `spacing` m along the polygon outline, moved `inset` m inward.
function perimeterPoints(pts, spacing, inset) {
  const out = [];
  const s = signedArea(pts) > 0 ? 1 : -1; // inward normal = s * (-dz, dx)
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.floor(len / spacing);
    const nx = (-(z1 - z0) / len) * s, nz = ((x1 - x0) / len) * s;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      out.push([x0 + (x1 - x0) * t + nx * inset, z0 + (z1 - z0) * t + nz * inset]);
    }
  }
  return out.filter((p) => pointInPoly(p, pts));
}

export function buildProps(city) {
  const C = CONFIG.props;
  const group = new THREE.Group();
  group.name = 'props';
  const colliders = { trees: [], lamps: [] };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const m = new THREE.Matrix4();

  if (city.plaza) {
    const spots = perimeterPoints(city.plaza.pts, C.lampSpacing, C.lampInset);
    const lamps = new THREE.InstancedMesh(lampGeometry(), material, spots.length);
    spots.forEach(([x, z], i) => lamps.setMatrixAt(i, m.makeTranslation(x, 0, z)));
    colliders.lamps.push(...spots);
    lamps.computeBoundingSphere();
    group.add(lamps);
  }

  // trees on grass polygons near the center, on a jittered grid, never inside a building footprint
  // nor on a street or path running through the park
  const ways = [...city.streets, ...city.paths];
  const onWay = ([x, z]) => ways.some((w) => {
    for (let i = 0; i < w.pts.length - 1; i++) {
      const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1];
      const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2));
      if (Math.hypot(x - ax - ex * t, z - az - ez * t) < w.w / 2 + C.treeWayClear) return true;
    }
    return false;
  });
  const trees = [];
  const footprints = city.buildings.map((b) => b.pts);
  for (const a of city.areas) {
    if (a.kind !== 'grass') continue;
    const [cx, cz] = centroid(a.pts);
    if (Math.hypot(cx, cz) > C.treeAreaRadius) continue;
    const xs = a.pts.map((p) => p[0]), zs = a.pts.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += C.treeSpacing) {
      for (let z = Math.min(...zs); z < Math.max(...zs); z += C.treeSpacing) {
        const r = hash01(`${x.toFixed(1)},${z.toFixed(1)}`);
        const p = [x + (r - 0.5) * C.treeSpacing * 0.6, z + (hash01(`${r}`) - 0.5) * C.treeSpacing * 0.6];
        if (!pointInPoly(p, a.pts) || footprints.some((f) => pointInPoly(p, f)) || onWay(p)) continue;
        trees.push([p[0], p[1], r]);
        if (trees.length >= C.treeMaxCount) break;
      }
    }
  }
  // street trees: along every block's curb, just inside it, clear of the corners and the plaza
  const T = CONFIG.streetTrees;
  const street = [];
  for (const bl of city.blocks || []) {
    if (bl.open) continue;
    const pts = bl.curb;
    const s = signedArea(pts) > 0 ? 1 : -1;
    for (let i = 0; i < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 2 * T.cornerClear + 1) continue;
      const nx = (-(z1 - z0) / len) * s, nz = ((x1 - x0) / len) * s;
      const n = Math.floor((len - 2 * T.cornerClear) / T.spacing) + 1;
      const step = n > 1 ? (len - 2 * T.cornerClear) / (n - 1) : 0;
      for (let k = 0; k < n; k++) {
        const t = (T.cornerClear + k * step) / len;
        const p = [x0 + (x1 - x0) * t + nx * T.fromCurb, z0 + (z1 - z0) * t + nz * T.fromCurb];
        if (city.plaza && pointInPoly(p, city.plaza.pts)) continue;
        street.push([p[0], p[1], hash01(`${p[0].toFixed(1)}s${p[1].toFixed(1)}`)]);
      }
    }
  }
  colliders.trees.push(...street.map(([x, z]) => [x, z]), ...trees.map(([x, z]) => [x, z]));
  if (street.length) {
    const mesh = new THREE.InstancedMesh(treeGeometry(), material, street.length);
    const [r0, r1] = T.radius, [h0, h1] = T.height;
    street.forEach(([x, z, r], i) => {
      const rad = r0 + (r1 - r0) * r, h = h0 + (h1 - h0) * hash01(`${r}t`);
      m.makeRotationY(r * Math.PI * 2).scale(new THREE.Vector3(rad, h, rad)).setPosition(x, CONFIG.ground.layers.slab, z);
      mesh.setMatrixAt(i, m);
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  if (trees.length) {
    const mesh = new THREE.InstancedMesh(treeGeometry(), material, trees.length);
    const [r0, r1] = C.treeRadius, [h0, h1] = C.treeHeight;
    trees.forEach(([x, z, r], i) => {
      const rad = r0 + (r1 - r0) * r, h = h0 + (h1 - h0) * hash01(`${r}h`);
      m.makeRotationY(r * Math.PI * 2).scale(new THREE.Vector3(rad, h, rad)).setPosition(x, 0, z);
      mesh.setMatrixAt(i, m);
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return { group, colliders };
}
