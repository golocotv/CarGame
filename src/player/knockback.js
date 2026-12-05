// Hit by a car: fly off tumbling, bounce once, lie on the back for a moment, stand up again. Nobody gets hurt.
// Shared by NPC pedestrians and players. The body turns around a point ~1 m up (scaled), so:
//   drawn position = ground + air + lift, rotation = heading, then tilt about that point.
import { CONFIG } from '../config.js';

const LYING = -Math.PI / 2; // on the back

export class Knockback {
  constructor() {
    this.state = null; // null | 'fly' | 'down' | 'getup'
    this.air = 0; // height above the ground (m)
    this.tilt = 0; // rotation about the body's side axis (radians)
    this.lift = 0; // vertical offset so a lying body rests on the ground
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.cool = 0;
  }

  get active() { return this.state !== null; }

  // something moving at (vx, vz) hit us; (dx, dz) points from it to us. Returns false if it was too slow.
  launch(vx, vz, dx, dz) {
    const K = CONFIG.knockback;
    const speed = Math.hypot(vx, vz);
    if (speed < K.minSpeed || this.state === 'fly' || this.cool > 0) return false;
    const d = Math.hypot(dx, dz) || 1;
    this.vx = vx * K.carry + (dx / d) * K.push;
    this.vz = vz * K.carry + (dz / d) * K.push;
    this.vy = Math.min(K.maxUp, K.up + K.upPerSpeed * speed);
    this.spin = K.spin + K.spinPerSpeed * speed;
    this.bounces = 0;
    this.state = 'fly';
    this.t = 0;
    // face back toward the car: tumbling backwards along the flight
    this.heading = Math.atan2(-this.vx, -this.vz);
    return true;
  }

  // advances the motion; returns the horizontal move {dx, dz} for the caller's collision
  update(dt) {
    const K = CONFIG.knockback;
    this.cool = Math.max(0, this.cool - dt);
    if (!this.state) return null;
    this.t += dt;
    let dx = 0, dz = 0;
    if (this.state === 'fly') {
      this.vy -= K.gravity * dt;
      this.air += this.vy * dt;
      this.tilt -= this.spin * dt;
      dx = this.vx * dt; dz = this.vz * dt;
      if (this.air <= 0 && this.vy < 0) {
        this.air = 0;
        if (this.bounces === 0 && -this.vy > K.minBounce) {
          this.bounces++;
          this.vy = -this.vy * K.bounce;
          this.vx *= 0.5; this.vz *= 0.5;
          this.spin *= 0.5;
        } else {
          this.state = 'down';
          this.t = 0;
          // land on the back: from the current tumble angle, the shortest way to lying
          const a = this.tilt - LYING;
          this.tilt = LYING + Math.atan2(Math.sin(a), Math.cos(a));
        }
      }
    } else if (this.state === 'down') {
      // slide to a stop, settle flat on the back
      const f = Math.exp(-K.groundFriction * dt);
      this.vx *= f; this.vz *= f;
      dx = this.vx * dt; dz = this.vz * dt;
      const k = 1 - Math.exp(-12 * dt);
      this.tilt += (LYING - this.tilt) * k;
      this.lift += (K.lyingLift - this.lift) * k;
      if (this.t > K.downTime) { this.state = 'getup'; this.t = 0; }
    } else if (this.state === 'getup') {
      const u = Math.min(1, this.t / K.getUpTime);
      const e = u * u * (3 - 2 * u);
      this.tilt = LYING * (1 - e);
      this.lift = K.lyingLift * (1 - e);
      if (u >= 1) { this.state = null; this.tilt = 0; this.lift = 0; this.cool = K.cooldown; }
    }
    return { dx, dz };
  }

  // limb pose while knocked over (arms and legs out)
  pose(out) {
    const flying = this.state === 'fly';
    const wave = flying ? Math.sin(this.t * 18) * 0.3 : 0;
    const getup = this.state === 'getup' ? Math.min(1, this.t / CONFIG.knockback.getUpTime) : 0;
    const a = (1 - getup);
    out.armL = (-2.6 + wave) * a; out.armR = (-2.6 - wave) * a;
    out.legL = (0.5 - wave) * a; out.legR = (-0.5 + wave) * a;
    out.lean = 0;
    return out;
  }
}
