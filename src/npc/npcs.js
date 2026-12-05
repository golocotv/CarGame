// NPC manager: keeps a fixed number of vehicles and people alive in a ring around the player,
// respawning them out of view when they wander too far or get stuck. Owns the instanced meshes.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { pushCircle } from '../collision.js';
import { RoadNet, WalkNet } from './roadnet.js';
import { Vehicle } from './vehicles.js';
import { Pedestrian } from './pedestrians.js';
import { VehicleMeshes, PeopleMeshes, Shadows, SEATS, PERSON_HIP } from './models.js';

const KINDS = ['car', 'pickup', 'moto', 'bike'];
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _root = new THREE.Matrix4();
const _pose = {};
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _sphere = new THREE.Sphere();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export class Npcs {
  constructor(city, world) {
    const N = CONFIG.npc;
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'npcs';
    this.road = city.roads?.edges?.length ? new RoadNet(city.roads) : null;
    this.walk = city.walk?.edges?.length ? new WalkNet(city.walk, world) : null;

    this.vehicles = [];
    this.meshes = {};
    let riders = 0;
    for (const kind of KINDS) {
      const n = this.road ? N.counts[kind] : 0;
      this.meshes[kind] = new VehicleMeshes(kind, n);
      this.meshes[kind].add(this.group);
      for (let i = 0; i < n; i++) {
        const v = new Vehicle(kind, i);
        if (kind === 'moto' || kind === 'bike') v.rider = N.counts.people + riders++;
        this.vehicles.push(v);
      }
    }
    this.people = [];
    const np = this.walk ? N.counts.people : 0;
    for (let i = 0; i < np; i++) this.people.push(new Pedestrian(i));
    this.peopleMeshes = new PeopleMeshes(N.counts.people + riders);
    this.peopleMeshes.add(this.group);
    this.shadows = new Shadows(this.vehicles.length + N.counts.people + riders);
    this.group.add(this.shadows.mesh);

    this.frustum = new THREE.Frustum();
    this.first = true;
    this.obstacles = [];
    if (this.road) this.laneCum = cumulative(this.road.lanes.map((l) => l.len));
    if (this.walk) this.walkCum = cumulative(this.walk.sidewalkEdges.map((e) => e.len));
  }

  // ctx: {focus: {x, z}, camera, car (player's car), player (on foot, or null when driving)}
  update(dt, ctx) {
    const N = CONFIG.npc;
    if (this.road) this.road.time += dt;
    ctx.camera.updateMatrixWorld();
    _m.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(_m);

    // what vehicles have to avoid
    const obs = this.obstacles;
    obs.length = 0;
    for (const v of this.vehicles) if (v.active) obs.push(...v.circles);
    for (const p of this.people) if (p.active) obs.push(p.circle);
    const playerObs = [];
    if (ctx.car) {
      for (const c of ctx.car.circles()) playerObs.push({ ...c, owner: ctx.car, type: 'player', speed: Math.abs(ctx.car.speed), vx: ctx.car.vel.x, vz: ctx.car.vel.z });
    }
    if (ctx.player) {
      const p = ctx.player;
      playerObs.push({ x: p.pos.x, z: p.pos.z, r: CONFIG.player.radius, owner: p, type: 'player', speed: Math.hypot(p.vel.x, p.vel.z) });
    }
    if (ctx.others) playerObs.push(...ctx.others); // other human players (multiplayer)
    obs.push(...playerObs);

    // vehicles
    let spawned = 0;
    for (const v of this.vehicles) {
      const far = !v.active || dist(v, ctx.focus) > N.vehicleDespawn;
      const stuck = v.active && v.stuckT > N.stuckRespawn;
      if ((far || stuck) && (this.first || !v.active || !this.visible(v.x, v.z, 4) || dist(v, ctx.focus) > N.vehicleDespawn * 1.6)) {
        if (spawned < 2 || this.first) { if (this.spawnVehicle(v, ctx)) spawned++; else if (v.active) { v.release(this.road); v.active = false; } }
      }
      if (v.active) v.update(dt, obs);
      if (v.active) v.y = this.world.groundAt(v.x, v.z, CONFIG.ground.layers.road);
    }

    // people
    const movers = [];
    for (const v of this.vehicles) if (v.active) movers.push({ x: v.x, z: v.z, speed: v.v, half: v.halfLen, waited: v.stuckT });
    if (ctx.car) movers.push({ x: ctx.car.pos.x, z: ctx.car.pos.z, speed: Math.abs(ctx.car.speed), half: CONFIG.car.size.length / 2 });
    const pctx = { vehicles: movers, world: this.world };
    let pspawned = 0;
    for (const p of this.people) {
      const far = !p.active || dist(p.pos, ctx.focus) > N.peopleDespawn;
      if (far && (this.first || !p.active || !this.visible(p.pos.x, p.pos.z, 1.5))) {
        if (pspawned < 3 || this.first) { if (this.spawnPerson(p, ctx)) pspawned++; }
      }
      if (p.active) p.update(dt, pctx);
    }
    // people yield: to vehicles, to the player, and to each other
    const r = N.people.radius;
    const act = this.people.filter((p) => p.active);
    for (let i = 0; i < act.length; i++) {
      const p = act[i];
      for (let j = i + 1; j < act.length; j++) {
        const q = act[j];
        if (p.knocked || q.knocked) continue;
        const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d2 = dx * dx + dz * dz, min = 2 * r + 0.1;
        if (d2 < min * min && d2 > 1e-8) {
          const d = Math.sqrt(d2), k = (min - d) / 2 / d;
          p.pos.x -= dx * k; p.pos.z -= dz * k; q.pos.x += dx * k; q.pos.z += dz * k;
        }
      }
      if (!p.knocked) {
        // a vehicle that touches us fast enough sends us flying; slower ones just push us aside
        for (const v of this.vehicles) {
          if (!v.active || Math.abs(v.x - p.pos.x) > 4 || Math.abs(v.z - p.pos.z) > 4) continue;
          for (const c of v.circles) if (!this.bump(p, c, r)) pushCircle(p.pos, r, c);
        }
        for (const c of playerObs) if (!this.bump(p, c, r)) pushCircle(p.pos, r, c);
      }
      this.world.resolve(p.pos, r);
      p.ctxGround = this.world.groundAt(p.pos.x, p.pos.z, CONFIG.ground.layers.road);
      p.sync(dt);
    }
    this.first = false;
    this.draw();
  }

  // launch person p if circle c (a moving vehicle) overlaps it fast enough; true if launched
  bump(p, c, r) {
    if (!c.vx && !c.vz) return false;
    const dx = p.pos.x - c.x, dz = p.pos.z - c.z;
    if (dx * dx + dz * dz > (r + c.r + 0.05) ** 2) return false;
    return p.hit(c.vx, c.vz, dx, dz);
  }

  visible(x, z, radius) {
    _sphere.center.set(x, 1, z);
    _sphere.radius = radius;
    return this.frustum.intersectsSphere(_sphere);
  }

  spawnVehicle(v, ctx) {
    const N = CONFIG.npc, net = this.road;
    const [rmin, rmax] = this.first ? [12, N.vehicleSpawn[1]] : N.vehicleSpawn;
    for (let t = 0; t < 25; t++) {
      const lane = net.lanes[pick(this.laneCum, Math.random() * net.totalLength)];
      const along = Math.random() * lane.len;
      const p = {};
      // raw lane point: good enough to test the spot
      let s = along, i = 0;
      while (i < lane.pts.length - 2 && s > lane.cum[i + 1]) i++;
      const [ax, az] = lane.pts[i], [bx, bz] = lane.pts[i + 1], L = lane.cum[i + 1] - lane.cum[i] || 1;
      p.x = ax + (bx - ax) * ((s - lane.cum[i]) / L); p.z = az + (bz - az) * ((s - lane.cum[i]) / L);
      const d = dist(p, ctx.focus);
      if (d < rmin || d > rmax) continue;
      if (!this.first && this.visible(p.x, p.z, 4)) continue;
      if (this.vehicles.some((o) => o !== v && o.active && dist(o, p) < 14)) continue;
      if (ctx.car && dist(ctx.car.pos, p) < 10) continue;
      const trim = Math.min(net.trim(lane.from), lane.len * 0.4);
      v.release(net);
      v.spawn(net, lane, along - trim);
      this.meshes[v.kind].setColor(v.slot, v.color);
      if (v.rider !== undefined) this.peopleMeshes.setColors(v.rider, riderColors());
      return true;
    }
    return false;
  }

  spawnPerson(p, ctx) {
    const N = CONFIG.npc, net = this.walk;
    const [rmin, rmax] = this.first ? [4, N.peopleSpawn[1]] : N.peopleSpawn;
    for (let t = 0; t < 25; t++) {
      const e = net.sidewalkEdges[pick(this.walkCum, Math.random() * net.totalLength)];
      const u = Math.random();
      const A = net.nodes[e.a], B = net.nodes[e.b];
      const q = { x: A.x + (B.x - A.x) * u, z: A.z + (B.z - A.z) * u };
      const d = dist(q, ctx.focus);
      if (d < rmin || d > rmax) continue;
      if (!this.first && this.visible(q.x, q.z, 1.5)) continue;
      if (this.people.some((o) => o !== p && o.active && dist(o.pos, q) < 1.5)) continue;
      p.spawn(net, e, u, this.world);
      this.peopleMeshes.setColors(p.slot, p.colors);
      return true;
    }
    return false;
  }

  // circles the player (or the player's car) must not walk/drive through
  circlesNear(x, z, radius, withPeople = true) {
    const out = [];
    for (const v of this.vehicles) {
      if (!v.active || Math.abs(v.x - x) > radius || Math.abs(v.z - z) > radius) continue;
      out.push(...v.circles);
    }
    if (withPeople) {
      for (const p of this.people) {
        if (p.active && Math.abs(p.pos.x - x) < radius && Math.abs(p.pos.z - z) < radius) out.push(p.circle);
      }
    }
    return out;
  }

  // ------------------------------------------------------------ instances
  draw() {
    const P = CONFIG.npc.people, sh = this.shadows, pm = this.peopleMeshes;
    sh.begin();
    for (const kind of KINDS) {
      const meshes = this.meshes[kind];
      for (const v of this.vehicles) {
        if (v.kind !== kind) continue;
        if (!v.active) {
          meshes.setMatrix(v.slot, HIDDEN);
          if (v.rider !== undefined) pm.set(v.rider, HIDDEN, POSE0);
          continue;
        }
        _e.set(0, v.heading, v.roll);
        _m.compose(_v.set(v.x, v.y, v.z), _q.setFromEuler(_e), ONE);
        meshes.setMatrix(v.slot, _m);
        sh.push(v.x, v.y, v.z, v.heading, v.K.width * 0.62, v.K.length * 0.55);
        if (v.rider !== undefined) {
          const S = SEATS[kind];
          _root.copy(_m).multiply(_m2.makeTranslation(0, S.y - PERSON_HIP, S.z));
          const pose = kind === 'moto'
            ? { legL: -0.8, legR: -0.8, armL: -1.1, armR: -1.1, lean: S.lean }
            : { legL: -1.05 + 0.45 * Math.sin(v.pedal), legR: -1.05 - 0.45 * Math.sin(v.pedal), armL: -1.0, armR: -1.0, lean: S.lean };
          pm.set(v.rider, _root, pose);
        }
      }
      meshes.finish(meshes.count);
    }
    const swing = THREE.MathUtils.degToRad(P.swingDeg);
    for (const p of this.people) {
      if (!p.active) { pm.set(p.slot, HIDDEN, POSE0); continue; }
      const kb = p.kb, piv = CONFIG.knockback.pivot * p.scale;
      _m.makeRotationY(p.heading).setPosition(p.pos.x, p.y + kb.air + kb.lift * p.scale, p.pos.z);
      if (kb.tilt) _m.multiply(_m2.makeTranslation(0, piv, 0)).multiply(_m3.makeRotationX(kb.tilt)).multiply(_m2.makeTranslation(0, -piv, 0));
      _m.scale(_v.set(p.scale, p.scale, p.scale));
      const sw = Math.sin(p.phase) * swing * p.swing;
      pm.set(p.slot, _m, kb.active ? kb.pose(_pose) : { legL: sw, legR: -sw, armL: -sw * 0.8, armR: sw * 0.8, lean: 0 });
      sh.push(p.pos.x, p.y, p.pos.z, 0, 0.42 * p.scale, 0.42 * p.scale);
    }
    pm.finish(pm.count);
    sh.finish();
  }
}

const ONE = new THREE.Vector3(1, 1, 1);
const POSE0 = { legL: 0, legR: 0, armL: 0, armR: 0, lean: 0 };

function riderColors() {
  const P = CONFIG.npc.people;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  return { shirt: pick(P.shirts), pants: pick(P.pants), skin: pick(P.skins), hair: pick(P.hair) };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function cumulative(lengths) {
  const out = [];
  let s = 0;
  for (const l of lengths) { s += l; out.push(s); }
  return out;
}

// index i with cum[i-1] <= x < cum[i]
function pick(cum, x) {
  let lo = 0, hi = cum.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] <= x) lo = mid + 1; else hi = mid; }
  return lo;
}
