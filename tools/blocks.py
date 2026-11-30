"""Block (manzana) and lot geometry for osm_to_city.py.

Blocks are the faces of the planar street graph. Each face is inset by per-street offsets
to get the curb line and the property line (línea municipal); corners get ochavas.
Lots are generated along the property line wherever OSM has no building.
All polygons are lists of (x, z) tuples, counter-clockwise = positive shoelace area.
"""
import math
from collections import Counter, defaultdict


# ------------------------------------------------------------------ basics
def area(pts):
    return sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(len(pts))) / 2


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1])


def add(a, b):
    return (a[0] + b[0], a[1] + b[1])


def mul(a, k):
    return (a[0] * k, a[1] * k)


def cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1]


def unit(a):
    n = math.hypot(*a)
    return (a[0] / n, a[1] / n) if n > 1e-9 else (0.0, 0.0)


def inward(e):
    """Inward normal of a CCW polygon edge with unit direction e."""
    return (-e[1], e[0])


def point_in_poly(p, poly):
    x, y = p
    inside = False
    for i in range(len(poly)):
        x0, y0 = poly[i - 1]
        x1, y1 = poly[i]
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            inside = not inside
    return inside


def seg_dist(p, a, b):
    ab = sub(b, a)
    L2 = dot(ab, ab)
    t = 0 if L2 == 0 else max(0, min(1, dot(sub(p, a), ab) / L2))
    return math.dist(p, add(a, mul(ab, t)))


def segs_cross(a, b, c, d):
    d1, d2 = cross(sub(b, a), sub(c, a)), cross(sub(b, a), sub(d, a))
    d3, d4 = cross(sub(d, c), sub(a, c)), cross(sub(d, c), sub(b, c))
    return (d1 > 0) != (d2 > 0) and (d3 > 0) != (d4 > 0)


def bbox(poly):
    xs = [p[0] for p in poly]
    zs = [p[1] for p in poly]
    return (min(xs), min(zs), max(xs), max(zs))


def bbox_hit(a, b, pad=0):
    return a[0] - pad <= b[2] and b[0] - pad <= a[2] and a[1] - pad <= b[3] and b[1] - pad <= a[3]


def overlaps(a, b, ba=None, bb=None):
    """True if two simple polygons overlap (touching edges don't count much: callers shrink first)."""
    if not bbox_hit(ba or bbox(a), bb or bbox(b)):
        return False
    for i in range(len(a)):
        for j in range(len(b)):
            if segs_cross(a[i - 1], a[i], b[j - 1], b[j]):
                return True
    return point_in_poly(a[0], b) or point_in_poly(b[0], a)


def shrink(poly, d):
    """Move vertices toward the centroid by d meters (cheap approximate inset for overlap tests)."""
    cx = sum(p[0] for p in poly) / len(poly)
    cz = sum(p[1] for p in poly) / len(poly)
    out = []
    for x, z in poly:
        v = (x - cx, z - cz)
        n = math.hypot(*v)
        k = max(n - d, n * 0.5) / n if n > 1e-9 else 1
        out.append((cx + v[0] * k, cz + v[1] * k))
    return out


def clip_half(poly, a, b):
    """Keep the part of poly to the left of the directed line a->b."""
    out = []
    d = sub(b, a)
    side = [cross(d, sub(p, a)) for p in poly]
    for i in range(len(poly)):
        p, q = poly[i - 1], poly[i]
        sp, sq = side[i - 1], side[i]
        if sq >= 0:
            if sp < 0:
                out.append(add(p, mul(sub(q, p), sp / (sp - sq))))
            out.append(q)
        elif sp >= 0:
            out.append(add(p, mul(sub(q, p), sp / (sp - sq))))
    return out


def min_width(pts):
    """Width of the minimum-area oriented bounding box."""
    best = None
    for i in range(len(pts)):
        e = unit(sub(pts[i], pts[i - 1]))
        if e == (0.0, 0.0):
            continue
        n = inward(e)
        us = [dot(p, e) for p in pts]
        vs = [dot(p, n) for p in pts]
        w, h = max(us) - min(us), max(vs) - min(vs)
        if best is None or w * h < best[0]:
            best = (w * h, min(w, h))
    return best[1] if best else 0


# ------------------------------------------------------------ street graph
def faces(edges):
    """edges: list of (u, v, pts, offsets). Returns bounded faces as (pts, per-edge offsets)."""
    # drop dangling edges (dead ends) until every node has degree >= 2
    edges = list(edges)
    while True:
        deg = Counter()
        for u, v, _, _ in edges:
            deg[u] += 1
            deg[v] += 1
        keep = [e for e in edges if deg[e[0]] > 1 and deg[e[1]] > 1]
        if len(keep) == len(edges):
            break
        edges = keep

    # half-edges: 2k = u->v, 2k+1 = v->u
    he = []
    for u, v, pts, off in edges:
        he.append((u, v, pts, off))
        he.append((v, u, pts[::-1], off))

    def angle(pts):
        for q in pts[1:]:
            if math.dist(q, pts[0]) > 0.05:
                return math.atan2(q[1] - pts[0][1], q[0] - pts[0][0])
        return 0.0

    out = defaultdict(list)
    for h, (u, v, pts, off) in enumerate(he):
        out[u].append((angle(pts), h))
    for u in out:
        out[u].sort()
    pos = {h: (u, i) for u, lst in out.items() for i, (_, h) in enumerate(lst)}

    def nxt(h):
        twin = h ^ 1
        u, i = pos[twin]
        lst = out[u]
        return lst[(i - 1) % len(lst)][1]

    seen = set()
    result = []
    for h0 in range(len(he)):
        if h0 in seen:
            continue
        cyc, h = [], h0
        while h not in seen:
            seen.add(h)
            cyc.append(h)
            h = nxt(h)
        if any((h ^ 1) in cyc for h in cyc):
            continue  # face with a bridge / spike: skip
        pts, offs = [], []
        for h in cyc:
            p = he[h][2]
            for k in range(len(p) - 1):
                pts.append(p[k])
                offs.append(he[h][3])
        if len(pts) >= 3 and area(pts) > 0:
            result.append(simplify(pts, offs))
    return result


def simplify(pts, offs, min_len=0.5, max_turn_deg=2.0):
    """Drop duplicate points and near-collinear vertices between edges with equal offsets."""
    changed = True
    while changed and len(pts) > 3:
        changed = False
        for i in range(len(pts)):
            a, b, c = pts[i - 1], pts[i], pts[(i + 1) % len(pts)]
            if math.dist(a, b) < min_len and offs[i - 1] == offs[i]:
                del pts[i], offs[i]
                changed = True
                break
            e1, e2 = unit(sub(b, a)), unit(sub(c, b))
            turn = math.degrees(math.asin(max(-1, min(1, cross(e1, e2)))))
            if abs(turn) < max_turn_deg and dot(e1, e2) > 0 and offs[i - 1] == offs[i]:
                del pts[i], offs[i]  # merge edge i-1 and i (vertex i removed; edge i-1 now reaches c)
                changed = True
                break
    return pts, offs


def inset(pts, ds, with_index=False):
    """Offset each edge i (pts[i] -> pts[i+1]) inward by ds[i]. Edges that collapse are removed.
    Returns the inset polygon (CCW) or None; with_index also returns, per output edge, its input edge."""
    lines = []
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        e = unit(sub(b, a))
        if e == (0.0, 0.0):
            continue
        lines.append((add(a, mul(inward(e), ds[i])), e, a, ds[i], i))
    for _ in range(n + 1):
        if len(lines) < 3:
            return (None, None) if with_index else None
        q = []
        for i in range(len(lines)):
            (p1, e1, o1, d1, _), (p2, e2, o2, d2, _) = lines[i - 1], lines[i]
            c = cross(e1, e2)
            if abs(c) < 0.03:  # nearly parallel: step between the two offsets
                q.append(mul(add(add(o2, mul(inward(e1), d1)), add(o2, mul(inward(e2), d2))), 0.5))
            else:
                t = cross(sub(p2, p1), e2) / c
                q.append(add(p1, mul(e1, t)))
        # vertex i is the start of line i; line i runs q[i] -> q[i+1]
        flipped = [i for i in range(len(lines)) if dot(sub(q[(i + 1) % len(q)], q[i]), lines[i][1]) <= 0.01]
        if not flipped:
            if area(q) <= 0:
                return (None, None) if with_index else None
            return (q, [ln[4] for ln in lines]) if with_index else q
        del lines[flipped[0]]
    return (None, None) if with_index else None


def chamfer(pts, cut, min_turn_deg=25):
    """Cut convex corners with a chamfer of length `cut`. Returns (new_pts, cut_lines)."""
    n = len(pts)
    out, cuts = [], []
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        e1, e2 = unit(sub(b, a)), unit(sub(c, b))
        turn = math.atan2(cross(e1, e2), dot(e1, e2))  # >0 = convex for CCW
        if math.degrees(turn) < min_turn_deg:
            out.append(b)
            continue
        interior = math.pi - turn
        k = cut / (2 * math.sin(interior / 2))
        if k > 0.4 * math.dist(a, b) or k > 0.4 * math.dist(b, c):
            out.append(b)
            continue
        p1, p2 = sub(b, mul(e1, k)), add(b, mul(e2, k))
        out += [p1, p2]
        cuts.append((p1, p2))
    return out, cuts


# ------------------------------------------------------------------- lots
def generate_lots(lot_line, cuts, blocked, rng, P, frontable=None):
    """Fill the property line of one block with lots, skipping anything that overlaps `blocked`.
    P: dict with front_min, front_max, depth_min, depth_max, min_front, max_depth_frac.
    Returns a list of lot polygons."""
    n = len(lot_line)
    depth_cap = P["max_depth_frac"] * min_width(lot_line)
    accepted, acc_bb = [], []

    def free(poly):
        s = shrink(poly, 0.3)
        sb = bbox(s)
        for o, ob in blocked:
            if overlaps(s, o, sb, ob):
                return False
        for o, ob in zip(accepted, acc_bb):
            if overlaps(s, o, sb, ob):
                return False
        return True

    for i in range(n):
        a, b = lot_line[i], lot_line[(i + 1) % n]
        L = math.dist(a, b)
        if L < P["min_front"] or (frontable and not frontable[i]):
            continue
        e = unit(sub(b, a))
        nrm = inward(e)
        D = min(rng.uniform(P["depth_min"], P["depth_max"]), depth_cap)
        if D < 6:
            continue
        prev_a, next_b = lot_line[i - 1], lot_line[(i + 2) % n]
        convex_prev = cross(sub(a, prev_a), sub(b, a)) > 0
        convex_next = cross(sub(b, a), sub(next_b, b)) > 0
        t = 0.0
        while t < L - P["min_front"] + 0.01:
            w = rng.uniform(P["front_min"], P["front_max"])
            if L - (t + w) < P["min_front"]:
                w = L - t  # last lot runs to the corner
            placed = False
            for ww in (w, w * 0.75, P["min_front"]):
                if ww > L - t + 0.01:
                    continue
                f0, f1 = add(a, mul(e, t)), add(a, mul(e, t + ww))
                poly = [f0, f1, add(f1, mul(nrm, D)), add(f0, mul(nrm, D))]
                if convex_prev:
                    poly = clip_half(poly, prev_a, a)
                if convex_next and len(poly) >= 3:
                    poly = clip_half(poly, b, next_b)
                for p1, p2 in cuts:
                    if len(poly) >= 3 and min(math.dist(p1, q) for q in poly) < D + 20:
                        poly = clip_half(poly, p1, p2)
                if len(poly) < 3 or area(poly) < 25:
                    continue
                if free(poly):
                    accepted.append(poly)
                    acc_bb.append(bbox(poly))
                    t += ww
                    placed = True
                    break
            if not placed:
                t += 1.0
    return accepted


# ---------------------------------------------------------------- facades
class SegmentIndex:
    """Grid of street segments for 'which footprint edges face a street' queries."""

    def __init__(self, cell=40):
        self.cell = cell
        self.grid = defaultdict(list)

    def add(self, a, b, reach):
        bb = bbox([a, b])
        c = self.cell
        for gx in range(int(math.floor((bb[0] - reach) / c)), int(math.floor((bb[2] + reach) / c)) + 1):
            for gz in range(int(math.floor((bb[1] - reach) / c)), int(math.floor((bb[3] + reach) / c)) + 1):
                self.grid[(gx, gz)].append((a, b, reach))

    def near(self, p):
        return self.grid.get((int(math.floor(p[0] / self.cell)), int(math.floor(p[1] / self.cell))), [])


def facade_edges(poly, index, min_len=3.0, max_angle_deg=25):
    """Indices i of edges poly[i] -> poly[i+1] that run along a street within reach."""
    res = []
    cos_max = math.cos(math.radians(max_angle_deg))
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        if math.dist(a, b) < min_len:
            continue
        m = mul(add(a, b), 0.5)
        e = unit(sub(b, a))
        for s0, s1, reach in index.near(m):
            if abs(dot(e, unit(sub(s1, s0)))) >= cos_max and seg_dist(m, s0, s1) <= reach:
                res.append(i)
                break
    return res
