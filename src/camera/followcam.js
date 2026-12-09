// Third-person orbit camera around the player, with wall pull-in (never ends up inside a building).
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class FollowCam {
  constructor(camera, world, yaw) {
    const C = CONFIG.followCam;
    this.camera = camera;
    this.world = world;
    this.yaw = yaw; // camera sits at pivot + (sin yaw, cos yaw) * distance
    this.pitch = THREE.MathUtils.degToRad(C.startPitchDeg);
    this.dist = C.distance;
    this.zoom = 1; // farther out and higher (a giant player)
  }

  // returns true when the camera is so close the player model should be hidden
  update(dt, input, target) {
    const C = CONFIG.followCam;
    this.yaw += input.yaw;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - input.pitch,
      THREE.MathUtils.degToRad(C.minPitchDeg),
      THREE.MathUtils.degToRad(C.maxPitchDeg),
    );

    const Z = this.zoom, D = C.distance * Z;
    const pivot = { x: target.x, y: target.y + C.pivotHeight * Z, z: target.z };
    const cp = Math.cos(this.pitch);
    const dir = { x: Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: Math.cos(this.yaw) * cp };
    const far = { x: pivot.x + dir.x * D, y: pivot.y + dir.y * D, z: pivot.z + dir.z * D };

    // pull in immediately when blocked, ease back out when clear
    const t = this.world.raycast(pivot, far);
    const allowed = Math.max(C.minDistance, t * D - (t < 1 ? C.wallMargin : 0));
    if (allowed < this.dist) this.dist = allowed;
    else this.dist += (allowed - this.dist) * (1 - Math.exp(-C.returnRate * dt));

    const p = this.camera.position;
    p.set(pivot.x + dir.x * this.dist, pivot.y + dir.y * this.dist, pivot.z + dir.z * this.dist);
    const ground = this.world.groundAt(p.x, p.z, 0) + C.groundClearance;
    if (p.y < ground) p.y = ground;
    this.camera.lookAt(pivot.x, pivot.y, pivot.z);
    return this.dist < C.hidePlayerBelow;
  }
}
