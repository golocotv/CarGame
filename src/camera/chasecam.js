// Driving camera: behind and above the car, looking a bit ahead. Look input orbits it;
// after a pause it swings back behind the car. FOV widens with speed. Same wall pull-in as on foot.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class ChaseCam {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.yaw = 0;
    this.offsetYaw = 0; // look-around offset from "behind the car"
    this.offsetPitch = 0;
    this.idle = 0;
    this.dist = CONFIG.chaseCam.distance;
  }

  // start right behind the car (or keep the current view direction, e.g. when getting in)
  reset(car, fromYaw = null) {
    this.carDist = car.C?.cam?.distance;
    this.yaw = car.heading + Math.PI;
    this.offsetYaw = fromYaw === null ? 0 : Math.atan2(Math.sin(fromYaw - this.yaw), Math.cos(fromYaw - this.yaw));
    this.offsetPitch = 0;
    this.idle = 0;
    this.dist = this.carDist ?? CONFIG.chaseCam.distance;
  }

  update(dt, input, car) {
    const C = car.C?.cam ? { ...CONFIG.chaseCam, ...car.C.cam } : CONFIG.chaseCam; // per-vehicle distance/height
    const looking = Math.abs(input.yaw) + Math.abs(input.pitch) > 1e-6;
    this.idle = looking ? 0 : this.idle + dt;
    this.offsetYaw += input.yaw;
    this.offsetPitch -= input.pitch;
    if (this.idle > C.recenterDelay) {
      const k = 1 - Math.exp(-C.recenterRate * dt);
      this.offsetYaw += (Math.atan2(Math.sin(-this.offsetYaw), Math.cos(-this.offsetYaw))) * k;
      this.offsetPitch += -this.offsetPitch * k;
    }
    const base = THREE.MathUtils.degToRad(C.basePitchDeg);
    this.offsetPitch = THREE.MathUtils.clamp(this.offsetPitch,
      THREE.MathUtils.degToRad(C.minPitchDeg) - base, THREE.MathUtils.degToRad(C.maxPitchDeg) - base);

    // yaw follows the car smoothly
    const target = car.heading + Math.PI;
    const d = Math.atan2(Math.sin(target - this.yaw), Math.cos(target - this.yaw));
    this.yaw += d * (1 - Math.exp(-C.followRate * dt));

    const yaw = this.yaw + this.offsetYaw, pitch = base + this.offsetPitch;
    const pivot = { x: car.pos.x, y: car.y + (car.lift || 0) * 0.85 + C.pivotHeight, z: car.pos.z };
    const cp = Math.cos(pitch);
    const dir = { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
    const far = { x: pivot.x + dir.x * C.distance, y: pivot.y + dir.y * C.distance, z: pivot.z + dir.z * C.distance };
    const t = this.world.raycast(pivot, far);
    const allowed = Math.max(C.minDistance, t * C.distance - (t < 1 ? C.wallMargin : 0));
    if (allowed < this.dist) this.dist = allowed;
    else this.dist += (allowed - this.dist) * (1 - Math.exp(-3 * dt));

    const p = this.camera.position;
    p.set(pivot.x + dir.x * this.dist, pivot.y + dir.y * this.dist, pivot.z + dir.z * this.dist);
    const ground = this.world.groundAt(p.x, p.z, 0) + 0.3;
    if (p.y < ground) p.y = ground;
    // shake (landing a jump)
    if (this.shake > 0.005) {
      p.x += (Math.random() - 0.5) * this.shake; p.y += (Math.random() - 0.5) * this.shake; p.z += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-7 * dt);
    }

    // look slightly ahead of the car (only when the view is roughly behind it)
    const ahead = C.lookAhead * Math.max(0, Math.cos(this.offsetYaw));
    const f = car.fwd();
    this.camera.lookAt(pivot.x + f.x * ahead, pivot.y, pivot.z + f.z * ahead);

    const fov = THREE.MathUtils.lerp(C.fovMin, C.fovMax, Math.min(Math.abs(car.speed) / (car.C?.topSpeed || CONFIG.car.topSpeed), 1));
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
