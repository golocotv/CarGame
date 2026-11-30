// 2D collision on the XZ plane: polygons (footprints) and circles (trunks, posts) in a uniform grid.
// - move(): circle movement with sub-steps and push-out, so the mover slides along walls.
// - raycast(): first hit of a 3D segment against the shapes' vertical extents (camera pull-in).
// - groundAt(): walking surface height (curb slabs, plaza, recova floor).
// No Three.js dependency, so it can be tested in Node.

export class CollisionWorld {
  constructor(cellSize = 16, iterations = 3) {
    this.cell = cellSize;
    this.iterations = iterations;
    this.grid = new Map(); // "gx,gz" -> shapes
    this.groundGrid = new Map(); // "gx,gz" -> ground patches
    this.stamp = 0;
    this.bounds = null; // [minX, minZ, maxX, maxZ]
  }

  // y0..y1 is the vertical extent (used by raycast). solid=false: doesn't block people;
  // carSolid (defaults to solid) decides whether it blocks vehicles.
  addPolygon(pts, { y0 = 0, y1 = Infinity, solid = true, carSolid = solid } = {}) {
    if (pts.length < 3) return;
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const shape = { type: 'poly', pts, y0, y1, solid, carSolid, bb: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], mark: 0 };
    this._insert(this.grid, shape);
  }

  addCircle(x, z, r, { y0 = 0, y1 = Infinity, solid = true, carSolid = solid } = {}) {
    const shape = { type: 'circle', x, z, r, y0, y1, solid, carSolid, bb: [x - r, z - r, x + r, z + r], mark: 0 };
    this._insert(this.grid, shape);
  }

  addGround(pts, y) {
    if (pts.length < 3) return;
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    this._insert(this.groundGrid, { pts, y, bb: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] });
  }

  setBounds(minX, minZ, maxX, maxZ) {
    this.bounds = [minX, minZ, maxX, maxZ];
  }

  _insert(grid, s) {
    const c = this.cell;
    for (let gx = Math.floor(s.bb[0] / c); gx <= Math.floor(s.bb[2] / c); gx++) {
      for (let gz = Math.floor(s.bb[1] / c); gz <= Math.floor(s.bb[3] / c); gz++) {
        const k = `${gx},${gz}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(s);
      }
    }
  }

  _query(minX, minZ, maxX, maxZ) {
    const c = this.cell;
    const out = [];
    this.stamp++;
    for (let gx = Math.floor(minX / c); gx <= Math.floor(maxX / c); gx++) {
      for (let gz = Math.floor(minZ / c); gz <= Math.floor(maxZ / c); gz++) {
        const list = this.grid.get(`${gx},${gz}`);
        if (!list) continue;
        for (const s of list) {
          if (s.mark === this.stamp) continue;
          s.mark = this.stamp;
          if (s.bb[0] <= maxX && s.bb[2] >= minX && s.bb[1] <= maxZ && s.bb[3] >= minZ) out.push(s);
        }
      }
    }
    return out;
  }

  // Move a circle by (dx, dz) and resolve overlaps. Mutates and returns pos {x, z}.
  move(pos, dx, dz, r, forCar = false) {
    const len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / (r * 0.5)));
    for (let i = 0; i < steps; i++) {
      pos.x += dx / steps;
      pos.z += dz / steps;
      this.resolve(pos, r, forCar);
    }
    return pos;
  }

  resolve(pos, r, forCar = false) {
    for (let it = 0; it < this.iterations; it++) {
      let moved = false;
      for (const s of this._query(pos.x - r, pos.z - r, pos.x + r, pos.z + r)) {
        if (!(forCar ? s.carSolid : s.solid)) continue;
        if (s.type === 'circle' ? pushCircle(pos, r, s) : pushPoly(pos, r, s.pts)) moved = true;
      }
      if (!moved) break;
    }
    if (this.bounds) {
      const [a, b, c, d] = this.bounds;
      pos.x = Math.min(Math.max(pos.x, a), c);
      pos.z = Math.min(Math.max(pos.z, b), d);
    }
    return pos;
  }

  // Does a circle at (x, z) overlap any solid shape?
  blocked(x, z, r, forCar = false) {
    for (const s of this._query(x - r, z - r, x + r, z + r)) {
      if (!(forCar ? s.carSolid : s.solid)) continue;
      if (s.type === 'circle') {
        if (Math.hypot(x - s.x, z - s.z) < s.r + r) return true;
      } else if (pointInPoly(x, z, s.pts) || closestOnPoly(x, z, s.pts).d < r) return true;
    }
    return false;
  }

  // Fraction t in [0, 1] of the first hit along the segment a -> b (3D points {x, y, z}); 1 = clear.
  raycast(a, b) {
    let best = 1;
    const ex = b.x - a.x, ez = b.z - a.z;
    for (const s of this._query(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z))) {
      if (s.type !== 'poly') continue;
      const p = s.pts;
      for (let i = 0; i < p.length; i++) {
        const [x0, z0] = p[(i + p.length - 1) % p.length];
        const [x1, z1] = p[i];
        const t = segIntersect(a.x, a.z, ex, ez, x0, z0, x1 - x0, z1 - z0);
        if (t === null || t >= best) continue;
        const y = a.y + (b.y - a.y) * t;
        if (y >= s.y0 && y <= s.y1) best = t;
      }
    }
    return best;
  }

  groundAt(x, z, fallback = 0) {
    const list = this.groundGrid.get(`${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`);
    let y = fallback;
    if (!list) return y;
    for (const g of list) {
      if (g.y > y && x >= g.bb[0] && x <= g.bb[2] && z >= g.bb[1] && z <= g.bb[3] && pointInPoly(x, z, g.pts)) y = g.y;
    }
    return y;
  }
}

// --------------------------------------------------------------- helpers
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function closestOnPoly(x, z, poly) {
  let best = { d: Infinity, qx: 0, qz: 0, nx: 0, nz: 0 };
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const ex = bx - ax, ez = bz - az;
    const L2 = ex * ex + ez * ez;
    const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2));
    const qx = ax + ex * t, qz = az + ez * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best.d) {
      const L = Math.sqrt(L2) || 1;
      best = { d, qx, qz, nx: -ez / L, nz: ex / L };
    }
  }
  return best;
}

function pushPoly(pos, r, poly) {
  const inside = pointInPoly(pos.x, pos.z, poly);
  const c = closestOnPoly(pos.x, pos.z, poly);
  if (!inside && c.d >= r) return false;
  let ux, uz; // unit vector from the boundary point toward the outside
  if (c.d > 1e-6) {
    ux = (pos.x - c.qx) / c.d;
    uz = (pos.z - c.qz) / c.d;
    if (inside) { ux = -ux; uz = -uz; }
  } else {
    // exactly on the edge: use the edge normal, pointing away from the polygon
    ux = c.nx; uz = c.nz;
    if (pointInPoly(c.qx + ux * 0.01, c.qz + uz * 0.01, poly)) { ux = -ux; uz = -uz; }
  }
  pos.x = c.qx + ux * (r + 1e-3);
  pos.z = c.qz + uz * (r + 1e-3);
  return true;
}

export function pushCircle(pos, r, s) {
  const dx = pos.x - s.x, dz = pos.z - s.z;
  const d = Math.hypot(dx, dz);
  const min = r + s.r;
  if (d >= min) return false;
  const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
  pos.x = s.x + ux * (min + 1e-3);
  pos.z = s.z + uz * (min + 1e-3);
  return true;
}

// Segment p + t*e (t in [0,1]) against segment q + u*f (u in [0,1]); returns t or null.
function segIntersect(px, pz, ex, ez, qx, qz, fx, fz) {
  const den = ex * fz - ez * fx;
  if (Math.abs(den) < 1e-12) return null;
  const wx = qx - px, wz = qz - pz;
  const t = (wx * fz - wz * fx) / den;
  const u = (wx * ez - wz * ex) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
