// NPC vehicle: follows lanes on the road graph (no physics). It slows for corners, takes turns at
// crossings one vehicle at a time (a lock per crossing), and brakes for anything in its path.
// If the player's car (or the player) blocks the lane for a while, it squeezes past on the left.
import { CONFIG } from '../config.js';
import { polyLength, sampleAt } from './roadnet.js';

const _p = {}, _q = {};

export class Vehicle {
  constructor(kind, slot) {
    this.kind = kind;
    this.K = CONFIG.npc.kinds[kind];
    this.slot = slot; // index among vehicles of this kind (instance index)
    this.active = false;
    this.halfLen = this.K.length / 2;
    this.x = 0; this.z = 0; this.y = 0.02; this.heading = 0; this.roll = 0; this.v = 0;
    this.circles = this.K.circles.map(() => ({ x: 0, z: 0, r: this.K.radius, owner: this, type: 'npc', speed: 0 }));
    this.locks = [];
    this.pedal = 0;
  }

  spawn(net, lane, along) {
    this.release(net);
    const K = this.K, N = CONFIG.npc;
    this.net = net;
    this.cruise = K.speed[0] + Math.random() * (K.speed[1] - K.speed[0]);
    this.turnSpeed = Math.min(N.turnSpeed, this.cruise);
    this.pieces = [];
    this.pushLane(lane);
    this.s = Math.max(0, Math.min(along, this.pieces[0].len));
    this.v = this.laneSpeed(lane) * 0.7;
    this.shift = 0; this.shiftTarget = 0; this.passT = 0; this.passObs = null;
    this.stuckT = 0;
    this.stop = null; // pulling over: {dist (m left to the stop), hold (s)}
    this.odo = 0;
    this.nextStop = K.stops ? rand(K.stops.every) : Infinity;
    this.yielding = false;
    this.color = K.colors[Math.floor(Math.random() * K.colors.length)];
    this.active = true;
    this.ensureAhead();
    this.place(0, true);
  }

  release(net) {
    for (const l of this.locks) if (net.nodes[l.node].lock === this) net.nodes[l.node].lock = null;
    this.locks = [];
  }

  laneSpeed(lane) {
    return lane.w <= CONFIG.npc.narrowWidth ? Math.min(this.cruise, CONFIG.npc.narrowSpeed) : this.cruise;
  }

  pushLane(lane) {
    const pts = this.net.lanePath(lane, this.K);
    const cum = polyLength(pts);
    this.pieces.push({ pts, cum, len: cum[cum.length - 1], speed: this.laneSpeed(lane), node: -1, lane });
  }

  // keep at least ~60 m of route ahead: connector (turn) + next lane
  ensureAhead() {
    let ahead = -this.s;
    for (const p of this.pieces) ahead += p.len;
    while (ahead < 60) {
      const last = this.pieces[this.pieces.length - 1];
      const next = this.chooseNext(last.lane);
      if (!next) break;
      const nextPts = this.net.lanePath(next, this.K);
      const conn = this.net.connector(last.pts, nextPts);
      const cum = polyLength(conn.pts);
      const t = Math.min(1, conn.angle / (Math.PI / 2));
      const speed = Math.min(this.cruise, this.cruise + (this.turnSpeed - this.cruise) * t);
      const node = this.net.nodes[last.lane.to].deg >= 3 ? last.lane.to : -1;
      this.pieces.push({ pts: conn.pts, cum, len: cum[cum.length - 1], speed, node, lane: null });
      const lcum = polyLength(nextPts);
      this.pieces.push({ pts: nextPts, cum: lcum, len: lcum[lcum.length - 1], speed: this.laneSpeed(next), node: -1, lane: next });
      ahead += cum[cum.length - 1] + lcum[lcum.length - 1];
    }
  }

  chooseNext(lane) {
    const opts = lane.next;
    if (!opts.length) return null;
    const a = lane.pts[lane.pts.length - 2], b = lane.pts[lane.pts.length - 1];
    const din = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const weights = opts.map((m) => {
      const dout = Math.atan2(m.pts[1][0] - m.pts[0][0], m.pts[1][1] - m.pts[0][1]);
      const turn = Math.abs(Math.atan2(Math.sin(dout - din), Math.cos(dout - din)));
      const w = turn < 0.5 ? CONFIG.npc.straightBias : 1;
      return this.K.mainStreets && m.main ? w * CONFIG.npc.mainStreetBias : w;
    });
    let r = Math.random() * weights.reduce((s, w) => s + w, 0);
    for (let i = 0; i < opts.length; i++) if ((r -= weights[i]) <= 0) return opts[i];
    return opts[opts.length - 1];
  }

  // point on the route at distance d from the current position (may be negative); fills out {x, z, dx, dz}
  pointAt(d, out) {
    let s = this.s + d, i = 0;
    while (s > this.pieces[i].len && i < this.pieces.length - 1) { s -= this.pieces[i].len; i++; }
    const p = this.pieces[i];
    return sampleAt(p.pts, p.cum, s, out);
  }

  // ------------------------------------------------------------ driving
  // obstacles: [{x, z, r, owner, type: 'npc'|'ped'|'player', speed}]
  update(dt, obstacles) {
    const N = CONFIG.npc, K = this.K, net = this.net;
    const look = N.lookAhead.base + N.lookAhead.perSpeed * this.v;
    let target = this.pieces[this.pieceIndex()].speed;

    // anything in the path: sample the route ahead (shifted when squeezing past)
    const hit = this.scan(obstacles, look);

    // slower pieces ahead (corners, narrow streets) and the crossing lock.
    // Only the first vehicle in line may reserve a crossing (else the one behind could take it and wait forever).
    let start = -this.s, lockGap = Infinity;
    for (const p of this.pieces) {
      const dStart = start; // distance from our center to the start of piece p
      start += p.len;
      if (start < 0) continue; // already behind us
      if (dStart > look + 20) break;
      if (dStart > 0 && p.speed < target) target = Math.min(target, Math.sqrt(p.speed * p.speed + 2 * K.decel * dStart));
      if (p.node >= 0 && dStart > -this.halfLen && !this.locks.some((l) => l.piece === p) && lockGap === Infinity) {
        const queued = hit && hit.obs.type === 'npc' && hit.gap < dStart - this.halfLen;
        if (!queued && dStart < Math.max(N.lockApproach, (this.v * this.v) / (2 * K.decel)) + this.halfLen) {
          if (net.tryLock(p.node, this)) this.locks.push({ node: p.node, piece: p, since: net.time });
          else lockGap = dStart - this.halfLen - 0.3;
        } else lockGap = -1; // not our turn to ask yet: stop scanning for locks
      }
    }
    if (lockGap !== Infinity && lockGap >= -0.5) target = Math.min(target, lockGap <= 0 ? 0 : Math.sqrt(2 * K.decel * lockGap));
    if (hit) {
      const g = hit.gap - N.followGap;
      target = Math.min(target, g <= 0 ? 0 : Math.sqrt(2 * K.decel * g));
    }
    target = Math.min(target, this.stopping(dt));
    if (this.yielding) target = Math.min(target, N.yieldTo.speed);
    this.squeeze(dt, hit, obstacles);

    // speed
    if (this.v < target) this.v = Math.min(target, this.v + K.accel * dt);
    else this.v = Math.max(target, this.v - K.decel * 2.5 * dt);
    this.stuckT = this.v < 0.2 ? this.stuckT + dt : 0;

    this.s += this.v * dt;
    // drop pieces well behind us (keep a little for the heading), release passed crossings
    while (this.pieces.length > 2 && this.s > this.pieces[0].len + 8) {
      this.s -= this.pieces.shift().len;
    }
    this.releasePassed();
    this.ensureAhead();
    this.place(dt, false);
  }

  pieceIndex() {
    let s = this.s, i = 0;
    while (s > this.pieces[i].len && i < this.pieces.length - 1) { s -= this.pieces[i].len; i++; }
    return i;
  }

  releasePassed() {
    if (!this.locks.length) return;
    let start = -this.s;
    const ends = new Map();
    for (const p of this.pieces) { ends.set(p, start + p.len); start += p.len; }
    this.locks = this.locks.filter((l) => {
      const end = ends.get(l.piece);
      // passed it, or reserved it but stuck before entering (something else blocks us): let others go
      const hold = CONFIG.npc.lockHoldMax;
      const waiting = end !== undefined && end - l.piece.len > this.halfLen * 0.5 && this.stuckT > hold && this.net.time - l.since > hold;
      const passed = end === undefined || end < -this.halfLen - 0.5 || waiting;
      if (passed && this.net.nodes[l.node].lock === this) this.net.nodes[l.node].lock = null;
      return !passed;
    });
  }

  // first obstacle along the route ahead: {gap (m from our front), obs, lat (+ = left of the route)}
  scan(obstacles, look) {
    const N = CONFIG.npc, hw = this.K.width / 2;
    const near = [];
    const reach = look + this.halfLen + 3;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    for (const o of obstacles) {
      if (o.owner === this) continue;
      // a vehicle beside and behind us is its problem, not ours (else two side by side wait for each other)
      if (o.type === 'npc' && (o.owner.x - this.x) * fx + (o.owner.z - this.z) * fz < 0) continue;
      // last resort: two vehicles stuck on each other for a long time stop seeing each other
      if (o.type === 'npc' && this.stuckT > N.gridlockAfter && o.owner.stuckT > N.gridlockAfter) continue;
      const dx = o.x - this.x, dz = o.z - this.z;
      if (dx * dx + dz * dz < reach * reach) near.push(o);
    }
    if (!near.length) return null;
    const step = 1.0;
    for (let d = this.halfLen - 0.4; d <= this.halfLen + look; d += step) {
      this.pointAt(d, _q);
      const lx = _q.dz, lz = -_q.dx; // left of travel
      const px = _q.x + lx * this.shift, pz = _q.z + lz * this.shift;
      for (const o of near) {
        const dx = o.x - px, dz = o.z - pz, lim = hw + o.r + (o.type === 'ped' && o.owner.edge.crossing ? N.pedMargin : 0.15);
        if (dx * dx + dz * dz < lim * lim) {
          return { gap: Math.max(0, d - this.halfLen - o.r), obs: o, lat: dx * lx + dz * lz + this.shift };
        }
      }
    }
    return null;
  }

  // stopped behind the player's car/the player for a while: shift sideways to get past it
  // bus stops, taxis picking someone up, garbage pickups: pull over for a while (returns the speed limit)
  stopping(dt) {
    const K = this.K, N = CONFIG.npc;
    if (!K.stops) return Infinity;
    this.odo += this.v * dt;
    const p = this.pieces[this.pieceIndex()];
    if (!this.stop && this.odo > this.nextStop && p.lane) {
      const left = this.distanceToPieceEnd();
      const brake = (this.v * this.v) / (2 * K.decel) + 3;
      if (left > brake + this.halfLen + 4) this.stop = { dist: brake, hold: rand(K.stops.time) };
    }
    if (!this.stop) return Infinity;
    this.stop.dist -= this.v * dt;
    if (this.stop.dist > 0.2) {
      this.shiftTarget = -this.curbRoom(); // ease toward the curb
      return Math.sqrt(2 * K.decel * Math.max(0, this.stop.dist));
    }
    this.stop.hold -= dt;
    if (this.stop.hold <= 0) { // done: back into the lane
      this.stop = null;
      this.odo = 0;
      this.nextStop = rand(K.stops.every);
      if (!this.passObs) this.shiftTarget = 0;
      return Infinity;
    }
    return 0;
  }

  get holding() { return !!this.stop && this.stop.dist <= 0.2; }

  distanceToPieceEnd() {
    let s = this.s, i = 0;
    while (s > this.pieces[i].len && i < this.pieces.length - 1) { s -= this.pieces[i].len; i++; }
    return this.pieces[i].len - s;
  }

  // how far right we can go before touching the curb
  curbRoom() {
    const p = this.pieces[this.pieceIndex()];
    if (!p.lane) return 0;
    return Math.max(0, p.lane.w / 2 - CONFIG.npc.curbClear * 0.5 - this.K.width / 2 - this.net.offset(p.lane, this.K));
  }

  squeeze(dt, hit, obstacles) {
    const N = CONFIG.npc;
    // pass: the player's car/the player standing in the way, a bus at its stop, or (ambulance) anyone making way
    const o = hit?.obs.owner;
    const passable = hit && this.v < (this.K.siren ? N.yieldTo.speed + 0.5 : 0.5) && (
      (hit.obs.type === 'player' && hit.obs.speed < 0.5) ||
      (hit.obs.type === 'npc' && (o.holding || (this.K.siren && o.yielding))));
    this.passT = passable ? this.passT + dt : Math.max(0, this.passT - dt);
    if (this.yielding && !this.passObs && !this.stop) this.shiftTarget = -this.curbRoom();
    else if (!this.yielding && !this.passObs && !this.stop && this.shiftTarget < 0) this.shiftTarget = 0;
    if (passable && this.passT > (this.K.siren ? 0.3 : N.passAfter)) {
      // pass on the left (+), or on the right (-) if there's room; two-wheelers may swing out into the lane
      const need = this.K.width / 2 + hit.obs.r + 0.3;
      const maxLeft = (hit.obs.type === 'npc' ? N.passMaxShiftWide : N.passMaxShift) + this.K.laneShift;
      const options = [hit.lat + need, hit.lat - need].filter((sh) => sh <= maxLeft && sh >= -0.6);
      if (options.length) {
        this.shiftTarget = options.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
        this.passObs = hit.obs;
      }
    }
    if (this.passObs) { // back to the lane once it's behind us
      this.pointAt(0, _p);
      const along = (this.passObs.x - this.x) * _p.dx + (this.passObs.z - this.z) * _p.dz;
      if (along < -this.halfLen - 2.5 || Math.hypot(this.passObs.x - this.x, this.passObs.z - this.z) > 25) {
        this.passObs = null;
        this.shiftTarget = this.yielding || this.stop ? -this.curbRoom() : 0;
      }
    }
    const rate = 1.0 * dt;
    const next = this.shift + Math.max(-rate, Math.min(rate, this.shiftTarget - this.shift));
    if (next !== this.shift && this.sideClear(next, obstacles)) this.shift = next;
  }

  // would our body at this sideways shift touch another vehicle (e.g. one overtaking us)?
  sideClear(shift, obstacles) {
    const hw = this.K.width / 2;
    for (let d = -this.halfLen; d <= this.halfLen + 0.01; d += this.halfLen) {
      this.pointAt(d, _q);
      const px = _q.x + _q.dz * shift, pz = _q.z - _q.dx * shift;
      for (const o of obstacles) {
        if (o.owner === this || o.type !== 'npc') continue;
        const gl = CONFIG.npc.gridlockAfter;
        if (this.stuckT > gl && o.owner.stuckT > gl * 0.5) continue; // last resort, as in scan()
        const dx = o.x - px, dz = o.z - pz, lim = hw + o.r + 0.1;
        if (dx * dx + dz * dz < lim * lim) {
          // only if moving sideways brings us closer to it
          const cx = _q.x + _q.dz * this.shift, cz = _q.z - _q.dx * this.shift;
          if (dx * dx + dz * dz < (o.x - cx) ** 2 + (o.z - cz) ** 2) return false;
        }
      }
    }
    return true;
  }

  place(dt, snap) {
    this.pointAt(0, _p);
    const lx = _p.dz, lz = -_p.dx;
    this.x = _p.x + lx * this.shift;
    this.z = _p.z + lz * this.shift;
    this.pointAt(-1.2, _q);
    const ax = _q.x, az = _q.z;
    this.pointAt(1.2, _q);
    const h = Math.atan2(_q.x - ax, _q.z - az);
    const prev = this.heading;
    if (snap || !dt) this.heading = h;
    else this.heading += Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading)) * (1 - Math.exp(-12 * dt));
    // two-wheelers lean into turns
    if (dt > 0 && (this.kind === 'moto' || this.kind === 'bike')) {
      const yawRate = Math.atan2(Math.sin(this.heading - prev), Math.cos(this.heading - prev)) / dt;
      const target = -Math.max(-0.45, Math.min(0.45, Math.atan((this.v * yawRate) / 9.8)));
      this.roll += (target - this.roll) * (1 - Math.exp(-6 * dt));
      this.pedal += (this.v * dt / 4.5) * Math.PI * 2;
    }
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.K.circles.forEach((o, i) => {
      const c = this.circles[i];
      c.x = this.x + fx * o; c.z = this.z + fz * o; c.speed = this.v; c.vx = fx * this.v; c.vz = fz * this.v;
    });
  }
}

function rand([a, b]) {
  return a + Math.random() * (b - a);
}
