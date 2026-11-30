#!/usr/bin/env python3
"""Convert data/raw/lujan.osm into data/city.json for the game.

Usage:  python3 tools/osm_to_city.py [--report]

Coordinates (see CLAUDE.md): 1 unit = 1 m, origin = Monumento a Belgrano,
+X east, -Z north.  x = (lon-lon0)*cos(lat0)*111320,  z = -(lat-lat0)*110540.
This script is the only place where the projection happens.
"""
import json
import math
import os
import random
import sys
import xml.etree.ElementTree as ET
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blocks as B  # noqa: E402
import traffic as T  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "raw", "lujan.osm")
DST = os.path.join(ROOT, "data", "city.json")

# --- tunables for the conversion (game tunables live in src/config.js) ---
ROAD_WIDTH = {  # curb-to-curb roadway width, meters
    "primary": 12, "secondary": 12, "tertiary": 9, "residential": 9,
    "living_street": 7, "unclassified": 8, "service": 5,
}
PATH_WIDTH = {"pedestrian": 6, "footway": 2.5, "steps": 2.5}  # paving only
SIDEWALK = 3.0
CURB = 0.15
FLOOR_H = 3.5
ORIGIN_NAME = "Monumento a Belgrano"
RECOVA_MIN_AREA = 100  # m2; smaller covered arcades are porches
PRECISION = 1  # decimals in output (0.1 m)

TOWN_RADIUS = 500  # m from the monument: blocks, lots and buildings; beyond is open fields
BLOCK_KINDS = {"primary", "secondary", "tertiary", "residential", "living_street", "unclassified"}
OCHAVA = 4.0  # corner chamfer on the property line
CURB_CHAMFER = 7.0  # corner chamfer on the curb line
MAX_BLOCK_AREA = 120000  # m2; bigger faces are not town blocks
LOT = dict(front_min=8, front_max=12, depth_min=25, depth_max=40, min_front=5, max_depth_frac=0.48)
# OSM tags whose areas must stay free of generated lots
OBSTACLE_TAGS = {
    "amenity": {"school", "college", "kindergarten", "place_of_worship", "hospital", "parking", "fuel"},
    "leisure": None, "landuse": {"religious", "cemetery", "grass"}, "highway": {"pedestrian"},
}
# building use from POI tags, highest priority first
USE_RULES = [
    ("bank", "amenity", {"bank"}),
    ("police", "amenity", {"police"}),
    ("post", "amenity", {"post_office"}),
    ("school", "amenity", {"school", "college", "kindergarten"}),
    ("museum", "tourism", {"museum", "gallery"}),
    ("cafe", "amenity", {"cafe", "ice_cream", "bar", "pub"}),
    ("hotel", "tourism", {"hotel", "hostel", "guest_house"}),
    ("food", "amenity", {"restaurant", "fast_food"}),
    ("shop", "shop", None),
    ("shop", "office", None),
    ("shop", "amenity", {"pharmacy", "payment_centre", "doctors", "dentist"}),
]
USE_PRIORITY = {u: i for i, (u, _, _) in reversed(list(enumerate(USE_RULES)))}
PLAZA_CIVIC = ["bank", "post", "police"]  # make sure these face the plaza
PLAZA_FACING_DIST = 45  # m from the plaza edge


# ----------------------------------------------------------------- parsing
def load(path):
    root = ET.parse(path).getroot()
    b = root.find("bounds").attrib
    nodes, ntags, ways, rels = {}, {}, {}, []
    for el in root:
        tags = {t.get("k"): t.get("v") for t in el.findall("tag")}
        if el.tag == "node":
            nodes[el.get("id")] = (float(el.get("lat")), float(el.get("lon")))
            if tags:
                ntags[el.get("id")] = tags
        elif el.tag == "way":
            ways[el.get("id")] = (tags, [n.get("ref") for n in el.findall("nd")])
        elif el.tag == "relation":
            members = [(m.get("type"), m.get("ref"), m.get("role")) for m in el.findall("member")]
            rels.append((el.get("id"), tags, members))
    bounds = tuple(float(b[k]) for k in ("minlat", "minlon", "maxlat", "maxlon"))
    return bounds, nodes, ntags, ways, rels


# ---------------------------------------------------------------- geometry
def make_projection(lat0, lon0):
    k = math.cos(math.radians(lat0)) * 111320

    def proj(lat, lon):
        return ((lon - lon0) * k, -(lat - lat0) * 110540)
    return proj


def signed_area(pts):
    return sum(pts[i - 1][0] * pts[i][1] - pts[i][0] * pts[i - 1][1] for i in range(len(pts))) / 2


def centroid(pts):
    a = signed_area(pts)
    if abs(a) < 1e-9:
        return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
    cx = cy = 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i - 1]
        x1, y1 = pts[i]
        c = x0 * y1 - x1 * y0
        cx += (x0 + x1) * c
        cy += (y0 + y1) * c
    return (cx / (6 * a), cy / (6 * a))


def point_in_poly(p, poly):
    x, y = p
    inside = False
    for i in range(len(poly)):
        x0, y0 = poly[i - 1]
        x1, y1 = poly[i]
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            inside = not inside
    return inside


def clip_poly(pts, box):
    """Sutherland-Hodgman against an axis-aligned box (minx, minz, maxx, maxz)."""
    minx, minz, maxx, maxz = box
    edges = [
        (lambda p: p[0] >= minx, lambda a, b: _ix(a, b, 0, minx)),
        (lambda p: p[0] <= maxx, lambda a, b: _ix(a, b, 0, maxx)),
        (lambda p: p[1] >= minz, lambda a, b: _ix(a, b, 1, minz)),
        (lambda p: p[1] <= maxz, lambda a, b: _ix(a, b, 1, maxz)),
    ]
    out = pts
    for inside, inter in edges:
        src, out = out, []
        for i in range(len(src)):
            cur, prev = src[i], src[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(inter(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(inter(prev, cur))
        if not out:
            return []
    return out


def _ix(a, b, axis, v):
    t = (v - a[axis]) / (b[axis] - a[axis])
    p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    p[axis] = v
    return tuple(p)


def clip_line(pts, box):
    """Clip a polyline to the box; returns a list of polylines (Liang-Barsky per segment)."""
    minx, minz, maxx, maxz = box
    parts, cur = [], []
    for a, b in zip(pts, pts[1:]):
        seg = _clip_seg(a, b, minx, minz, maxx, maxz)
        if seg is None:
            if len(cur) > 1:
                parts.append(cur)
            cur = []
            continue
        s, e = seg
        if cur and cur[-1] == s:
            cur.append(e)
        else:
            if len(cur) > 1:
                parts.append(cur)
            cur = [s, e]
        if e != b:  # left the box
            parts.append(cur)
            cur = []
    if len(cur) > 1:
        parts.append(cur)
    return parts


def _clip_seg(a, b, minx, minz, maxx, maxz):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, a[0] - minx), (dx, maxx - a[0]), (-dz, a[1] - minz), (dz, maxz - a[1])):
        if p == 0:
            if q < 0:
                return None
        else:
            t = q / p
            if p < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
            if t0 > t1:
                return None
    s = a if t0 == 0 else (a[0] + dx * t0, a[1] + dz * t0)
    e = b if t1 == 1 else (a[0] + dx * t1, a[1] + dz * t1)
    return s, e


def min_area_rect(pts):
    """Oriented bounding box via rotating edges. Returns (length, width, angle_deg, center)."""
    best = None
    for i in range(len(pts)):
        x0, y0 = pts[i - 1]
        x1, y1 = pts[i]
        ang = math.atan2(y1 - y0, x1 - x0)
        c, s = math.cos(-ang), math.sin(-ang)
        rx = [p[0] * c - p[1] * s for p in pts]
        ry = [p[0] * s + p[1] * c for p in pts]
        w, h = max(rx) - min(rx), max(ry) - min(ry)
        if best is None or w * h < best[0]:
            cx, cy = (max(rx) + min(rx)) / 2, (max(ry) + min(ry)) / 2
            ci, si = math.cos(ang), math.sin(ang)
            center = (cx * ci - cy * si, cx * si + cy * ci)
            if w >= h:
                best = (w * h, w, h, math.degrees(ang), center)
            else:
                best = (w * h, h, w, math.degrees(ang) + 90, center)
    _, length, width, angle, center = best
    angle = (angle + 180) % 180  # long axis direction, 0..180 deg from +X toward +Z
    return length, width, angle, center


def rnd(pts):
    return [[round(x, PRECISION), round(z, PRECISION)] for x, z in pts]


def ring(pts):
    """Closed OSM ring -> open, CCW-in-XZ ring (positive signed area), deduped."""
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    out = []
    for p in pts:
        if not out or math.dist(out[-1], p) > 0.05:
            out.append(p)
    if len(out) > 2 and math.dist(out[0], out[-1]) < 0.05:
        out.pop()
    if len(out) > 2 and signed_area(out) < 0:
        out.reverse()
    return out


def join_rings(segments):
    """Join open way segments of a multipolygon role into closed rings."""
    segs = [list(s) for s in segments if len(s) > 1]
    rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == cur[-1]:
                    cur += s[1:]
                elif s[-1] == cur[-1]:
                    cur += s[::-1][1:]
                elif s[-1] == cur[0]:
                    cur = s[:-1] + cur
                elif s[0] == cur[0]:
                    cur = s[::-1][:-1] + cur
                else:
                    continue
                segs.pop(i)
                changed = True
                break
        if cur[0] == cur[-1]:
            rings.append(cur)
    return rings


# -------------------------------------------------------------- conversion
def levels_of(tags):
    v = tags.get("building:levels")
    if not v:
        return None
    try:
        return float(v.split("-")[-1].split(";")[0])
    except ValueError:
        return None


def height_of(tags):
    v = tags.get("height")
    if not v:
        return None
    try:
        return float(v.replace("m", "").strip())
    except ValueError:
        return None


def convert(report=False):
    bounds, nodes, ntags, ways, rels = load(SRC)

    origin_id = next(i for i, t in ntags.items() if t.get("name") == ORIGIN_NAME)
    lat0, lon0 = nodes[origin_id]
    proj = make_projection(lat0, lon0)
    minlat, minlon, maxlat, maxlon = bounds
    x0, z0 = proj(maxlat, minlon)  # north-west corner
    x1, z1 = proj(minlat, maxlon)  # south-east corner
    box = (min(x0, x1), min(z0, z1), max(x0, x1), max(z0, z1))

    def P(nid):
        return proj(*nodes[nid])

    def way_pts(ids):
        return [P(i) for i in ids if i in nodes]

    # ---- buildings (ways + multipolygon relations, outer rings only)
    raw_buildings = []
    for wid, (t, ids) in ways.items():
        if "building" in t and t["building"] != "no" and len(ids) > 3 and ids[0] == ids[-1]:
            raw_buildings.append((wid, t, ring(way_pts(ids))))
    for rid, t, members in rels:
        if t.get("type") == "multipolygon" and "building" in t:
            outers = [ways[ref][1] for typ, ref, role in members if typ == "way" and role == "outer" and ref in ways]
            for r in join_rings(outers):
                raw_buildings.append(("r" + rid, t, ring(way_pts(r))))

    # ---- landmarks
    basilica = next(((wid, t, pts) for wid, t, pts in raw_buildings
                     if t.get("amenity") == "place_of_worship" and "Basílica" in t.get("name", "")), None)

    recovas = [ring(way_pts(ids)) for wid, (t, ids) in ways.items()
               if t.get("covered") == "building_arcade" and ids[0] == ids[-1]]
    recovas = [r for r in recovas if abs(signed_area(r)) >= RECOVA_MIN_AREA]  # drop small porches

    monument = (0.0, 0.0)

    # replaced footprints: the landmark buildings plus small buildings sitting inside them
    replaced = set()
    for lm in (basilica,):
        if lm:
            replaced.add(lm[0])
            for wid, t, pts in raw_buildings:
                if wid != lm[0] and point_in_poly(centroid(pts), lm[2]):
                    replaced.add(wid)
    for rv in recovas:
        for wid, t, pts in raw_buildings:
            if point_in_poly(centroid(pts), rv):
                replaced.add(wid)

    buildings = []
    for wid, t, pts in raw_buildings:
        if wid in replaced or len(pts) < 3:
            continue
        pts = clip_poly(pts, box)
        if len(pts) < 3 or abs(signed_area(pts)) < 4:
            continue
        b = {"id": wid, "pts": rnd(pts)}
        lv, h = levels_of(t), height_of(t)
        if lv is not None:
            b["levels"] = lv
        if h is not None:
            b["h"] = h
        if t.get("building") not in ("yes", None):
            b["type"] = t["building"]
        buildings.append(b)

    # ---- streets (center lines) and pedestrian paths
    streets, paths = [], []
    for wid, (t, ids) in ways.items():
        hw = t.get("highway")
        if not hw or t.get("area") == "yes":
            continue
        line = way_pts(ids)
        if hw in ROAD_WIDTH:
            w = float(t["width"]) if t.get("width", "").replace(".", "", 1).isdigit() else ROAD_WIDTH[hw]
            for part in clip_line(line, box):
                s = {"id": wid, "kind": hw, "w": w, "pts": rnd(part)}
                if t.get("name"):
                    s["name"] = t["name"]
                if t.get("surface"):
                    s["surface"] = t["surface"]
                if t.get("oneway") == "yes":
                    s["oneway"] = 1
                streets.append(s)
        elif hw in PATH_WIDTH and not (len(ids) > 3 and ids[0] == ids[-1] and hw == "pedestrian"):
            for part in clip_line(line, box):
                p = {"id": wid, "kind": hw, "w": PATH_WIDTH[hw], "pts": rnd(part)}
                if t.get("name"):
                    p["name"] = t["name"]
                paths.append(p)

    # ---- areas: plaza, pedestrian areas, parks/grass, fountains
    plaza, areas, obstacles = None, [], []
    for wid, (t, ids) in ways.items():
        if len(ids) < 4 or ids[0] != ids[-1]:
            continue
        kind = None
        if t.get("place") == "square" or (t.get("highway") == "pedestrian" and t.get("area") == "yes"):
            kind = "plaza"
        elif t.get("highway") == "pedestrian":
            kind = "paving"
        elif t.get("leisure") in ("park", "garden") or t.get("landuse") == "grass":
            kind = "grass"
        elif t.get("amenity") == "fountain":
            kind = "fountain"
        elif t.get("amenity") in ("fuel", "parking"):
            kind = t["amenity"]
        if any(k in t and (v is None or t[k] in v) for k, v in OBSTACLE_TAGS.items()) or kind == "plaza":
            obstacles.append(ring(way_pts(ids)))
        if not kind:
            continue
        pts = clip_poly(ring(way_pts(ids)), box)
        if len(pts) < 3:
            continue
        a = {"id": wid, "kind": kind, "pts": rnd(pts)}
        if t.get("name"):
            a["name"] = t["name"]
        if kind == "plaza" and t.get("name") == "Plaza Belgrano":
            plaza = a
        else:
            areas.append(a)

    # ---- town: blocks from the street graph, lots in the gaps, facades and uses
    town_buildings = [b for b in buildings if math.hypot(*centroid(b["pts"])) <= TOWN_RADIUS]
    blocks_out, lots, stats = make_town(ways, nodes, P, town_buildings, basilica, recovas, obstacles, stats_init())
    all_b = town_buildings + lots
    index = facade_index(streets, paths, plaza)
    for b in all_b:
        f = B.facade_edges([tuple(p) for p in b["pts"]], index)
        if f:
            b["f"] = f
    assign_uses(all_b, ntags, nodes, ways, proj, P, plaza, stats)
    buildings = all_b
    roads, n_lanes, n_kept = T.road_graph(ways, P, nodes, ROAD_WIDTH)
    walk = T.walk_graph(blocks_out, paths, plaza, [b["pts"] for b in buildings] + ([basilica[2]] if basilica else []))
    stats["traffic lanes kept"] = f"{n_kept} of {n_lanes}"
    stats["walk graph"] = f"{len(walk['nodes'])} nodes, {len(walk['edges'])} edges"

    def lm_entry(lm):
        if not lm:
            return None
        wid, t, pts = lm
        L, W, ang, c = min_area_rect(pts)
        e = {"osm": wid, "pts": rnd(pts), "center": rnd([c])[0],
             "length": round(L, 1), "width": round(W, 1), "angle": round(ang, 1)}
        if levels_of(t) is not None:
            e["levels"] = levels_of(t)
        return e

    def rv_entry(pts):
        L, W, ang, c = min_area_rect(pts)
        return {"pts": rnd(pts), "center": rnd([c])[0], "length": round(L, 1),
                "width": round(W, 1), "angle": round(ang, 1)}

    city = {
        "meta": {
            "origin": {"lat": lat0, "lon": lon0, "name": ORIGIN_NAME},
            "box": [round(v, 1) for v in box],
            "sidewalk": SIDEWALK, "curb": CURB, "floor": FLOOR_H,
            "attribution": "© OpenStreetMap contributors (ODbL)",
        },
        "landmarks": {
            "monument": {"pos": list(monument)},
            "basilica": lm_entry(basilica),
            "recovas": [rv_entry(r) for r in recovas],
        },
        "plaza": plaza,
        "streets": streets,
        "paths": paths,
        "areas": areas,
        "blocks": blocks_out,
        "buildings": buildings,
        "roads": roads,
        "walk": walk,
    }

    with open(DST, "w", encoding="utf-8") as f:
        json.dump(city, f, ensure_ascii=False, separators=(",", ":"))

    if report:
        print_report(city, raw_buildings, replaced, ntags, nodes, proj)
        print("\nTOWN (r = %d m):" % TOWN_RADIUS)
        for k, v in stats.items():
            print(f"  {k}: {v}")
    else:
        print(f"wrote {DST}: {len(streets)} streets, {len(buildings)} buildings, "
              f"{os.path.getsize(DST) // 1024} KB")


# -------------------------------------------------------------------- town
def stats_init():
    return Counter()


def make_town(ways, nodes, P, town_buildings, basilica, recovas, obstacles, stats):
    edges, use = [], Counter()
    sel = []
    for wid, (t, ids) in ways.items():
        hw = t.get("highway")
        if t.get("area") == "yes":
            continue
        if hw in BLOCK_KINDS:
            w = ROAD_WIDTH[hw] / 2
            off = (w, w + SIDEWALK)
        elif hw == "pedestrian":
            w = PATH_WIDTH[hw] / 2
            off = (w, w)
        else:
            continue
        ids = [i for i in ids if i in nodes]
        if len(ids) < 2:
            continue
        sel.append((ids, off))
        for i in set(ids):
            use[i] += 1
        use[ids[0]] += 1
        use[ids[-1]] += 1
    for ids, off in sel:
        start = 0
        for k in range(1, len(ids)):
            if use[ids[k]] >= 2 or k == len(ids) - 1:
                seg = ids[start:k + 1]
                if not (seg[0] == seg[-1] and len(seg) < 4):
                    edges.append((seg[0], seg[-1], [P(i) for i in seg], off))
                start = k

    blocked = [r for r in obstacles if len(r) >= 3]
    blocked += [b["pts"] for b in town_buildings]
    if basilica:
        blocked.append(basilica[2])
    blocked += recovas
    blocked = [([tuple(p) for p in r], B.bbox(r)) for r in blocked]

    blocks_out, lots = [], []
    for idx, (pts, offs) in enumerate(B.faces(edges)):
        a = B.area(pts)
        cx = sum(p[0] for p in pts) / len(pts)
        cz = sum(p[1] for p in pts) / len(pts)
        if a > MAX_BLOCK_AREA or math.hypot(cx, cz) > TOWN_RADIUS:
            continue
        curb = B.inset(pts, [o[0] for o in offs])
        line, src = B.inset(pts, [o[1] for o in offs], with_index=True)
        if not curb or not line:
            stats["faces rejected (inset collapsed)"] += 1
            continue
        stats["blocks"] += 1
        curb_c, _ = B.chamfer(curb, CURB_CHAMFER)
        line_c, cuts = B.chamfer(line, OCHAVA)
        road_edge = [offs[k][0] != offs[k][1] for k in src]  # pedestrian edges never get lots
        if not all(road_edge):  # touches a pedestrian way: paved (plaza-like) instead of backyards
            blocks_out.append({"curb": rnd(curb_c), "lot": rnd(line_c), "open": 1})
            stats["paved blocks (touch a pedestrian way)"] += 1
        else:
            blocks_out.append({"curb": rnd(curb_c), "lot": rnd(line_c)})
        if not any(road_edge):
            continue
        lb = B.bbox(line)
        near = [(o, ob) for o, ob in blocked if B.bbox_hit(lb, ob)]
        rng = random.Random(1000 + idx)
        for poly in B.generate_lots(line, cuts, near, rng, LOT, road_edge):
            lots.append({"id": f"g{len(lots)}", "pts": rnd(poly), "gen": 1})
    stats["generated lots"] = len(lots)
    stats["OSM buildings kept in town"] = len(town_buildings)
    return blocks_out, lots, stats


def facade_index(streets, paths, plaza):
    idx = B.SegmentIndex()
    for s in streets:
        if s["kind"] in BLOCK_KINDS:
            reach = s["w"] / 2 + SIDEWALK + 3.0
            for a, b in zip(s["pts"], s["pts"][1:]):
                idx.add(tuple(a), tuple(b), reach)
    for p in paths:
        if p["kind"] == "pedestrian":
            for a, b in zip(p["pts"], p["pts"][1:]):
                idx.add(tuple(a), tuple(b), p["w"] / 2 + 3.0)
    if plaza:
        pp = plaza["pts"]
        for i in range(len(pp)):
            idx.add(tuple(pp[i - 1]), tuple(pp[i]), 4.0)
    return idx


def assign_uses(all_b, ntags, nodes, ways, proj, P, plaza, stats):
    grid = {}
    for b in all_b:
        bb = B.bbox(b["pts"])
        b["_bb"] = bb
        for gx in range(int(bb[0] // 50), int(bb[2] // 50) + 1):
            for gz in range(int(bb[1] // 50), int(bb[3] // 50) + 1):
                grid.setdefault((gx, gz), []).append(b)

    def use_of(t):
        for u, k, vals in USE_RULES:
            if k in t and (vals is None or t[k] in vals):
                return u
        return None

    def put(b, u):
        if u and ("use" not in b or USE_PRIORITY[u] < USE_PRIORITY[b["use"]]):
            b["use"] = u

    pois = [(proj(*nodes[n]), use_of(t)) for n, t in ntags.items()]
    pois += [(centroid([P(i) for i in ids if i in nodes]), use_of(t)) for _, (t, ids) in ways.items()
             if ids and ids[0] in nodes and "building" not in t]
    for p, u in pois:
        if not u or math.hypot(*p) > TOWN_RADIUS + 20:
            continue
        cand = grid.get((int(p[0] // 50), int(p[1] // 50)), [])
        best, bd = None, 12.0
        for b in cand:
            pts = b["pts"]
            if B.point_in_poly(p, pts):
                best, bd = b, -1
                break
            d = min(B.seg_dist(p, tuple(pts[i - 1]), tuple(pts[i])) for i in range(len(pts)))
            if d < bd:
                best, bd = b, d
        if best:
            put(best, u)

    # civic buildings that a town plaza should have, if OSM didn't place them facing it
    if plaza:
        pp = [tuple(p) for p in plaza["pts"]]

        def dist_plaza(b):
            c = centroid(b["pts"])
            return min(B.seg_dist(c, pp[i - 1], pp[i]) for i in range(len(pp)))
        ring_b = [b for b in all_b if "f" in b and dist_plaza(b) < PLAZA_FACING_DIST
                  and 60 < abs(signed_area(b["pts"])) < 1500 and not B.point_in_poly(centroid(b["pts"]), pp)]
        for u in PLAZA_CIVIC:
            if any(b.get("use") == u for b in ring_b):
                continue
            free = [b for b in ring_b if b.get("use") not in ("bank", "police", "post", "school", "cafe", "museum")]
            if free:
                pick = max(free, key=lambda b: sum(math.dist(b["pts"][i], b["pts"][(i + 1) % len(b["pts"])]) for i in b["f"]))
                pick["use"] = u
                stats[f"plaza {u} placed on"] = pick["id"]
    for b in all_b:
        b.pop("_bb", None)
    stats["uses"] = dict(Counter(b.get("use") for b in all_b if b.get("use")))


# ------------------------------------------------------------------ report
def print_report(city, raw_buildings, replaced, ntags, nodes, proj):
    m = city["meta"]
    print(f"origin: {m['origin']['name']} ({m['origin']['lat']}, {m['origin']['lon']})")
    bx = m["box"]
    print(f"box (m): x {bx[0]}..{bx[2]}  z {bx[1]}..{bx[3]}  ({bx[2]-bx[0]:.0f} x {bx[3]-bx[1]:.0f} m)")
    print(f"city.json: {os.path.getsize(DST) // 1024} KB")

    st = city["streets"]
    kinds = Counter(s["kind"] for s in st)
    total = Counter()
    for s in st:
        total[s["kind"]] += sum(math.dist(a, b) for a, b in zip(s["pts"], s["pts"][1:]))
    print("\nSTREETS (segments, km):")
    for k, n in kinds.most_common():
        print(f"  {k:14s} {n:3d}  {total[k]/1000:.2f} km  ({ROAD_WIDTH[k]} m)")
    names = sorted({s.get("name", "") for s in st if s.get("name")})
    print(f"  named streets: {len(names)}")
    near = Counter()
    for s in st:
        if s.get("name") and any(math.hypot(*p) < 250 for p in s["pts"]):
            near[s["name"]] += 1
    print("  within 250 m of the monument:", ", ".join(sorted(near)))
    surf = Counter(s.get("surface", "?") for s in st)
    print("  surfaces:", dict(surf))
    print(f"PATHS: {Counter(p['kind'] for p in city['paths'])}")

    b = city["buildings"]
    print(f"\nBUILDINGS: {len(raw_buildings)} footprints in OSM, {len(replaced)} replaced by landmarks, "
          f"{len(b)} kept after clipping")
    print(f"  with levels: {sum('levels' in x for x in b)}, with height: {sum('h' in x for x in b)}")
    print(f"  types: {dict(Counter(x.get('type', 'yes') for x in b))}")
    for r in (100, 200, 300, 500):
        inr = [x for x in b if math.hypot(*centroid(x['pts'])) < r]
        area = sum(abs(signed_area(x['pts'])) for x in inr)
        print(f"  within {r:3d} m: {len(inr):3d} buildings, footprint {area:7.0f} m2 "
              f"= {100*area/(math.pi*r*r):.0f}% of the disc")

    p = city["plaza"]
    if p:
        L, W, ang, c = min_area_rect(p["pts"])
        print(f"\nPLAZA BELGRANO: {len(p['pts'])} verts, {abs(signed_area(p['pts'])):.0f} m2, "
              f"~{L:.0f} x {W:.0f} m, long axis {ang:.0f} deg, center ({c[0]:.0f}, {c[1]:.0f})")
    print(f"OTHER AREAS: {dict(Counter(a['kind'] for a in city['areas']))}")

    lm = city["landmarks"]
    for k in ("basilica",):
        e = lm[k]
        if e:
            print(f"\n{k.upper()}: osm {e['osm']}, {len(e['pts'])} verts, "
                  f"{e['length']} x {e['width']} m, long axis {e['angle']} deg, "
                  f"center {e['center']}, levels {e.get('levels')}")
        else:
            print(f"\n{k.upper()}: NOT FOUND")
    for i, r in enumerate(lm["recovas"]):
        print(f"RECOVA {i}: {r['length']} x {r['width']} m, angle {r['angle']} deg, center {r['center']}")

    print("\nPOINTS OF INTEREST near the plaza:")
    for nid, t in ntags.items():
        if t.get("historic") or t.get("amenity") in ("fountain",) or t.get("tourism") == "museum":
            x, z = proj(*nodes[nid])
            if math.hypot(x, z) < 400:
                print(f"  ({x:6.0f},{z:6.0f})  {t.get('name', '')}  "
                      f"[{t.get('historic') or t.get('amenity') or t.get('tourism')}]")


if __name__ == "__main__":
    convert(report="--report" in sys.argv)
