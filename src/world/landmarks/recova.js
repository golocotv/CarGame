// Recovas: two-story arcades on the OSM `covered=building_arcade` footprints.
// Ground floor: arched walls along every edge. Upper floor: whitewashed walls with green shutters.
import * as THREE from 'three';
import { CONFIG } from '../../config.js';
import { GeoBuilder, color, signedArea, frameMatrix } from '../builder.js';

// Arcade wall outline (no holes): piers and spandrel with semicircular openings cut from the bottom edge.
function arcadeShape(len, R) {
  const n = Math.max(1, Math.round(len / R.archBay));
  const bay = len / n;
  const maxOpen = 2 * (R.arcadeHeight - 0.4 - R.springHeight);
  const ow = Math.min(bay - R.pierWidth, maxOpen);
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * bay;
    s.lineTo(cx - ow / 2, 0);
    s.lineTo(cx - ow / 2, R.springHeight);
    s.absarc(cx, R.springHeight, ow / 2, Math.PI, 0, true);
    s.lineTo(cx + ow / 2, 0);
  }
  s.lineTo(len, 0);
  s.lineTo(len, R.arcadeHeight);
  s.lineTo(0, R.arcadeHeight);
  s.lineTo(0, 0);
  return { shape: s, n, bay };
}

export function buildRecovas(recovas) {
  const R = CONFIG.recova;
  const P = CONFIG.palette;
  const wall = color(P.calBlanco), trim = color(P.trim), shutter = color(P.shutterGreen);
  const floor = color(P.sidewalk);
  const b = new GeoBuilder({ baseShade: true });
  const piers = [];
  const v = new THREE.Vector3();

  for (const rv of recovas) {
    const pts = rv.pts;
    const ccw = signedArea(pts) > 0;

    b.polygon(pts, R.floorY, floor);
    b.polygon(pts, R.arcadeHeight, trim, false); // arcade ceiling
    b.walls(pts, R.arcadeHeight, R.upperHeight + R.parapet, wall);
    b.polygon(pts, R.upperHeight, color(P.roofFlat));

    for (let i = 0; i < pts.length; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[(i + 1) % pts.length];
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < R.minEdge) continue;
      const angle = THREE.MathUtils.radToDeg(Math.atan2(z1 - z0, x1 - x0));
      const F = frameMatrix(x0, z0, angle);

      const { shape, n, bay } = arcadeShape(len, R);
      for (let k = 0; k <= n; k++) {
        v.set(k * bay, 0, 0).applyMatrix4(F);
        piers.push([v.x, v.z]);
      }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: R.wallThickness, bevelEnabled: false, curveSegments: R.curveSegments });
      // shape X -> along edge, shape Y -> up, extrusion centered on the edge line
      b.geometry(geo, F.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -R.wallThickness / 2)), wall);
      geo.dispose();

      // cornice band between floors, and one shutter pair per bay on the outer face
      const out = ccw ? -1 : 1; // local Z sign of the outward side
      b.box(F, len / 2, R.arcadeHeight + 0.15, out * 0.1, len, 0.3, R.wallThickness + 0.2, trim);
      const [sw, sh] = R.shutterSize;
      const yWin = (R.arcadeHeight + R.upperHeight) / 2;
      for (let k = 0; k < n; k++) {
        b.box(F, (k + 0.5) * bay, yWin, out * 0.08, sw, sh, 0.12, shutter);
      }
    }
  }

  const mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = 'recovas';
  return { mesh, piers };
}
