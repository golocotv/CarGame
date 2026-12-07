// NPC pedestrian: walks the sidewalk graph, crosses streets at corners when no vehicle is coming,
// sometimes stands around. Moves with the same 2D collision as the player and yields to everyone.
import { CONFIG } from '../config.js';
import { Knockback } from '../player/knockback.js';

export class Pedestrian {
  constructor(slot) {
    this.slot = slot;
    this.active = false;
    this.pos = { x: 0, z: 0 };
    this.y = 0.15;
    this.heading = 0;
    this.circle = { x: 0, z: 0, r: CONFIG.npc.people.radius, owner: this, type: 'ped', speed: 0 };
    this.phase = 0;
    this.swing = 0;
    this.kb = new Knockback();
    this.act = null; // reacting to a player: {name: 'wave'|'clap'|'five', t (<0 = about to), dur, x, z (who), slap}
  }

  // stop and wave / clap / high-five toward (x, z)
  react(name, x, z, delay = 0) {
    if (this.kb.active || this.mode === 'flee') return false;
    this.act = { name, t: -delay, dur: CONFIG.emotes.duration[name], x, z, slap: -1 };
    return true;
  }

  // a vehicle moving at (vx, vz) touched us at (dx, dz) away from its circle center
  hit(vx, vz, dx, dz) {
    if (!this.kb.launch(vx, vz, dx, dz)) return false;
    this.heading = this.kb.heading;
    this.idleT = 0;
    this.act = null;
    return true;
  }

  spawn(net, edge, t, world) {
    const P = CONFIG.npc.people;
    this.net = net;
    const flip = Math.random() < 0.5;
    this.setEdge(edge, flip ? edge.b : edge.a);
    this.s = t * edge.len;
    this.lat = (Math.random() - 0.5) * 1.0; // keep to one side of the walking line
    this.speed = P.walkSpeed[0] + Math.random() * (P.walkSpeed[1] - P.walkSpeed[0]);
    this.scale = (P.height[0] + Math.random() * (P.height[1] - P.height[0])) / 1.75;
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    this.colors = { shirt: pick(P.shirts), pants: pick(P.pants), skin: pick(P.skins), hair: pick(P.hair) };
    this.idleT = Math.random() < P.idleFraction ? 15 + Math.random() * 45 : 0;
    if (this.idleT) this.lat = (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.4);
    this.waitT = 0; this.stallT = 0; this.mode = 'walk';
    this.kb = new Knockback();
    this.act = null;
    this.fived = false; // gave this player a high five already (one coin each)
    this.giver = null; this.keep = false; // missions: has a "!" / is waiting for you
    this.desired(this.pos);
    world.resolve(this.pos, this.circle.r);
    this.y = world.groundAt(this.pos.x, this.pos.z, CONFIG.ground.layers.road);
    this.heading = Math.atan2(this.dir.x, this.dir.z) + (this.idleT ? (Math.random() - 0.5) * 3 : 0);
    this.active = true;
    this.sync(0);
  }

  // the driver you took a vehicle from: jumps out at (x, z) and runs away from (ax, az) waving, then calms down
  flee(net, x, z, ax, az, colors, world) {
    const P = CONFIG.npc.people;
    this.net = net;
    this.pos.x = x; this.pos.z = z;
    world.resolve(this.pos, this.circle.r);
    this.prevX = this.pos.x; this.prevZ = this.pos.z;
    this.y = world.groundAt(this.pos.x, this.pos.z, CONFIG.ground.layers.road);
    this.speed = P.walkSpeed[0] + Math.random() * (P.walkSpeed[1] - P.walkSpeed[0]);
    this.scale = (P.height[0] + Math.random() * (P.height[1] - P.height[0])) / 1.75;
    this.colors = colors;
    this.kb = new Knockback();
    this.idleT = 0; this.waitT = 0; this.stallT = 0;
    const d = Math.hypot(x - ax, z - az) || 1;
    this.fleeDir = { x: (x - ax) / d, z: (z - az) / d };
    this.heading = Math.atan2(this.fleeDir.x, this.fleeDir.z);
    this.fleeT = P.fleeTime;
    this.mode = 'flee';
    this.act = null;
    this.giver = null; this.keep = false;
    this.active = true;
    this.circle.x = this.pos.x; this.circle.z = this.pos.z;
  }

  // done running: walk to the nearest sidewalk line and carry on
  calmDown() {
    let best = -1, bd = Infinity;
    this.net.adj.forEach((list, i) => {
      if (!list.length) return;
      const n = this.net.nodes[i], d = (n.x - this.pos.x) ** 2 + (n.z - this.pos.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    const opts = this.net.adj[best].filter((e) => !e.crossing);
    const e = (opts.length ? opts : this.net.adj[best])[0];
    this.setEdge(e, best);
    this.s = 0;
    this.stallT = 0;
    this.mode = e.crossing ? 'wait' : 'walk';
  }

  setEdge(edge, from) {
    this.edge = edge;
    this.from = from;
    this.to = edge.a === from ? edge.b : edge.a;
    const A = this.net.nodes[this.from], B = this.net.nodes[this.to];
    this.dir = { x: (B.x - A.x) / edge.len, z: (B.z - A.z) / edge.len };
  }

  // point on the walking line at the current progress (lat: + = right of travel)
  desired(out) {
    const A = this.net.nodes[this.from];
    const s = Math.max(0, Math.min(this.s, this.edge.len));
    const lat = this.edge.crossing ? this.lat * 0.5 : this.lat;
    out.x = A.x + this.dir.x * s - this.dir.z * lat;
    out.z = A.z + this.dir.z * s + this.dir.x * lat;
    return out;
  }

  // ctx: {vehicles: [{x, z, speed}], world}
  update(dt, ctx) {
    const P = CONFIG.npc.people;
    const before = { x: this.pos.x, z: this.pos.z };
    this.prevX = before.x; this.prevZ = before.z;
    const knocked = this.kb.active;
    const m = this.kb.update(dt); // (also counts down the cooldown)
    if (knocked) { // flying / lying / standing up
      if (m && (m.dx || m.dz)) ctx.world.move(this.pos, m.dx, m.dz, this.circle.r);
      if (!this.kb.active) this.rejoin();
      return;
    }
    if (this.act) { // standing still, reacting to a player
      this.act.t += dt;
      if (this.act.t > this.act.dur) { this.act = null; this.rejoin(); }
      return;
    }
    if (this.mode === 'flee') {
      const run = CONFIG.npc.people.fleeSpeed;
      ctx.world.move(this.pos, this.fleeDir.x * run * dt, this.fleeDir.z * run * dt, this.circle.r);
      // bounced off a wall: turn a bit
      if (Math.hypot(this.pos.x - before.x, this.pos.z - before.z) < run * dt * 0.3) {
        const a = Math.atan2(this.fleeDir.x, this.fleeDir.z) + (Math.random() < 0.5 ? 1 : -1) * 0.8;
        this.fleeDir = { x: Math.sin(a), z: Math.cos(a) };
      }
      this.fleeT -= dt;
      if (this.fleeT <= 0) this.calmDown();
      return;
    }
    if (this.idleT > 0) {
      this.idleT -= dt;
      if (this.idleT <= 0) this.lat = (Math.random() - 0.5) * 1.0;
    } else if (this.mode === 'wait') {
      this.waitT += dt;
      if (this.crossingClear(ctx.vehicles)) this.mode = 'walk';
      else if (this.waitT > P.crossGiveUp) this.pickNext(true);
    } else {
      const D = this.desired({});
      const off = Math.hypot(D.x - this.pos.x, D.z - this.pos.z);
      // only advance along the line while we're close to it (pushed aside = wait)
      // (on a crossing keep going: walk around a vehicle stopped in the way instead of waiting for it)
      const f = this.edge.crossing ? (off < 3 ? 1 : 0) : off < 0.5 ? 1 : off > 1.5 ? 0 : 1.5 - off;
      const v = this.speed * (this.edge.crossing ? 1.15 : 1);
      this.s += v * dt * f;
      this.stallT = f < 0.2 ? this.stallT + dt : 0;
      if (this.stallT > 5) { // blocked: turn around
        this.s = this.edge.len - this.s;
        this.setEdge(this.edge, this.to);
        this.stallT = 0;
      }
      if (this.s >= this.edge.len) this.arrive();
      this.desired(D);
      const dx = D.x - this.pos.x, dz = D.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d > 1e-4) {
        const k = Math.min(1, (v * 1.4 * dt) / d);
        ctx.world.move(this.pos, dx * k, dz * k, this.circle.r);
      }
    }
  }

  // back on our feet: carry on from the nearest point of the line we were walking (we walk back to it)
  rejoin() {
    const A = this.net.nodes[this.from];
    this.s = Math.max(0, Math.min(this.edge.len, (this.pos.x - A.x) * this.dir.x + (this.pos.z - A.z) * this.dir.z));
    this.stallT = 0;
    if (this.mode === 'wait') this.mode = 'walk';
  }

  get knocked() { return this.kb.active; }

  arrive() {
    this.s = this.edge.len;
    if (Math.random() < 0.06) this.idleT = 8 + Math.random() * 20; // stop for a chat
    this.pickNext(false);
  }

  pickNext(avoidCrossing) {
    const P = CONFIG.npc.people;
    const node = this.mode === 'wait' ? this.from : this.to;
    const came = this.edge;
    const all = this.net.adj[node];
    let opts = all.filter((e) => e !== came);
    if (!opts.length) opts = all;
    const cross = opts.filter((e) => e.crossing), side = opts.filter((e) => !e.crossing);
    let pool = side;
    if (!avoidCrossing && cross.length && (Math.random() < P.crossChance || !side.length)) pool = cross;
    if (!pool.length) pool = opts;
    const e = pool[Math.floor(Math.random() * pool.length)];
    this.setEdge(e, node);
    this.s = 0;
    this.mode = e.crossing ? 'wait' : 'walk';
    this.waitT = 0;
  }

  // no vehicle coming, and none standing on the crossing
  crossingClear(vehicles) {
    const P = CONFIG.npc.people;
    const A = this.net.nodes[this.from], B = this.net.nodes[this.to];
    const ex = B.x - A.x, ez = B.z - A.z, L2 = ex * ex + ez * ez;
    for (const v of vehicles) {
      const t = Math.max(0, Math.min(1, ((v.x - A.x) * ex + (v.z - A.z) * ez) / L2));
      const d = Math.hypot(v.x - (A.x + ex * t), v.z - (A.z + ez * t));
      if (v.speed >= 0.8 ? d < P.crossClear : d < v.half + P.crossBlocked) return false; // coming, or parked on the crosswalk
      if (v.waited > P.yieldAfter && d < P.yieldDistance) return false; // it has waited for people long enough: its turn
    }
    return true;
  }

  // after pushes: ground height, heading, walk animation
  sync(dt) {
    const P = CONFIG.npc.people;
    this.moved = Math.hypot(this.pos.x - (this.prevX ?? this.pos.x), this.pos.z - (this.prevZ ?? this.pos.z));
    this.circle.speed = dt > 0 ? this.moved / dt : 0;
    this.circle.x = this.pos.x; this.circle.z = this.pos.z;
    if (!dt) return;
    const g = this.ctxGround ?? this.y;
    this.y += (g - this.y) * (1 - Math.exp(-14 * dt));
    const sp = this.moved / dt;
    if (this.kb.active) { this.swing = 0; return; }
    if (this.act) { // face the player we're reacting to
      const target = Math.atan2(this.act.x - this.pos.x, this.act.z - this.pos.z);
      this.heading += Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading)) * (1 - Math.exp(-8 * dt));
      this.swing += (0 - this.swing) * Math.min(1, dt * 6);
      return;
    }
    if (sp > 0.15 && (this.mode === 'walk' || this.mode === 'flee') && this.idleT <= 0) {
      const target = Math.atan2(this.pos.x - this.prevX, this.pos.z - this.prevZ);
      this.heading += Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading)) * (1 - Math.exp(-8 * dt));
    } else if (this.mode === 'wait') {
      const target = Math.atan2(this.dir.x, this.dir.z);
      this.heading += Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading)) * (1 - Math.exp(-4 * dt));
    }
    this.phase += (this.moved / (P.stride * this.scale)) * Math.PI * 2;
    const amount = sp > 0.15 ? 1 : 0;
    this.swing += (amount - this.swing) * Math.min(1, dt * 6);
  }
}
