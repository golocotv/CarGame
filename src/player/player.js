// On-foot player: camera-relative movement, smoothed velocity and heading, collision, curb steps.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Character } from './character.js';
import { pushCircle } from '../collision.js';
import { Knockback } from './knockback.js';
import { emotePose } from './emotes.js';
import { makeParachute } from './secrets.js';



export class Player {
  constructor(world, spawn, facing, look = null) {
    this.world = world;
    this.character = new Character(look);
    this.object = this.character.group;
    this.pos = { x: spawn.x, z: spawn.z };
    world.resolve(this.pos, CONFIG.player.radius);
    this.y = world.groundAt(this.pos.x, this.pos.z, CONFIG.ground.layers.road);
    this.vel = { x: 0, z: 0 };
    this.heading = facing; // radians; 0 = facing +Z
    this.kb = new Knockback();
    this.jumpY = 0; this.jumpV = 0; // jumping: height above the ground and vertical speed
    this.emote = null; // {name, t, end, target: {x, z} | null, slap: t of the high five or -1}
    // tricks (CONFIG.tricks): the one in progress, its body angles, what this jump has done, how we landed
    this.trick = null; // {kind: back | front | twirl | wall, t, dur}
    this.flip = 0; this.twirl = 0; // radians: forward flip (+) / backflip (-), and a turn around the body
    this.airTricks = []; this.doubled = false;
    this.land = null; // {kind: 'tada' | 'plop', t}
    this.events = { jumped: false, trick: null, landed: null }; // this frame, for main.js (sounds, coins)
    // secrets: moon jump with a parachute, and turning into a giant
    this.moon = null; // {phase: 'up' | 'chute'}
    this.parachute = makeParachute();
    this.character.tumble.add(this.parachute); // (rises with the jump)
    this.size = 1; this.giantT = 0;
    this.sync();
  }

  get knocked() { return this.kb.active; }
  get tilt() { return this.kb.tilt; }
  get lift() { return this.kb.lift; }
  get air() { return this.kb.air + this.jumpY; }
  get jumping() { return this.jumpY > 0 || this.jumpV > 0; }
  get giant() { return this.size > 1.05; }

  // a trick in the air (false if one is already going)
  startTrick(kind) {
    const T = CONFIG.tricks;
    if (this.trick || this.moon) return false;
    this.trick = { kind, t: 0, dur: kind === 'twirl' ? T.twirlTime : T.flipTime };
    if (kind !== 'twirl') this.jumpV = Math.max(this.jumpV, T.flipBoost); // enough air to finish it
    this.events.trick = kind;
    return true;
  }

  // secret: shoot up into the sky and come down under a parachute
  startMoon() {
    if (this.knocked) return false;
    this.emote = null; this.trick = null; this.flip = this.twirl = 0; this.land = null;
    this.jumpV = Math.sqrt(2 * CONFIG.player.jumpGravity * CONFIG.tricks.moon.height);
    this.moon = { phase: 'up' };
    this.airTricks = []; this.doubled = true;
    return true;
  }

  // secret: a giant for a while
  startGiant() { this.giantT = CONFIG.tricks.giant.time; }

  // a wall right in front (to kick off it): the direction to it, or null
  wallAhead() {
    const T = CONFIG.tricks, r = CONFIG.player.radius;
    const v = Math.hypot(this.vel.x, this.vel.z);
    const dirs = [{ x: Math.sin(this.heading), z: Math.cos(this.heading) }];
    if (v > 0.5) dirs.push({ x: this.vel.x / v, z: this.vel.z / v });
    return dirs.find((d) => this.world.blocked(this.pos.x + d.x * T.wallReach, this.pos.z + d.z * T.wallReach, r)) || null;
  }

  // touched down: how did it go?
  onLand() {
    const tricks = this.airTricks;
    const moon = !!this.moon;
    if (this.trick) { // still mid-flip: plop on your bottom
      this.land = { kind: 'plop', t: 0 };
      this.events.landed = { tricks, clean: false, moon };
    } else if (tricks.length || moon) {
      this.land = { kind: 'tada', t: 0 };
      this.events.landed = { tricks, clean: true, moon };
    }
    this.trick = null; this.flip = this.twirl = 0;
    this.airTricks = []; this.doubled = false;
    if (moon) { this.moon = null; this.parachute.visible = false; this.world.resolve(this.pos, CONFIG.player.radius); }
  }

  // hit by a vehicle moving at (vx, vz); (dx, dz) points from it to us
  hit(vx, vz, dx, dz) {
    if (!this.kb.launch(vx, vz, dx, dz)) return false;
    this.heading = this.kb.heading;
    this.vel.x = this.vel.z = 0;
    this.jumpY = this.jumpV = 0;
    this.emote = null;
    return true;
  }

  // start an emote (see emotes.js); target: someone to face (high five). False if we can't right now.
  startEmote(name, target = null) {
    if (this.knocked || this.jumping) return false;
    this.emote = { name, t: 0, end: CONFIG.emotes.duration[name], target, slap: -1 };
    return true;
  }

  // input: {forward, right, fast, jump}; camYaw: follow-camera yaw (radians);
  // obstacles: moving circles {x, z, r} that aren't in the static world (the car)
  update(dt, input, camYaw, obstacles = []) {
    const C = CONFIG.player;
    const knocked = this.kb.active;
    const m = this.kb.update(dt); // (also counts down the cooldown)
    if (knocked) { // flying / lying / standing up: no control
      if (m) this.world.move(this.pos, m.dx, m.dz, C.radius);
      const ground = this.world.groundAt(this.pos.x, this.pos.z, CONFIG.ground.layers.road);
      this.y += (ground - this.y) * (1 - Math.exp(-C.stepRate * dt));
      this.character.setPose(this.kb.active ? this.kb.pose({}) : null);
      this.sync();
      return;
    }
    // camera-relative directions on the ground plane
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let mx = fx * input.forward + rx * input.right;
    let mz = fz * input.forward + rz * input.right;
    const mag = Math.hypot(mx, mz);
    if (mag > 1) { mx /= mag; mz /= mag; }
    const T = CONFIG.tricks;
    if (this.land) { this.land.t += dt; if (this.land.t > (this.land.kind === 'plop' ? T.plopTime : T.tadaTime)) this.land = null; }
    const plop = this.land?.kind === 'plop';
    if (plop) { mx = mz = 0; } // sitting on the ground for a moment
    const E = this.emote;
    if (E) { // moving or jumping ends an emote
      E.t += dt;
      if (mag > 0.1 || input.jump || E.t > E.end) this.emote = null;
    }

    // giant: growing and shrinking; big steps
    const G = T.giant;
    if (this.giantT > 0) this.giantT -= dt;
    this.size += ((this.giantT > 0 ? G.scale : 1) - this.size) * (1 - Math.exp(-G.grow * dt));
    if (Math.abs(this.size - 1) < 0.002) this.size = 1;
    this.character.group.scale.setScalar(this.size);
    const big = 1 + (G.speed - 1) * (this.size - 1) / (G.scale - 1);
    const moving = plop ? 0 : Math.min(mag, 1);
    const speed = this.moon?.phase === 'chute' ? T.moon.glide * moving : (input.fast ? C.runSpeed : C.walkSpeed) * moving * big;
    // jump: straight up from the ground (running: a front flip); again in the air: double jump with a twirl,
    // or a wall flip next to a wall; E (or a swipe on the phone) in the air: a flip
    this.events.jumped = false; this.events.trick = null; this.events.landed = null;
    if (input.jump && !plop) {
      if (!this.jumping) {
        const running = input.fast && Math.hypot(this.vel.x, this.vel.z) > C.runSpeed * 0.6;
        this.jumpV = Math.sqrt(2 * C.jumpGravity * C.jumpHeight);
        this.airTricks = []; this.doubled = false;
        this.events.jumped = true;
        if (running) this.startTrick('front');
      } else if (!this.moon && !this.doubled && !this.trick) {
        this.doubled = true;
        const wall = this.wallAhead();
        if (wall) { // kick off the wall and flip away from it
          this.vel.x = -wall.x * T.wallPush; this.vel.z = -wall.z * T.wallPush;
          this.heading = Math.atan2(-wall.x, -wall.z);
          this.startTrick('wall');
        } else {
          this.jumpV = Math.max(this.jumpV, T.doubleJump);
          this.startTrick('twirl');
        }
        this.events.jumped = true;
      }
    }
    if (this.jumping && (input.interact || input.swipe) && !this.trick) this.startTrick(input.swipe === 'down' ? 'front' : 'back');
    const air = this.jumping ? (this.moon?.phase === 'chute' ? 1 : this.trick?.kind === 'wall' ? 0 : C.airControl) : 1;
    const k = (1 - Math.exp(-C.accel * dt)) * air;
    const tx = mag > 0.01 ? (mx / Math.max(mag, 1e-6)) * speed : 0;
    const tz = mag > 0.01 ? (mz / Math.max(mag, 1e-6)) * speed : 0;
    this.vel.x += (tx - this.vel.x) * k;
    this.vel.z += (tz - this.vel.z) * k;

    const before = { x: this.pos.x, z: this.pos.z };
    const high = this.moon && this.jumpY > 1.5; // up in the sky: over the roofs
    if (high) { this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; } else this.world.move(this.pos, this.vel.x * dt, this.vel.z * dt, C.radius);
    if (obstacles.length && !high) {
      for (const o of obstacles) pushCircle(this.pos, C.radius, o);
      this.world.resolve(this.pos, C.radius);
    }
    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    // walls eat velocity: keep only what actually happened (slide, no build-up against walls)
    if (dt > 0 && !high && this.trick?.kind !== 'wall') {
      this.vel.x = (this.pos.x - before.x) / dt;
      this.vel.z = (this.pos.z - before.z) / dt;
    }

    const face = this.emote?.target;
    if (face) {
      const target = Math.atan2(face.x - this.pos.x, face.z - this.pos.z);
      const d = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
      this.heading += d * (1 - Math.exp(-CONFIG.emotes.turnRate * dt));
    } else if (mag > 0.01 && !plop && this.trick?.kind !== 'wall') {
      const target = Math.atan2(mx, mz);
      let d = target - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * (1 - Math.exp(-C.turnRate * dt));
    }

    const ground = this.world.groundAt(this.pos.x, this.pos.z, CONFIG.ground.layers.road);
    this.y += (ground - this.y) * (1 - Math.exp(-C.stepRate * dt));

    if (this.jumping) {
      if (this.moon?.phase === 'chute') this.jumpV = -T.moon.fall; // floating down
      else this.jumpV -= C.jumpGravity * dt;
      this.jumpY += this.jumpV * dt;
      if (this.moon?.phase === 'up' && this.jumpV <= 0) { this.moon.phase = 'chute'; this.parachute.visible = true; }
      const tr = this.trick;
      if (tr) {
        tr.t += dt;
        const u = Math.min(1, tr.t / tr.dur), e = u * u * (3 - 2 * u);
        if (tr.kind === 'twirl') this.twirl = e * Math.PI * 2;
        else this.flip = (tr.kind === 'front' ? 1 : -1) * e * Math.PI * 2;
        if (u >= 1) { this.airTricks.push(tr.kind); this.trick = null; this.flip = this.twirl = 0; }
      }
      if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; this.onLand(); }
    }
    if (this.jumping) this.character.setPose(this.moon?.phase === 'chute' ? CHUTE_POSE : this.trick ? T.tuckPose : C.jumpPose);
    else if (this.land) this.character.setPose(plop ? T.plopPose : T.tadaPose);
    else if (this.emote) this.character.setPose(emotePose(this.emote.name, this.emote.t, this.emote.slap >= 0 ? this.emote.t - this.emote.slap : -1));
    else this.character.animate(dt, moved / Math.max(dt, 1e-6), moved);
    this.sync();
  }

  placeAt(x, z, heading) {
    this.pos.x = x; this.pos.z = z;
    this.world.resolve(this.pos, CONFIG.player.radius);
    this.y = this.world.groundAt(x, z, CONFIG.ground.layers.road);
    this.vel.x = this.vel.z = 0;
    this.jumpY = this.jumpV = 0;
    this.emote = null;
    this.trick = null; this.flip = this.twirl = 0; this.land = null;
    if (this.moon) { this.moon = null; this.parachute.visible = false; }
    this.heading = heading;
    this.sync();
  }

  sync() {
    const kb = this.kb;
    const drop = this.land?.kind === 'plop' ? CONFIG.tricks.plopDrop : 0;
    // (the body's offsets are inside the scaled group: divide by the size so a giant jumps as high as anyone)
    poseBody(this.character, this.pos.x, this.y, this.pos.z, this.heading + this.twirl,
      { tilt: kb.tilt + this.flip, lift: kb.lift, air: (kb.air + this.jumpY - drop) / this.size });
  }

  get position() { // (follows the body up when flying or on a moon jump, so the camera does too; not for a jump, so the jump shows)
    return new THREE.Vector3(this.pos.x, this.y + this.kb.air + (this.moon ? this.jumpY : 0), this.pos.z);
  }
}

const CHUTE_POSE = { armL: -2.9, armR: -2.9, armLz: 0.3, armRz: -0.3, legL: -0.25, legR: 0.2 };

// Place a character: feet at (x, y, z) facing `heading`; when knocked over, its body (not its shadow)
// rises by kb.air and tilts by kb.tilt about a point ~1 m up the body.
export function poseBody(character, x, y, z, heading, kb) {
  const g = character.group, t = character.tumble, sc = character.scale;
  g.position.set(x, y, z);
  g.rotation.y = heading;
  const piv = CONFIG.knockback.pivot * sc, a = kb.tilt || 0;
  t.position.set(0, (kb.air || 0) + (kb.lift || 0) * sc + piv * (1 - Math.cos(a)), -piv * Math.sin(a));
  t.rotation.x = a;
}
