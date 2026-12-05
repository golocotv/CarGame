// Streets, block slabs (sidewalks with real curbs and ochavas), plaza, grass, parking, fountains.
// Roadways sit at street level; each block is a slab raised to curb height whose edge is the curb.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, centroid, pointInPoly } from './builder.js';

// polygonOffset in depth units only (no slope factor), so layers never bleed through curbs at grazing angles.
function layerMaterial(units, factor = 0) {
  return new THREE.MeshLambertMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: factor,
    polygonOffsetUnits: units,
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
  const group = new THREE.Group();
  group.name = 'roads';

  // one builder per surface: overlapping surfaces of different colors must never share a depth layer
  const asphalt = new GeoBuilder(), cobble = new GeoBuilder();
  const slabs = new GeoBuilder();
  const patio = new GeoBuilder();
  const grass = new GeoBuilder(), paving = new GeoBuilder(), parking = new GeoBuilder();
  const paths = new GeoBuilder();
  const solids = new GeoBuilder({ baseShade: true });

  const cAsphalt = color(P.asphalt), cCobble = color(P.cobble);
  const cSidewalk = color(P.sidewalk), cPlaza = color(P.plaza), cGrass = color(P.grass);
  const cCurb = color(P.curb), cPatio = color(P.patio);

  // streets running through a park or inside a block (e.g. Parque Ameghino's inner streets) are drawn just
  // above its grass/slab, not under it
  const covers = [...city.areas.filter((a) => a.kind === 'grass').map((a) => a.pts), ...(city.blocks || []).map((b) => b.curb)];
  const inPark = (s) => s.pts.filter((p) => covers.some((poly) => pointInPoly(p, poly))).length * 2 >= s.pts.length;
  for (const s of city.streets) {
    const cob = isCobble(s);
    // raised streets go in the paths layer: its depth offset beats the grass/patio offset at grazing angles
    if (inPark(s)) ribbon(paths, s.pts, s.w / 2, L.overlay + CONFIG.ground.parkRoadLift, cob ? cCobble : cAsphalt);
    else ribbon(cob ? cobble : asphalt, s.pts, s.w / 2, L.road, cob ? cCobble : cAsphalt);
  }

  for (const bl of city.blocks || []) {
    slabs.walls(bl.curb, 0, L.slab, cCurb);
    slabs.polygon(bl.curb, L.slab, bl.open ? cPlaza : cSidewalk);
    if (!bl.open) patio.polygon(bl.lot, L.overlay, cPatio);
  }

  for (const p of city.paths) ribbon(paths, p.pts, p.w / 2, L.path, p.kind === 'pedestrian' ? cPlaza : cSidewalk);

  // area overlays are short prisms so they also look right where no slab is under them
  const raised = (b, pts, col) => {
    b.walls(pts, 0, L.overlay, col);
    b.polygon(pts, L.overlay + 0.005, col);
  };
  if (city.plaza) raised(paving, city.plaza.pts, cPlaza);
  const F = CONFIG.fountain;
  for (const a of city.areas) {
    if (a.kind === 'grass') raised(grass, a.pts, cGrass);
    else if (a.kind === 'plaza' || a.kind === 'paving') raised(paving, a.pts, cPlaza);
    else if (a.kind === 'parking' || a.kind === 'fuel') raised(parking, a.pts, cAsphalt);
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
  const D = CONFIG.ground.depthOrder;
  const add = (b, d) => { if (b.triangleCount) group.add(b.mesh(layerMaterial(d.units, d.factor))); };
  add(ground, D.ground);
  add(asphalt, D.asphalt);
  add(cobble, D.cobble);
  group.add(slabs.mesh(flat));
  add(patio, D.patio);
  add(grass, D.grass);
  add(paving, D.paving);
  add(parking, D.parking);
  add(paths, D.paths);
  if (solids.triangleCount) group.add(solids.mesh(flat));
  return group;
}
