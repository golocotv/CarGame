// On-foot player: camera-relative movement, smoothed velocity and heading, collision, curb steps.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Character } from './character.js';
import { pushCircle } from '../collision.js';
import { Knockback } from './knockback.js';
import { emotePose } from './emotes.js';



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
    this.sync();
  }

  get knocked() { return this.kb.active; }
  get tilt() { return this.kb.tilt; }
  get lift() { return this.kb.lift; }
  get air() { return this.kb.air + this.jumpY; }
  get jumping() { return this.jumpY > 0 || this.jumpV > 0; }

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
    const E = this.emote;
    if (E) { // moving or jumping ends an emote
      E.t += dt;
      if (mag > 0.1 || input.jump || E.t > E.end) this.emote = null;
    }

    const speed = (input.fast ? C.runSpeed : C.walkSpeed) * Math.min(mag, 1);
    // jump: straight up from the ground; less steering while in the air
    if (input.jump && !this.jumping) this.jumpV = Math.sqrt(2 * C.jumpGravity * C.jumpHeight);
    const k = (1 - Math.exp(-C.accel * dt)) * (this.jumping ? C.airControl : 1);
    const tx = mag > 0.01 ? (mx / Math.max(mag, 1e-6)) * speed : 0;
    const tz = mag > 0.01 ? (mz / Math.max(mag, 1e-6)) * speed : 0;
    this.vel.x += (tx - this.vel.x) * k;
    this.vel.z += (tz - this.vel.z) * k;

    const before = { x: this.pos.x, z: this.pos.z };
    this.world.move(this.pos, this.vel.x * dt, this.vel.z * dt, C.radius);
    if (obstacles.length) {
      for (const o of obstacles) pushCircle(this.pos, C.radius, o);
      this.world.resolve(this.pos, C.radius);
    }
    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    // walls eat velocity: keep only what actually happened (slide, no build-up against walls)
    if (dt > 0) {
      this.vel.x = (this.pos.x - before.x) / dt;
      this.vel.z = (this.pos.z - before.z) / dt;
    }

    const face = this.emote?.target;
    if (face) {
      const target = Math.atan2(face.x - this.pos.x, face.z - this.pos.z);
      const d = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
      this.heading += d * (1 - Math.exp(-CONFIG.emotes.turnRate * dt));
    } else if (mag > 0.01) {
      const target = Math.atan2(mx, mz);
      let d = target - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * (1 - Math.exp(-C.turnRate * dt));
    }

    const ground = this.world.groundAt(this.pos.x, this.pos.z, CONFIG.ground.layers.road);
    this.y += (ground - this.y) * (1 - Math.exp(-C.stepRate * dt));

    if (this.jumping) {
      this.jumpV -= C.jumpGravity * dt;
      this.jumpY += this.jumpV * dt;
      if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; }
    }
    if (this.jumping) this.character.setPose(C.jumpPose);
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
    this.heading = heading;
    this.sync();
  }

  sync() {
    const kb = this.kb;
    poseBody(this.character, this.pos.x, this.y, this.pos.z, this.heading, { tilt: kb.tilt, lift: kb.lift, air: kb.air + this.jumpY });
  }

  get position() { // (follows the body up when flying, so the camera does too; not for a jump, so the jump shows)
    return new THREE.Vector3(this.pos.x, this.y + this.kb.air, this.pos.z);
  }
}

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
