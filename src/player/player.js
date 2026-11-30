// On-foot player: camera-relative movement, smoothed velocity and heading, collision, curb steps.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Character } from './character.js';
import { pushCircle } from '../collision.js';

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
    this.sync();
  }

  // input: {forward, right, fast}; camYaw: follow-camera yaw (radians);
  // obstacles: moving circles {x, z, r} that aren't in the static world (the car)
  update(dt, input, camYaw, obstacles = []) {
    const C = CONFIG.player;
    // camera-relative directions on the ground plane
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let mx = fx * input.forward + rx * input.right;
    let mz = fz * input.forward + rz * input.right;
    const mag = Math.hypot(mx, mz);
    if (mag > 1) { mx /= mag; mz /= mag; }

    const speed = (input.fast ? C.runSpeed : C.walkSpeed) * Math.min(mag, 1);
    const k = 1 - Math.exp(-C.accel * dt);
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

    if (mag > 0.01) {
      const target = Math.atan2(mx, mz);
      let d = target - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * (1 - Math.exp(-C.turnRate * dt));
    }

    const ground = this.world.groundAt(this.pos.x, this.pos.z, CONFIG.ground.layers.road);
    this.y += (ground - this.y) * (1 - Math.exp(-C.stepRate * dt));

    this.character.animate(dt, moved / Math.max(dt, 1e-6), moved);
    this.sync();
  }

  placeAt(x, z, heading) {
    this.pos.x = x; this.pos.z = z;
    this.world.resolve(this.pos, CONFIG.player.radius);
    this.y = this.world.groundAt(x, z, CONFIG.ground.layers.road);
    this.vel.x = this.vel.z = 0;
    this.heading = heading;
    this.sync();
  }

  sync() {
    this.object.position.set(this.pos.x, this.y, this.pos.z);
    this.object.rotation.y = this.heading;
  }

  get position() {
    return new THREE.Vector3(this.pos.x, this.y, this.pos.z);
  }
}
