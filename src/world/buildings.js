// Generic buildings from OSM footprints and generated lots, merged into one mesh per chunk.
// Facade detail (windows, doors, shopfronts, balconies, cornices) only on edges that face a street
// (`f` in city.json). Civic uses (bank, comisaría, correo, escuela) get their own look. No brands.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color, centroid, hash01, signedArea } from './builder.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const P = () => CONFIG.palette;
const B = () => CONFIG.buildings;

function pickWeighted(list, weights, r) {
  const total = weights.reduce((s, w) => s + w, 0);
  let acc = 0;
  for (let i = 0; i < list.length; i++) {
    acc += weights[i] / total;
    if (r < acc) return list[i];
  }
  return list[list.length - 1];
}

function jittered(hex, id) {
  const k = 1 + (hash01(id + 'j') * 2 - 1) * CONFIG.shading.colorJitter;
  return color(hex).multiplyScalar(k);
}

// ---------------------------------------------------------------- planning
function plan(b) {
  const C = B();
  const r = hash01(b.id), r2 = hash01(b.id + 'b');
  const [cx, cz] = centroid(b.pts);
  const dist = Math.hypot(cx, cz);
  const area = Math.abs(signedArea(b.pts));
  const hasFacade = (b.f || []).length > 0;
  let kind, floors;

  switch (b.use) {
    case 'bank': case 'police': case 'post': case 'school':
      kind = b.use; floors = C.civic[b.use].floors; break;
    case 'cafe': case 'food': case 'shop':
      kind = 'commercial'; floors = b.levels ? Math.min(Math.max(b.levels, 1), 4) : 2; break;
    case 'hotel':
      kind = 'commercial'; floors = b.levels || 3; break;
    case 'museum':
      kind = 'colonial'; floors = b.levels || 1; break;
    default:
  }
  if (!kind) {
    if (b.levels >= 4) { kind = 'apartment'; floors = b.levels; }
    else if (b.levels === 0 || b.type === 'roof' || b.type === 'carport') { kind = 'shed'; floors = 1; }
    else if (!hasFacade) { kind = 'plain'; floors = b.levels || 1; }
    else if (area > C.bigFootprint && !b.gen) { kind = 'house'; floors = b.levels || 2; }
    else if (b.levels) { kind = b.levels >= 2 ? 'commercial' : 'casa'; floors = b.levels; }
    else {
      const m = C.mix;
      if (r < m.casa) { kind = 'casa'; floors = 1; }
      else if (r < m.casa + m.commercial) { kind = 'commercial'; floors = 2; }
      else if (r < m.casa + m.commercial + m.apartment) {
        if (dist > C.apartmentMinDist) {
          kind = 'apartment';
          floors = Math.round(C.apartmentFloors[0] + r2 * (C.apartmentFloors[1] - C.apartmentFloors[0]));
        } else { kind = 'commercial'; floors = 2; }
      } else if (b.gen && r2 < 0.5) { kind = 'emptyLot'; floors = 0; }
      else { kind = 'garage'; floors = 1; }
    }
  }

  const floorH = kind === 'bank' ? C.civic.bank.floorHeight : C.floorHeight;
  let H;
  if (kind === 'shed') H = C.zeroLevelHeight;
  else if ((kind === 'casa' || kind === 'colonial' || kind === 'garage') && floors === 1) {
    H = C.casaHeight[0] + r2 * (C.casaHeight[1] - C.casaHeight[0]);
  } else H = floors * floorH;
  if (b.h) H = b.h;

  const pal = P();
  let wallHex;
  if (kind === 'apartment') wallHex = pal.apartment[Math.floor(r2 * pal.apartment.length)];
  else if (kind === 'colonial' || kind === 'police' || kind === 'school') wallHex = pal.calBlanco;
  else if (kind === 'bank') wallHex = pal.crema;
  else if (kind === 'post') wallHex = pal.ocre;
  else wallHex = pickWeighted(pal.facades, pal.facadeWeights, hash01(b.id + 'c'));

  return {
    kind, floors, floorH, H,
    parapet: kind === 'shed' ? 0 : C.parapet,
    wall: jittered(wallHex, b.id),
    shutter: color(r2 < 0.6 ? pal.shutterGreen : pal.wood),
    awning: color(b.use === 'cafe' ? pal.cafeAwning : pal.awnings[Math.floor(hash01(b.id + 'a') * pal.awnings.length)]),
    r, r2,
  };
}

// ------------------------------------------------------------ facade frame
// Local frame of edge a->b: X along the edge (0..len), Y up, Z = X × Y. `s` = sign of outward along Z.
class Facade {
  constructor(builder, a, b, ccw) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    this.len = Math.hypot(dx, dz);
    const ex = dx / this.len, ez = dz / this.len;
    this.m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(ex, 0, ez), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-ez, 0, ex),
    ).setPosition(a[0], 0, a[1]);
    this.s = ccw ? -1 : 1; // for CCW rings the outward normal is -Z
    this.out = new THREE.Vector3(-ez, 0, ex).multiplyScalar(this.s);
    this.b = builder;
  }

  p(x, y, z) {
    return new THREE.Vector3(x, y, z * this.s).applyMatrix4(this.m);
  }

  // flat quad parallel to the wall, `off` meters in front of it
  decal(x0, x1, y0, y1, col, off = B().decalOffset) {
    this.b.quad(this.p(x0, y0, off), this.p(x1, y0, off), this.p(x1, y1, off), this.p(x0, y1, off), col, this.out);
  }

  // same quad, visible from both sides (flags)
  sheet(x0, x1, y0, y1, col, off) {
    this.decal(x0, x1, y0, y1, col, off);
    const back = this.out.clone().negate();
    this.b.quad(this.p(x0, y0, off), this.p(x1, y0, off), this.p(x1, y1, off), this.p(x0, y1, off), col, back);
  }

  // box centered at (x, y, z) in the frame, z measured outward
  box(x, y, z, sx, sy, sz, col, tiltDeg = 0) {
    const m = this.m.clone()
      .multiply(new THREE.Matrix4().makeTranslation(x, y, z * this.s))
      .multiply(new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(tiltDeg) * this.s))
      .multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
    this.b.geometry(UNIT_BOX, m, col);
  }

  geometry(geo, x, y, z, col) {
    this.b.geometry(geo, this.m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z * this.s)), col);
  }
}

// ---------------------------------------------------------------- elements
function window_(f, xc, y0, pl, shutters = true) {
  const W = B().window, sw = B().shutterW;
  const pal = P();
  f.decal(xc - W.w / 2, xc + W.w / 2, y0, y0 + W.h, color(pal.glass));
  f.decal(xc - W.w / 2 - 0.08, xc + W.w / 2 + 0.08, y0 - 0.12, y0, color(pal.trim), B().decalOffset + 0.01); // sill
  if (shutters) {
    f.decal(xc - W.w / 2 - sw, xc - W.w / 2, y0, y0 + W.h, pl.shutter, B().decalOffset + 0.02);
    f.decal(xc + W.w / 2, xc + W.w / 2 + sw, y0, y0 + W.h, pl.shutter, B().decalOffset + 0.02);
  }
}

function door(f, xc, w = B().door.w, h = B().door.h) {
  f.decal(xc - w / 2, xc + w / 2, 0.15, h, color(P().wood));
  f.decal(xc - w / 2 - 0.15, xc + w / 2 + 0.15, h, h + 0.2, color(P().trim), B().decalOffset + 0.01);
}

function shopfront(f, xc, bw, pl) {
  const S = B().shopfront, A = B().awning;
  f.decal(xc - bw / 2 + 0.35, xc + bw / 2 - 0.35, S.sill, S.sill + S.h, color(P().shopGlass));
  f.box(xc, A.y, A.depth / 2, bw - 0.3, 0.08, A.depth, pl.awning, A.tiltDeg);
}

function balcony(f, xc, bw, y) {
  const Bc = B().balcony;
  const w = Math.min(bw - 0.6, 2.6);
  f.box(xc, y, Bc.depth / 2, w, Bc.thick, Bc.depth, color(P().trim));
  f.box(xc, y + Bc.railing / 2, Bc.depth - 0.03, w, Bc.railing, 0.05, color(P().railing));
}

function flag(f, x, baseY) {
  const F = B().civic.flag, pal = P();
  f.box(x, baseY + F.pole / 2, 0.6, 0.08, F.pole, 0.08, color(pal.railing));
  const top = baseY + F.pole - 0.1, sh = F.h / 3;
  const x0 = x + 0.05, x1 = x0 + F.w;
  f.sheet(x0, x1, top - sh, top, color(pal.flagCeleste), 0.6);
  f.sheet(x0, x1, top - 2 * sh, top - sh, color(pal.flagWhite), 0.6);
  f.sheet(x0, x1, top - F.h, top - 2 * sh, color(pal.flagCeleste), 0.6);
}

function cornice(f, y) {
  const C = B().cornice;
  f.box(f.len / 2, y, C.depth / 2, f.len + C.depth * 0.5, C.height, C.depth, color(P().trim));
}

// ------------------------------------------------------------- per facade
function dressFacade(f, pl, isMain) {
  const C = B();
  const n = Math.max(1, Math.round(f.len / C.bay));
  const bw = f.len / n;
  const doorBay = isMain ? Math.floor(pl.r * n) : -1;
  const pal = P();

  if (pl.kind !== 'shed' && pl.kind !== 'emptyLot') cornice(f, pl.H + pl.parapet - C.cornice.height / 2);
  if (f.len < 2) return;

  for (let i = 0; i < n; i++) {
    const xc = (i + 0.5) * bw;
    switch (pl.kind) {
      case 'casa': case 'colonial': case 'house': case 'school':
        if (i === doorBay) door(f, xc);
        else window_(f, xc, C.window.sill, pl);
        for (let k = 1; k < pl.floors; k++) window_(f, xc, k * pl.floorH + C.window.sill, pl);
        break;
      case 'commercial':
        if (i === doorBay && n > 1) door(f, xc);
        else shopfront(f, xc, bw, pl);
        for (let k = 1; k < pl.floors; k++) {
          const y = k * pl.floorH;
          if (bw > 2.2) balcony(f, xc, bw, y + 0.1);
          f.decal(xc - 0.6, xc + 0.6, y + 0.2, y + 2.5, color(pal.glass));
        }
        break;
      case 'apartment':
        if (i === doorBay) f.decal(xc - 1.2, xc + 1.2, 0.15, 2.8, color(pal.shopGlass));
        else window_(f, xc, C.window.sill, pl, false);
        break;
      case 'garage':
        if (i === doorBay || (doorBay < 0 && i === 0)) {
          const G = C.garageDoor;
          f.decal(xc - Math.min(G.w, bw - 0.4) / 2, xc + Math.min(G.w, bw - 0.4) / 2, 0.15, G.h, color(pal.garageDoor));
        }
        break;
      case 'police': {
        if (i === doorBay) door(f, xc, 1.6, 2.8);
        else window_(f, xc, C.window.sill, pl, false);
        for (let k = 1; k < pl.floors; k++) window_(f, xc, k * pl.floorH + C.window.sill, pl, false);
        break;
      }
      case 'post':
        if (i === doorBay) door(f, xc, 2.0, 3.2);
        else window_(f, xc, C.window.sill, pl, false);
        for (let k = 1; k < pl.floors; k++) window_(f, xc, k * pl.floorH + C.window.sill, pl, false);
        break;
      case 'bank':
        for (let k = 0; k < pl.floors; k++) {
          if (k === 0 && i === doorBay) continue;
          f.decal(xc - 0.7, xc + 0.7, k * pl.floorH + 0.8, k * pl.floorH + 3.6, color(pal.glass));
        }
        break;
      default:
    }
  }

  // apartment: continuous balcony bands per upper floor
  if (pl.kind === 'apartment') {
    const A = C.aptBalcony, Bc = C.balcony;
    for (let k = 1; k < pl.floors; k++) {
      const y = k * pl.floorH;
      f.box(f.len / 2, y, A.depth / 2, f.len - 0.4, Bc.thick, A.depth, color(pal.trim));
      f.box(f.len / 2, y + Bc.railing / 2, A.depth - 0.03, f.len - 0.4, Bc.railing, 0.05, color(pal.railing));
      f.decal(0.4, f.len - 0.4, y + 0.6, y + 0.6 + A.glassH, color(pal.glass));
    }
  }

  if (!isMain) return;
  // civic extras on the main facade
  if (pl.kind === 'police') {
    const [y0, y1] = C.civic.police.band;
    f.decal(0, f.len, y0, y1, color(pal.policeBlue), C.decalOffset - 0.02);
    flag(f, 0.8, pl.H + pl.parapet);
  } else if (pl.kind === 'school') {
    flag(f, 1.0, 0);
  } else if (pl.kind === 'post') {
    const xc = (doorBay + 0.5) * bw;
    const r = C.civic.post.clockRadius;
    const clock = new THREE.CylinderGeometry(r, r, 0.15, 16).rotateX(Math.PI / 2);
    f.geometry(clock, xc, pl.H - 1.0, 0.1, color(pal.clockFace));
    f.box(xc, pl.H - 1.0 + r * 0.3, 0.2, 0.06, r * 0.6, 0.04, color(pal.railing));
    f.box(xc + r * 0.22, pl.H - 1.0, 0.2, r * 0.45, 0.06, 0.04, color(pal.railing));
    flag(f, 0.8, pl.H + pl.parapet);
  } else if (pl.kind === 'bank') {
    const K = C.civic.bank;
    const span = f.len * 0.75;
    const x0 = (f.len - span) / 2;
    const colH = pl.H - 1.0;
    const col = new THREE.CylinderGeometry(K.columnRadius, K.columnRadius * 1.1, colH, 8);
    for (let k = 0; k < K.columns; k++) {
      f.geometry(col, x0 + (k / (K.columns - 1)) * span, colH / 2, K.columnOut, color(pal.stone));
    }
    f.box(f.len / 2, colH + 0.5, K.columnOut / 2 + 0.3, span + 1.2, 1.0, K.columnOut + 1.2, color(pal.stone));
    f.box(f.len / 2, 0.25, K.columnOut, span + 1.6, 0.5, 2.4, color(pal.stoneShadow));
    door(f, f.len / 2, 2.2, 4.2);
  }
}

// Top of a building's walls (for collision / camera), matching what makeBuilding draws.
export function buildingTop(b) {
  const pl = plan(b);
  return pl.kind === 'emptyLot' ? B().fenceHeight : pl.H + pl.parapet;
}

// ------------------------------------------------------------------ build
function makeBuilding(builder, b) {
  const pl = plan(b);
  const pts = b.pts;
  const ccw = signedArea(pts) > 0;
  const pal = P();

  if (pl.kind === 'emptyLot') {
    // just a front wall/fence along the street edges
    for (const i of b.f || []) {
      const f = new Facade(builder, pts[i], pts[(i + 1) % pts.length], ccw);
      f.box(f.len / 2, B().fenceHeight / 2, -0.1, f.len, B().fenceHeight, 0.2, pl.wall);
      f.decal(f.len * 0.4, f.len * 0.4 + 2.6, 0.15, 1.9, color(pal.garageDoor));
    }
    return;
  }

  builder.walls(pts, 0, pl.H + pl.parapet, pl.wall);
  builder.polygon(pts, pl.H, color(pal.roofFlat));
  if (pl.kind === 'shed') return;

  const fac = b.f || [];
  if (!fac.length) return;
  const main = fac.reduce((best, i) => {
    const l = (j) => Math.hypot(pts[(j + 1) % pts.length][0] - pts[j][0], pts[(j + 1) % pts.length][1] - pts[j][1]);
    return l(i) > l(best) ? i : best;
  }, fac[0]);
  for (const i of fac) {
    dressFacade(new Facade(builder, pts[i], pts[(i + 1) % pts.length], ccw), pl, i === main);
  }
}

function makeFuel(builder, pts) {
  const F = B().fuel, pal = P();
  // orient along the longest edge
  let best = 0, bl = 0;
  for (let i = 0; i < pts.length; i++) {
    const l = Math.hypot(pts[(i + 1) % pts.length][0] - pts[i][0], pts[(i + 1) % pts.length][1] - pts[i][1]);
    if (l > bl) { bl = l; best = i; }
  }
  const a = pts[best], b = pts[(best + 1) % pts.length];
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const ex = Math.cos(ang), ez = Math.sin(ang);
  const [cx, cz] = centroid(pts);
  const us = pts.map(([x, z]) => (x - cx) * ex + (z - cz) * ez);
  const vs = pts.map(([x, z]) => -(x - cx) * ez + (z - cz) * ex);
  const L = Math.max(...us) - Math.min(...us) - 2 * F.inset, W = Math.max(...vs) - Math.min(...vs) - 2 * F.inset;
  const uc = (Math.max(...us) + Math.min(...us)) / 2, vc = (Math.max(...vs) + Math.min(...vs)) / 2;
  const frame = new THREE.Matrix4().makeBasis(new THREE.Vector3(ex, 0, ez), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-ez, 0, ex))
    .setPosition(cx + uc * ex - vc * ez, 0, cz + uc * ez + vc * ex);
  const cw = Math.max(L * 0.6, 6), cd = Math.max(W * 0.5, 5);
  builder.box(frame, 0, F.canopyHeight + F.canopyThick / 2, 0, cw, F.canopyThick, cd, color(pal.fuelCanopy));
  builder.box(frame, 0, F.canopyHeight + 0.1, 0, cw + 0.05, 0.25, cd + 0.05, color(pal.fuelTrim));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    builder.box(frame, sx * cw * 0.35, F.canopyHeight / 2, sz * cd * 0.3, F.pillar, F.canopyHeight, F.pillar, color(pal.fuelCanopy));
  }
  for (const sx of [-1, 1]) builder.box(frame, sx * cw * 0.2, 0.75, 0, 0.8, 1.5, 0.5, color(pal.fuelTrim)); // pumps
  const [kx, ky, kz] = F.kiosk;
  builder.box(frame, L / 2 - kx / 2, ky / 2, -W / 2 + kz / 2, kx, ky, kz, color(pal.calBlanco));
}

export function buildBuildings(city) {
  const size = B().chunkSize;
  const chunks = new Map();
  const chunkAt = ([cx, cz]) => {
    const key = `${Math.floor(cx / size)},${Math.floor(cz / size)}`;
    if (!chunks.has(key)) chunks.set(key, new GeoBuilder({ baseShade: true }));
    return chunks.get(key);
  };

  for (const b of city.buildings) makeBuilding(chunkAt(centroid(b.pts)), b);
  for (const a of city.areas) if (a.kind === 'fuel') makeFuel(chunkAt(centroid(a.pts)), a.pts);

  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const group = new THREE.Group();
  group.name = 'buildings';
  for (const builder of chunks.values()) group.add(builder.mesh(material));
  return group;
}
