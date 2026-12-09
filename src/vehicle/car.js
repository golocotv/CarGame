// Any drivable vehicle (your own car, or a car/taxi/pickup/bus/ambulance/truck/moto/bike taken from traffic).
// Arcade bicycle model on the XZ plane with lateral grip (handbrake = low rear grip, drifts).
// Handling: CONFIG.car, overridden per kind by CONFIG.drive.kinds; size and collision from CONFIG.npc.kinds.
// Collision: circles along the body against the static world; slide along walls, lose speed on impact.
// heading h: forward = (sin h, cos h); left = (cos h, -sin h).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { CarModel } from './carModel.js';
import { vehicleModel, sirenPhase, tintVehicle } from '../npc/models.js';
import { pushCircle } from '../collision.js';
import { Headlights } from './headlights.js';

const ROAD_KINDS = new Set(['primary', 'secondary', 'tertiary', 'residential', 'living_street', 'unclassified']);

export class Car {
  // kind: 'own' (your car, with spinning wheels) or a traffic kind; paint: body color;
  // slot: player number (your car is parked in your own spot); at: {x, z, heading, speed} to start there
  constructor(world, city, { kind = 'own', paint = CONFIG.car.color, slot = 0, at = null } = {}) {
    this.world = world;
    this.city = city;
    this.kind = kind;
    this.paint = paint;
    this.C = driveSpec(kind);
    this.twoWheel = !!this.C.twoWheel;
    if (kind === 'own') {
      this.model = new CarModel(paint);
      this.object = this.model.group;
    } else {
      this.model = null;
      this.object = new THREE.Group();
      this.body = vehicleModel(kind, paint); // leans (two-wheelers), pitches and rolls
      this.object.add(this.body);
      this.shadow = shadowMesh(this.C);
      this.object.add(this.shadow);
    }
    this.lights = new Headlights(this.C.size, this.twoWheel);
    (this.body || this.model.body).add(this.lights.group);
    this.pos = { x: 0, z: 0 };
    this.heading = 0;
    this.vel = { x: 0, z: 0 };
    this.steer = 0;
    this.speed = 0; // signed, along heading
    this.y = 0; this.pitch = 0; this.roll = 0; this.lean = 0;
    this.air = 0; this.vy = 0; this.airT = 0; this.spun = 0; this.airPitch = 0; this.rampY = 0; this.rampPitch = 0; this.slip = 0;
    this.time = 0;
    if (at) {
      this.pos.x = at.x; this.pos.z = at.z; this.heading = at.heading;
      this.vel.x = Math.sin(at.heading) * (at.speed || 0); this.vel.z = Math.cos(at.heading) * (at.speed || 0);
      this.speed = at.speed || 0;
      this.y = world.groundAt(at.x, at.z, CONFIG.ground.layers.road);
      this.sync(0);
    } else {
      const S = CONFIG.car.spawnNear;
      this.placeAtStreet(S.x, S.z, true, slot * CONFIG.net.carSpacing);
    }
  }

  // show the body in this color (a THREE.Color; used while it's being painted)
  tint(c) {
    if (this.model) this.model.paintMaterial.color.copy(c);
    else tintVehicle(this.body, this.kind, c);
  }

  setPaint(hex) {
    this.paint = hex;
    this.tint(new THREE.Color(hex));
  }

  dispose() {
    this.object.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
  }

  // can someone standing at (x, z) get in? (close to the body)
  reachable(x, z) {
    return this.circles().some((c) => Math.hypot(c.x - x, c.z - z) - c.r < CONFIG.drive.enterReach);
  }

  // ------------------------------------------------------------ geometry
  fwd(h = this.heading) { return { x: Math.sin(h), z: Math.cos(h) }; }
  left(h = this.heading) { return { x: Math.cos(h), z: -Math.sin(h) }; }

  circles() {
    const f = this.fwd(), r = this.C.collisionRadius;
    return this.C.collisionCircles.map((o) => ({ x: this.pos.x + f.x * o, z: this.pos.z + f.z * o, r }));
  }

  doorPosition() {
    const D = this.C.doorOffset, f = this.fwd(), l = this.left();
    return { x: this.pos.x + l.x * D.x + f.x * D.z, z: this.pos.z + l.z * D.x + f.z * D.z };
  }

  // where the player gets out: driver (left) side first, then right, then behind; null if all blocked
  exitPoint(radius) {
    const C = this.C, f = this.fwd(), l = this.left();
    const spots = [[C.exitOffset, C.doorOffset.z], [-C.exitOffset, C.doorOffset.z], [0, -C.size.length / 2 - 0.8]];
    for (const [side, along] of spots) {
      const p = { x: this.pos.x + l.x * side + f.x * along, z: this.pos.z + l.z * side + f.z * along };
      if (!this.world.blocked(p.x, p.z, radius)) return p;
    }
    return null;
  }

  fits(x, z, h) {
    const f = this.fwd(h), r = this.C.collisionRadius;
    return this.C.collisionCircles.every((o) => !this.world.blocked(x + f.x * o, z + f.z * o, r, true));
  }

  // Put the car on the nearest street to (x, z): at the right-hand curb when parking, else on the center line.
  placeAtStreet(x, z, park, base = 0) {
    const near = nearestStreet(this.city, x, z);
    if (!near) return false;
    const C = this.C;
    for (const step of [0, 5, -5, 10, -10, 15, -15, 20, -20, 30, -30]) {
      const shift = base + step;
      for (const flip of [0, Math.PI]) {
        let h = near.angle + flip;
        if (!park) { // keep roughly the current direction when resetting
          const d = Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading));
          if (Math.abs(d) > Math.PI / 2) continue;
        }
        const f = this.fwd(h), l = this.left(h);
        const side = park ? -(near.w / 2 - C.size.width / 2 - 0.25) : 0; // right = -left
        const px = near.x + f.x * shift + l.x * side, pz = near.z + f.z * shift + l.z * side;
        if (this.fits(px, pz, h)) {
          this.pos.x = px; this.pos.z = pz; this.heading = h;
          this.vel.x = this.vel.z = 0; this.speed = 0; this.steer = 0;
          this.y = this.world.groundAt(px, pz, CONFIG.ground.layers.road);
          this.sync(0);
          return true;
        }
      }
    }
    return false;
  }

  reset() {
    this.air = 0; this.vy = 0; this.rampY = 0;
    this.placeAtStreet(this.pos.x, this.pos.z, false) || this.placeAtStreet(this.pos.x, this.pos.z, true);
  }

  // ------------------------------------------------------------- physics
  // ctl: {throttle, brake, steer (-1 left .. 1 right), handbrake} or null when nobody is driving
  // dynamic: moving circles {x, z, r} that aren't in the static world (NPC vehicles)
  update(dt, ctl, dynamic = []) {
    this.dynamic = dynamic;
    this.time += dt;
    const C = this.C;
    const f0 = this.fwd(), l0 = this.left();
    let s = this.vel.x * f0.x + this.vel.z * f0.z;
    const lat = this.vel.x * l0.x + this.vel.z * l0.z;
    this.safe = { x: this.pos.x, z: this.pos.z, h: this.heading };
    if (this.air > 0 || this.vy > 0) { // flying off a ramp: no grip, no gas; steering spins you (see stunt)
      this.slip = 0;
      this.moveWithCollision(dt);
      this.speed = this.vel.x * f0.x + this.vel.z * f0.z;
      this.stunt(dt, ctl);
      this.sync(dt);
      return;
    }

    // longitudinal
    const towardZero = (v, amount) => (Math.abs(v) <= amount ? 0 : v - Math.sign(v) * amount);
    const throttle = ctl?.throttle ?? 0, brake = ctl?.brake ?? 0, hand = ctl?.handbrake ?? false;
    if (!ctl) s = towardZero(s, C.brake * dt);
    else if (throttle > 0 && brake === 0) s = s < -0.05 ? Math.min(0, s + C.brake * dt) : Math.min(C.topSpeed, s + C.accel * throttle * dt);
    else if (brake > 0 && throttle === 0) s = s > 0.05 ? Math.max(0, s - C.brake * dt) : Math.max(-C.reverseTopSpeed, s - C.reverseAccel * brake * dt);
    else s = towardZero(s, C.coast * dt);
    if (hand) s = towardZero(s, C.handbrakeDecel * dt);

    // steering with speed-dependent lock and asymmetric response
    const speedT = Math.min(Math.abs(s) / C.topSpeed, 1);
    const maxSteer = THREE.MathUtils.degToRad(C.maxSteerDeg) * THREE.MathUtils.lerp(1, C.steerAtTopSpeed, speedT);
    const target = -(ctl?.steer ?? 0) * maxSteer;
    const turningIn = Math.abs(target) > Math.abs(this.steer) && Math.sign(target) === Math.sign(this.steer || target);
    const rate = THREE.MathUtils.degToRad(C.maxSteerDeg) / (turningIn ? C.steerInTime : C.steerOutTime);
    this.steer += THREE.MathUtils.clamp(target - this.steer, -rate * dt, rate * dt);

    // yaw, then re-split velocity in the new frame and damp the sideways part (grip)
    const vx = f0.x * s + l0.x * lat, vz = f0.z * s + l0.z * lat;
    this.heading += (s * Math.tan(this.steer) / C.wheelbase) * (hand ? C.handbrakeYawBoost : 1) * dt;
    const f1 = this.fwd(), l1 = this.left();
    const s1 = vx * f1.x + vz * f1.z;
    const lat1 = (vx * l1.x + vz * l1.z) * Math.exp(-(hand ? C.handbrakeGrip : C.grip) * dt);
    this.vel.x = f1.x * s1 + l1.x * lat1;
    this.vel.z = f1.z * s1 + l1.z * lat1;
    this.slip = Math.abs(lat1); // sliding sideways (tire smoke)

    this.moveWithCollision(dt);
    this.speed = this.vel.x * f1.x + this.vel.z * f1.z;
    this.stunt(dt, ctl);
    this.sync(dt);
  }

  // ramps (world/ramps.js): up the slope, off the lip into the air, steer to spin, land.
  // this.landed is set on the frame you touch down: {t: airtime (s), spins: whole turns}
  stunt(dt, ctl) {
    const R = CONFIG.ramps;
    this.landed = null;
    if (this.air > 0 || this.vy > 0) {
      this.vy -= R.gravity * dt;
      this.air += this.vy * dt;
      this.airT += dt;
      const spin = -(ctl?.steer ?? 0) * R.spinRate * dt;
      this.heading += spin;
      this.spun += spin;
      this.airPitch += (-0.2 - this.airPitch) * Math.min(1, dt * 1.6);
      if (this.air <= 0) {
        this.air = 0; this.vy = 0;
        this.landed = { t: this.airT, spins: Math.floor(Math.abs(this.spun) / (Math.PI * 2) + 0.2) };
        // land facing the way you're moving (so a half-spin doesn't send you backwards)
        const v = Math.hypot(this.vel.x, this.vel.z), f = this.fwd();
        if (v > 1 && (this.vel.x * f.x + this.vel.z * f.z) < 0) { this.vel.x *= -0.3; this.vel.z *= -0.3; }
      }
      this.rampY = 0;
      return;
    }
    const at = this.ramps?.at(this.pos.x, this.pos.z);
    if (at) {
      const along = Math.sin(at.ramp.h) * this.vel.x + Math.cos(at.ramp.h) * this.vel.z;
      this.rampY = at.height;
      this.rampPitch = Math.atan2(R.height, R.length) * Math.cos(this.heading - at.ramp.h);
      this.lastRamp = { u: at.u, along };
    } else {
      const L = this.lastRamp;
      if (L && L.u > 0.8 && L.along > R.minSpeed) { // off the lip: fly
        this.air = R.height;
        this.vy = L.along * (R.height / R.length) * R.launch + R.pop;
        this.airT = 0; this.spun = 0;
        this.airPitch = this.rampPitch || 0;
      }
      this.rampY = 0; this.rampPitch = 0;
      this.lastRamp = null;
    }
  }

  // how high the body is above the ground (ramp surface + flight)
  get lift() { return (this.rampY || 0) + (this.air || 0); }

  moveWithCollision(dt) {
    const C = this.C;
    const dx = this.vel.x * dt, dz = this.vel.z * dt;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (C.collisionRadius * 0.4)));
    const push = { x: 0, z: 0 };
    for (let i = 0; i < steps; i++) {
      const prev = { x: this.pos.x, z: this.pos.z };
      this.pos.x += dx / steps;
      this.pos.z += dz / steps;
      const p = this.resolve();
      push.x += p.x; push.z += p.z;
      // wedged into a gap narrower than the car: pushes fight each other. Never allow that:
      // go back to the last valid spot (and heading, if turning caused it) and stop.
      if (!this.fitsLoose()) {
        this.pos.x = prev.x; this.pos.z = prev.z;
        if (!this.fitsLoose()) { this.pos.x = this.safe.x; this.pos.z = this.safe.z; this.heading = this.safe.h; }
        this.vel.x = this.vel.z = 0;
        return;
      }
    }
    const pl = Math.hypot(push.x, push.z);
    if (pl < 1e-5) return;
    // hit something: drop the velocity going into it and lose speed (more for a head-on hit)
    const n = { x: push.x / pl, z: push.z / pl };
    const vn = this.vel.x * n.x + this.vel.z * n.z;
    if (vn >= 0) return;
    const v = Math.hypot(this.vel.x, this.vel.z);
    const loss = C.impactSpeedLoss * Math.min(1, -vn / (v + 1e-6));
    this.vel.x = (this.vel.x - n.x * vn) * (1 - loss);
    this.vel.z = (this.vel.z - n.z * vn) * (1 - loss);
  }

  // still overlapping after resolve? (small tolerance for numeric residue)
  fitsLoose() {
    return this.circles().every((c) => !this.world.blocked(c.x, c.z, c.r * 0.9, true));
  }

  // push the whole car out of the world; returns the total displacement applied
  resolve() {
    const total = { x: 0, z: 0 };
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const c of this.circles()) {
        const q = { x: c.x, z: c.z };
        this.world.resolve(q, c.r, true);
        if (this.dynamic) for (const o of this.dynamic) pushCircle(q, c.r, o);
        const px = q.x - c.x, pz = q.z - c.z;
        if (px * px + pz * pz > 1e-10) {
          this.pos.x += px; this.pos.z += pz;
          total.x += px; total.z += pz;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return total;
  }

  // ----------------------------------------------------------- visuals
  sync(dt) {
    const C = this.C, f = this.fwd(), l = this.left();
    const g = (x, z) => this.world.groundAt(x, z, CONFIG.ground.layers.road);
    const hb = C.wheelbase / 2, ht = Math.max(C.track, 0.3) / 2;
    const yf = g(this.pos.x + f.x * hb, this.pos.z + f.z * hb), yr = g(this.pos.x - f.x * hb, this.pos.z - f.z * hb);
    const yl = g(this.pos.x + l.x * ht, this.pos.z + l.z * ht), yrt = g(this.pos.x - l.x * ht, this.pos.z - l.z * ht);
    const k = dt > 0 ? 1 - Math.exp(-C.suspensionRate * dt) : 1;
    this.y += ((yf + yr) / 2 - this.y) * k;
    const extra = this.air > 0 ? this.airPitch : this.rampPitch || 0; // ramp slope / nose in the air
    this.pitch += (Math.atan2(yf - yr, C.wheelbase) + extra - this.pitch) * (this.air > 0 ? 1 : k);
    this.roll += ((this.twoWheel ? 0 : Math.atan2(yl - yrt, ht * 2)) - this.roll) * k;
    if (this.twoWheel && dt > 0) { // lean into turns: tan(lean) = v * yawRate / g
      const yawRate = (this.speed * Math.tan(this.steer)) / C.wheelbase;
      const max = THREE.MathUtils.degToRad(CONFIG.drive.maxLeanDeg);
      const target = -THREE.MathUtils.clamp(Math.atan((this.speed * yawRate) / 9.8), -max, max);
      this.lean += (target - this.lean) * (1 - Math.exp(-6 * dt));
    }
    this.lights.update(dt);
    this.object.position.set(this.pos.x, this.y + this.lift, this.pos.z);
    const sh = this.shadow || this.model?.shadow;
    if (sh) { sh.position.y = 0.01 - this.lift; sh.visible = this.lift < 8; } // the shadow stays on the ground
    this.object.rotation.y = this.heading;
    if (this.model) this.model.pose(dt, this.steer, this.speed, this.pitch, this.roll, 0);
    else {
      this.body.rotation.set(-this.pitch, 0, this.roll + this.lean);
      const siren = this.body.userData.siren;
      if (siren) { const ph = sirenPhase(this.time); siren.forEach((m, i) => { m.visible = ph === i; }); }
    }
  }
}

// Nearest point on a drivable street center line: {x, z, angle (heading along the street), w}
export function nearestStreet(city, x, z) {
  let best = null, bd = Infinity;
  for (const s of city.streets) {
    if (!ROAD_KINDS.has(s.kind)) continue;
    for (let i = 0; i < s.pts.length - 1; i++) {
      const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1];
      const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
      if (L2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2));
      const px = ax + ex * t, pz = az + ez * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bd) { bd = d; best = { x: px, z: pz, angle: Math.atan2(ex, ez), w: s.w }; }
    }
  }
  return best;
}

// Handling and size of a drivable kind ('own' = your car: CONFIG.car as is)
export function driveSpec(kind) {
  if (kind === 'own') return { ...CONFIG.car, cam: {} };
  const K = CONFIG.npc.kinds[kind], D = CONFIG.drive.kinds[kind] || {};
  const spec = {
    ...CONFIG.car, ...D,
    size: { length: K.length, width: K.width, height: K.height },
    collisionCircles: K.circles, collisionRadius: K.radius,
    cam: D.cam || {},
  };
  if (D.track === undefined) spec.track = K.width - 0.17;
  if (D.wheelbase === undefined) spec.wheelbase = Math.min(CONFIG.car.wheelbase, K.length * 0.6);
  spec.doorOffset = { x: K.width / 2 + 0.1, z: spec.twoWheel ? 0 : K.length * 0.12 };
  spec.exitOffset = K.width / 2 + 0.7;
  spec.shadow = { width: K.width + 0.45, length: K.length + 0.6, opacity: CONFIG.car.shadow.opacity };
  return spec;
}

function shadowMesh(C) {
  const S = C.shadow;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(S.width, S.length).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: S.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20 }),
  );
  m.position.y = 0.01;
  return m;
}
