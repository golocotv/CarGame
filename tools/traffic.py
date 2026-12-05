"""Navigation graphs for NPCs, written into city.json by osm_to_city.py.

road_graph(): intersections + street edges for vehicles. Every edge says which directions can be driven
  ("f" = along pts, "b" = against, "fb" = both). Only lanes in the largest strongly connected part of the
  lane graph are kept (no U-turns), so a car can always keep driving and never reaches a dead end.
walk_graph(): sidewalk rings around every block (inset from the curb) plus street crossings at corners and
  the plaza paths. The game drops nodes/edges that hit solid shapes (it knows the monument, fountains...).
"""
import math

import blocks as B

DRIVE_KINDS = {"primary", "secondary", "tertiary", "residential", "living_street", "unclassified"}
NET_RADIUS = 650  # m: NPC road network (the town is 500 m; a ring beyond it keeps one-way streets connected)
WALK_INSET = 2.0  # m in from the curb: sidewalk walking line (street trees sit at 1.1 m)
CROSS_MIN, CROSS_MAX = 5.0, 22.0  # crossing length range (m)
CROSS_DIAG = 1.25  # reject crossings longer than this × the vertex's shortest one (no diagonal crossings)
PATH_LINK = 8.0  # m: link plaza path ends to the nearest sidewalk node within this
WALK_STEP = 8.0  # m: sidewalk lines are subdivided so each point can dodge buildings on its own
WALK_PULL = [0.0, 0.4, 0.8, 1.2, 1.5]  # m toward the curb to try when a building sticks out
WALK_CLEAR = 0.45  # m: keep the walking line this far from building walls


def _r(v):
    return round(v, 1)


# ------------------------------------------------------------------ roads
def road_graph(ways, P, nodes_ll, widths):
    drive = []
    for wid, (t, ids) in ways.items():
        if t.get("highway") in DRIVE_KINDS and t.get("area") != "yes":
            ids = [i for i in ids if i in nodes_ll]
            if len(ids) >= 2:
                drive.append((wid, t, ids))
    use = {}
    for _, _, ids in drive:
        for i in ids:
            use[i] = use.get(i, 0) + 1
        use[ids[0]] = use.get(ids[0], 0) + 1  # ends are always nodes
        use[ids[-1]] = use.get(ids[-1], 0) + 1

    def inside(i):
        x, z = P(i)
        return math.hypot(x, z) <= NET_RADIUS

    edges = []  # (a_id, b_id, [ids], w, fwd, bwd)
    for wid, t, ids in drive:
        w = float(t["width"]) if t.get("width", "").replace(".", "", 1).isdigit() else None
        w = w or widths[t["highway"]]  # same widths as the drawn streets
        ow = t.get("oneway")
        if t.get("junction") == "roundabout" and ow is None:
            ow = "yes"
        fwd, bwd = ow != "-1", ow not in ("yes", "1", "true")
        start = 0
        for k in range(1, len(ids)):
            if use[ids[k]] >= 2 or k == len(ids) - 1:
                seg = ids[start:k + 1]
                if all(inside(i) for i in seg) and seg[0] != seg[-1]:
                    edges.append((seg[0], seg[-1], seg, w, fwd, bwd, t["highway"]))
                start = k

    # lanes = (edge index, +1 along / -1 against); transitions: end node -> any lane leaving it, no U-turn
    lanes = []
    for ei, (a, b, seg, w, fwd, bwd, _) in enumerate(edges):
        if fwd:
            lanes.append((ei, 1))
        if bwd:
            lanes.append((ei, -1))
    leaving = {}
    for li, (ei, d) in enumerate(lanes):
        a, b = edges[ei][0], edges[ei][1]
        leaving.setdefault(a if d > 0 else b, []).append(li)

    def succ(li):
        ei, d = lanes[li]
        end = edges[ei][1] if d > 0 else edges[ei][0]
        return [lj for lj in leaving.get(end, []) if lanes[lj][0] != ei]

    comp = _largest_scc(len(lanes), succ)
    keep = {}
    for li in comp:
        ei, d = lanes[li]
        keep.setdefault(ei, set()).add(d)

    node_index, out_nodes, out_edges = {}, [], []

    def nid(i):
        if i not in node_index:
            node_index[i] = len(out_nodes)
            x, z = P(i)
            out_nodes.append([_r(x), _r(z)])
        return node_index[i]

    for ei, dirs in sorted(keep.items()):
        a, b, seg, w, _, _, kind = edges[ei]
        out_edges.append({
            "a": nid(a), "b": nid(b), "w": w, "k": kind,
            "dir": ("f" if 1 in dirs else "") + ("b" if -1 in dirs else ""),
            "pts": [[_r(c) for c in P(i)] for i in seg],
        })
    return {"nodes": out_nodes, "edges": out_edges}, len(lanes), len(comp)


def _largest_scc(n, succ):
    """Tarjan, iterative. Returns the biggest strongly connected component (list of vertices)."""
    index, low, on, stack, best = {}, {}, set(), [], []
    counter = 0
    for root in range(n):
        if root in index:
            continue
        work = [(root, iter(succ(root)))]
        index[root] = low[root] = counter
        counter += 1
        stack.append(root)
        on.add(root)
        while work:
            v, it = work[-1]
            advanced = False
            for w in it:
                if w not in index:
                    index[w] = low[w] = counter
                    counter += 1
                    stack.append(w)
                    on.add(w)
                    work.append((w, iter(succ(w))))
                    advanced = True
                    break
                if w in on:
                    low[v] = min(low[v], index[w])
            if advanced:
                continue
            work.pop()
            if work:
                low[work[-1][0]] = min(low[work[-1][0]], low[v])
            if low[v] == index[v]:
                comp = []
                while True:
                    w = stack.pop()
                    on.discard(w)
                    comp.append(w)
                    if w == v:
                        break
                if len(comp) > len(best):
                    best = comp
    return best


# ------------------------------------------------------------------ sidewalks
def _seg_cross(p, q, a, b):
    """Proper intersection of segments pq and ab."""
    def orient(u, v, w):
        return (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    d1, d2 = orient(a, b, p), orient(a, b, q)
    d3, d4 = orient(p, q, a), orient(p, q, b)
    return d1 * d2 < 0 and d3 * d4 < 0


def _hits_ring(p, q, ring):
    return any(_seg_cross(p, q, ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring)))


class _Solids:
    """Building footprints in a grid, for 'is this spot clear?' tests."""
    CELL = 20.0

    def __init__(self, polys):
        self.grid = {}
        for poly in polys:
            xs, zs = [p[0] for p in poly], [p[1] for p in poly]
            bb = (min(xs), min(zs), max(xs), max(zs))
            for gx in range(int(bb[0] // self.CELL), int(bb[2] // self.CELL) + 1):
                for gz in range(int(bb[1] // self.CELL), int(bb[3] // self.CELL) + 1):
                    self.grid.setdefault((gx, gz), []).append((poly, bb))

    def clear(self, p, margin):
        for poly, bb in self.grid.get((int(p[0] // self.CELL), int(p[1] // self.CELL)), ()):
            if p[0] < bb[0] - margin or p[0] > bb[2] + margin or p[1] < bb[1] - margin or p[1] > bb[3] + margin:
                continue
            if B.point_in_poly(p, poly):
                return False
            if any(B.seg_dist(p, poly[i], poly[(i + 1) % len(poly)]) < margin for i in range(len(poly))):
                return False
        return True

    def segment_clear(self, a, b, margin):
        n = max(1, int(math.dist(a, b) / 0.5))
        return all(self.clear((a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n), margin) for k in range(n + 1))


def _walk_ring(curb, solids):
    """Walking line around one block: inset WALK_INSET from the curb, subdivided, each point pulled
    toward the curb where a building sticks out past the property line. Returns (points, corner flags)."""
    ring = B.inset(curb, [WALK_INSET] * len(curb))
    if not ring or len(ring) < 3:
        return None, None
    n = len(ring)
    pts, corner, outward = [], [], []
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        e = B.unit(B.sub(b, a))
        out_e = B.mul(B.inward(e), -1)
        prev_e = B.unit(B.sub(a, ring[i - 1]))
        out_v = B.unit(B.add(out_e, B.mul(B.inward(prev_e), -1)))
        pts.append(a); corner.append(True); outward.append(out_v)
        m = max(1, math.ceil(math.dist(a, b) / WALK_STEP))
        for k in range(1, m):
            pts.append(B.add(a, B.mul(B.sub(b, a), k / m))); corner.append(False); outward.append(out_e)
    # pull points out until clear (and the segment from the previous point too)
    placed = []
    for i, p in enumerate(pts):
        q = p
        for d in WALK_PULL:
            q = B.add(p, B.mul(outward[i], d))
            if solids.clear(q, WALK_CLEAR) and (not placed or solids.segment_clear(placed[-1], q, WALK_CLEAR * 0.8)):
                break
        placed.append(q)
    return placed, corner


def walk_graph(blocks_out, paths, plaza, solids_polys):
    solids = _Solids(solids_polys)
    nodes, edges = [], set()
    rings = []  # per block: (corner node ids, curb, lot)
    for bl in blocks_out:
        curb = [tuple(p) for p in bl["curb"]]
        if math.hypot(sum(p[0] for p in curb) / len(curb), sum(p[1] for p in curb) / len(curb)) > NET_RADIUS:
            continue
        ring, corner = _walk_ring(curb, solids)
        if not ring:
            continue
        ids = []
        for p in ring:
            ids.append(len(nodes))
            nodes.append((p[0], p[1]))
        for k in range(len(ids)):
            edges.add((min(ids[k], ids[(k + 1) % len(ids)]), max(ids[k], ids[(k + 1) % len(ids)]), 0))
        corners = [v for v, c in zip(ids, corner) if c]
        rings.append((corners, curb, [tuple(p) for p in bl["lot"]]))

    # street crossings between neighboring blocks, from ring corners
    for bi, (ids, curb, lot) in enumerate(rings):
        for v in ids:
            p = nodes[v]
            cands = []
            for bj, (ids2, curb2, _) in enumerate(rings):
                if bj == bi:
                    continue
                u = min(ids2, key=lambda k: (nodes[k][0] - p[0]) ** 2 + (nodes[k][1] - p[1]) ** 2)
                d = math.dist(p, nodes[u])
                if CROSS_MIN <= d <= CROSS_MAX:
                    cands.append((d, u, bj))
            if not cands:
                continue
            shortest = min(c[0] for c in cands)
            for d, u, bj in cands:
                if d > shortest * CROSS_DIAG:
                    continue
                q = nodes[u]
                if any(_hits_ring(p, q, r[2]) for r in rings):  # through a building line
                    continue
                if any(_hits_ring(p, q, r[1]) for k, r in enumerate(rings) if k not in (bi, bj)):
                    continue
                edges.add((min(v, u), max(v, u), 1))

    # plaza paths: polylines, linked to the sidewalk ring at their ends
    ring_nodes = len(nodes)
    key = {}

    def pnode(pt):
        k = (round(pt[0], 1), round(pt[1], 1))
        if k not in key:
            key[k] = len(nodes)
            nodes.append(k)
        return key[k]

    ends = []
    for pa in paths:
        pts = pa["pts"]
        if not plaza or not any(B.point_in_poly(tuple(p), [tuple(q) for q in plaza["pts"]]) for p in pts):
            continue
        ids = [pnode(p) for p in pts]
        for a, b in zip(ids, ids[1:]):
            if a != b:
                edges.add((min(a, b), max(a, b), 0))
        ends += [ids[0], ids[-1]]
    for e in ends:
        p = nodes[e]
        best = min(range(ring_nodes), key=lambda k: math.dist(p, nodes[k]), default=None)
        if best is not None and 0 < math.dist(p, nodes[best]) <= PATH_LINK:
            edges.add((min(e, best), max(e, best), 0))

    return {
        "nodes": [[_r(x), _r(z)] for x, z in nodes],
        "edges": [list(e) for e in sorted(edges)],
    }
