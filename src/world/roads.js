// Streets, sidewalks, pedestrian paving, plaza, grass areas and fountains.
// Flat layers stacked a few cm apart, each with its own polygonOffset so they never z-fight.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, centroid } from './builder.js';

const NO_SIDEWALK = new Set(['service']);

function layerMaterial(step) {
  return new THREE.MeshLambertMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -step,
    polygonOffsetUnits: -step * 4,
  });
}

// Polyline ribbon: one quad per segment plus a disc at every vertex to fill joints and caps.
function ribbon(b, pts, halfWidth, y, col) {
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) continue;
    const nx = (-dz / len) * halfWidth, nz = (dx / len) * halfWidth;
    b.quad(
      new THREE.Vector3(x0 + nx, y, z0 + nz), new THREE.Vector3(x1 + nx, y, z1 + nz),
      new THREE.Vector3(x1 - nx, y, z1 - nz), new THREE.Vector3(x0 - nx, y, z0 - nz),
      col, up,
    );
  }
  const n = CONFIG.ground.jointSides;
  for (const [x, z] of pts) {
    const c = new THREE.Vector3(x, y, z);
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      b.tri(
        c,
        new THREE.Vector3(x + Math.cos(a0) * halfWidth, y, z + Math.sin(a0) * halfWidth),
        new THREE.Vector3(x + Math.cos(a1) * halfWidth, y, z + Math.sin(a1) * halfWidth),
        col, up,
      );
    }
  }
}

function isCobble(street) {
  const s = street.surface;
  if (s === 'cobblestone' || s === 'sett') return true;
  if (s === 'asphalt' || s === 'concrete') return false;
  return street.pts.some(([x, z]) => Math.hypot(x, z) < CONFIG.ground.cobbleRadius);
}

export function buildRoads(city) {
  const P = CONFIG.palette;
  const L = CONFIG.ground.layers;
  const sidewalkW = city.meta.sidewalk;
  const group = new THREE.Group();
  group.name = 'roads';

  const sidewalks = new GeoBuilder();
  const roads = new GeoBuilder();
  const paths = new GeoBuilder();
  const plaza = new GeoBuilder();
  const grass = new GeoBuilder();
  const solids = new GeoBuilder({ baseShade: true });

  const cAsphalt = color(P.asphalt), cCobble = color(P.cobble);
  const cSidewalk = color(P.sidewalk), cPlaza = color(P.plaza), cGrass = color(P.grass);

  for (const s of city.streets) {
    const hw = s.w / 2;
    if (!NO_SIDEWALK.has(s.kind)) ribbon(sidewalks, s.pts, hw + sidewalkW, L.sidewalk, cSidewalk);
    ribbon(roads, s.pts, hw, L.road, isCobble(s) ? cCobble : cAsphalt);
  }

  for (const p of city.paths) {
    const col = p.kind === 'pedestrian' ? cPlaza : cSidewalk;
    ribbon(paths, p.pts, p.w / 2, L.path, col);
  }

  if (city.plaza) plaza.polygon(city.plaza.pts, L.plaza, cPlaza);

  const F = CONFIG.fountain;
  for (const a of city.areas) {
    if (a.kind === 'grass') grass.polygon(a.pts, L.grass, cGrass);
    else if (a.kind === 'plaza' || a.kind === 'paving') plaza.polygon(a.pts, L.plaza, cPlaza);
    else if (a.kind === 'fountain') {
      solids.prism(a.pts, 0, F.rimHeight, color(P.stone));
      const [cx, cz] = centroid(a.pts);
      const inner = a.pts.map(([x, z]) => [cx + (x - cx) * F.waterInset, cz + (z - cz) * F.waterInset]);
      solids.polygon(inner, F.rimHeight + 0.01, color(P.water));
    }
  }

  // ground plane under everything
  const [minX, minZ, maxX, maxZ] = city.meta.box;
  const m = CONFIG.ground.margin;
  const ground = new GeoBuilder();
  ground.polygon([[minX - m, minZ - m], [maxX + m, minZ - m], [maxX + m, maxZ + m], [minX - m, maxZ + m]], 0, cGrass);

  const flat = new THREE.MeshLambertMaterial({ vertexColors: true });
  group.add(ground.mesh(flat));
  group.add(grass.mesh(layerMaterial(1)));
  group.add(sidewalks.mesh(layerMaterial(2)));
  group.add(plaza.mesh(layerMaterial(3)));
  group.add(roads.mesh(layerMaterial(4)));
  group.add(paths.mesh(layerMaterial(5)));
  if (solids.triangleCount) group.add(solids.mesh(flat));
  return group;
}
