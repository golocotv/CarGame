// Navigation graphs built from city.json: lanes for vehicles (roads) and sidewalks for people (walk).
import { CONFIG } from '../config.js';

// ------------------------------------------------------------------ polyline helpers
export function polyLength(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return cum;
}

// point and direction at distance s along pts (cum from polyLength); clamps to the ends
export function sampleAt(pts, cum, s, out) {
  const n = pts.length;
  if (s <= 0) { segPoint(pts, 0, 0, out); return out; }
  if (s >= cum[n - 1]) { segPoint(pts, n - 2, 1, out); return out; }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
  const L = cum[hi] - cum[lo];
  segPoint(pts, lo, L > 1e-9 ? (s - cum[lo]) / L : 0, out);
  return out;
}

function segPoint(pts, i, t, out) {
  const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
  out.x = ax + dx * t; out.z = az + dz * t; out.dx = dx / l; out.dz = dz / l;
}

// offset a polyline to the right (driving direction) by d; mitered, limited at sharp corners
function offsetRight(pts, d) {
  if (!d) return pts.map((p) => [p[0], p[1]]);
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(i - 1, 0)], b = pts[i], c = pts[Math.min(i + 1, n - 1)];
    let n1 = rightNormal(a, b), n2 = rightNormal(b, c);
    if (i === 0) n1 = n2;
    if (i === n - 1) n2 = n1;
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const k = Math.min(1 / Math.max(mx * n1[0] + mz * n1[1], 0.5), 2);
    out.push([b[0] + mx * d * k, b[1] + mz * d * k]);
  }
  return out;
}

// right of travel direction: +X east, -Z north; forward (dx, dz) -> right (-dz, dx)
function rightNormal(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  return [-dz / l, dx / l];
}

function trimPolyline(pts, cum, s0, s1) {
  const out = [];
  const p = {};
  sampleAt(pts, cum, s0, p); out.push([p.x, p.z]);
  for (let i = 1; i < pts.length - 1; i++) if (cum[i] > s0 && cum[i] < s1) out.push([pts[i][0], pts[i][1]]);
  sampleAt(pts, cum, s1, p); out.push([p.x, p.z]);
  return out;
}

// ------------------------------------------------------------------ roads
export class RoadNet {
  constructor(data) {
    this.nodes = data.nodes.map(([x, z]) => ({ x, z, edges: new Set(), halfW: 0, out: [], lock: null, queue: [] }));
    this.time = 0; // advanced by the NPC manager; used to drop stale crossing requests
    this.lanes = [];
    data.edges.forEach((e, ei) => {
      const A = this.nodes[e.a], B = this.nodes[e.b];
      A.edges.add(ei); B.edges.add(ei);
      A.halfW = Math.max(A.halfW, e.w / 2); B.halfW = Math.max(B.halfW, e.w / 2);
      const oneway = e.dir.length === 1;
      const main = CONFIG.npc.mainStreetKinds.includes(e.k);
      if (e.dir.includes('f')) this.lanes.push({ edge: ei, from: e.a, to: e.b, pts: e.pts, w: e.w, oneway, main });
      if (e.dir.includes('b')) this.lanes.push({ edge: ei, from: e.b, to: e.a, pts: [...e.pts].reverse(), w: e.w, oneway, main });
    });
    for (const n of this.nodes) n.deg = n.edges.size;
    this.lanes.forEach((l, i) => {
      l.id = i;
      l.cum = polyLength(l.pts);
      l.len = l.cum[l.cum.length - 1];
      this.nodes[l.from].out.push(l);
    });
    for (const l of this.lanes) l.next = this.nodes[l.to].out.filter((m) => m.edge !== l.edge);
    this.totalLength = this.lanes.reduce((s, l) => s + l.len, 0);
  }

  // Crossing reservation, first come first served: when the crossing frees up, the vehicle that has been
  // asking longest gets it (otherwise a steady stream from one side starves the other side of a merge).
  tryLock(nodeIndex, v) {
    const n = this.nodes[nodeIndex], now = this.time;
    n.queue = n.queue.filter((q) => q.v.active && now - q.seen < 0.3 && q.v !== n.lock);
    let mine = n.queue.find((q) => q.v === v);
    if (!mine) n.queue.push(mine = { v, since: now, seen: now });
    mine.seen = now;
    const free = !n.lock || !n.lock.active || n.lock === v;
    if (!free || n.queue[0] !== mine) return n.lock === v;
    n.queue.shift();
    n.lock = v;
    return true;
  }

  // where a turn starts/ends: before the crossing street's curb at real crossings, short at bends
  trim(nodeIndex) {
    const n = this.nodes[nodeIndex];
    return n.deg >= 3 ? n.halfW + CONFIG.npc.cornerTrim : 1.5;
  }

  // lateral offset of a vehicle kind on a lane (m right of the center line)
  offset(lane, K) {
    const N = CONFIG.npc;
    const base = lane.oneway ? N.oneWayRight : lane.w * N.laneRightFrac;
    return Math.max(0, Math.min(base + K.laneShift, lane.w / 2 - N.curbClear - K.width / 2));
  }

  // drivable polyline of a lane for a vehicle kind: offset to the right and trimmed at both ends
  lanePath(lane, K) {
    const off = offsetRight(lane.pts, this.offset(lane, K));
    const cum = polyLength(off), L = cum[cum.length - 1];
    const t0 = Math.min(this.trim(lane.from), L * 0.4), t1 = Math.min(this.trim(lane.to), L * 0.4);
    const pts = trimPolyline(off, cum, t0, L - t1);
    return pts;
  }

  // curve from the end of one lane path to the start of the next (quadratic Bézier)
  connector(a, b) {
    const p0 = a[a.length - 1], q = a[a.length - 2];
    const p2 = b[0], r = b[1];
    const d0 = norm(p0[0] - q[0], p0[1] - q[1]), d2 = norm(r[0] - p2[0], r[1] - p2[1]);
    let c = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
    const den = d0[0] * d2[1] - d0[1] * d2[0];
    if (Math.abs(den) > 0.05) { // intersect the two travel lines
      const wx = p2[0] - p0[0], wz = p2[1] - p0[1];
      const t = (wx * d2[1] - wz * d2[0]) / den; // along the incoming direction
      const u = (d0[0] * wz - d0[1] * wx) / den; // back along the outgoing direction
      const gap = Math.hypot(wx, wz);
      if (t > 0 && u > 0 && t < gap * 1.5 && u < gap * 1.5) c = [p0[0] + d0[0] * t, p0[1] + d0[1] * t];
    }
    const pts = [];
    const N = 8;
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      pts.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]]);
    }
    const angle = Math.abs(Math.atan2(d0[0] * d2[1] - d0[1] * d2[0], d0[0] * d2[0] + d0[1] * d2[1]));
    return { pts, angle };
  }
}

function norm(x, z) {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}

// ------------------------------------------------------------------ sidewalks
// Nodes/edges from city.json, minus whatever runs into solid shapes and tiny disconnected bits.
export class WalkNet {
  constructor(data, world) {
    const r = CONFIG.npc.people.radius;
    const okNode = data.nodes.map(([x, z]) => !world.blocked(x, z, r));
    const adj = data.nodes.map(() => []);
    for (const [a, b, crossing] of data.edges) {
      if (!okNode[a] || !okNode[b]) continue;
      if (!clearSegment(world, data.nodes[a], data.nodes[b], r)) continue;
      const [ax, az] = data.nodes[a], [bx, bz] = data.nodes[b];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.3) continue;
      const e = { a, b, len, crossing: !!crossing };
      adj[a].push(e); adj[b].push(e);
    }
    // connected parts: keep every part big enough to walk around in (tiny islands go)
    const comp = new Array(adj.length).fill(-1), sizes = [];
    for (let i = 0; i < adj.length; i++) {
      if (comp[i] >= 0 || !adj[i].length) continue;
      const c = sizes.length, stack = [i];
      comp[i] = c;
      let size = 0;
      while (stack.length) {
        const v = stack.pop();
        size++;
        for (const e of adj[v]) {
          const w = e.a === v ? e.b : e.a;
          if (comp[w] < 0) { comp[w] = c; stack.push(w); }
        }
      }
      sizes.push(size);
    }
    const keep = (i) => comp[i] >= 0 && sizes[comp[i]] >= CONFIG.npc.people.minNetworkNodes;
    this.nodes = data.nodes.map(([x, z]) => ({ x, z }));
    this.adj = adj.map((list, i) => (keep(i) ? list : []));
    this.edges = [];
    const seen = new Set();
    for (const list of this.adj) for (const e of list) if (!seen.has(e)) { seen.add(e); this.edges.push(e); }
    this.sidewalkEdges = this.edges.filter((e) => !e.crossing);
    this.totalLength = this.sidewalkEdges.reduce((s, e) => s + e.len, 0);
  }
}

// a solid run longer than ~1.5 m means a wall (trunks and posts are fine: people walk around them)
function clearSegment(world, [ax, az], [bx, bz], r) {
  const len = Math.hypot(bx - ax, bz - az), step = 0.4;
  const n = Math.max(1, Math.ceil(len / step));
  let run = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (world.blocked(ax + (bx - ax) * t, az + (bz - az) * t, r)) { if (++run >= 4) return false; } else run = 0;
  }
  return true;
}
