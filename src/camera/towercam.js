// Lookout on top of a Basílica tower: stand still, look around (mouse / drag, A/D), zoom in like binoculars (W/S, joystick).
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class TowerCam {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0;
  }

  start(spot) {
    const T = CONFIG.tower;
    this.camera.position.set(spot.x, spot.y, spot.z);
    this.yaw = spot.yaw;
    this.pitch = THREE.MathUtils.degToRad(T.startPitchDeg);
    this.fov = CONFIG.render.fov;
    this.apply();
  }

  // inp: merged input (yaw/pitch deltas already scaled by CONFIG.tower sensitivities)
  update(dt, inp) {
    const T = CONFIG.tower;
    const zoom = this.fov / CONFIG.render.fov; // finer look control when zoomed in
    this.yaw += inp.yaw * zoom - inp.right * 1.2 * zoom * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch + inp.pitch * zoom,
      THREE.MathUtils.degToRad(T.pitchMinDeg), THREE.MathUtils.degToRad(T.pitchMaxDeg));
    this.fov = THREE.MathUtils.clamp(this.fov - inp.forward * T.zoomRate * dt, T.fovMin, CONFIG.render.fov);
    this.apply();
  }

  apply() {
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    if (this.camera.fov !== this.fov) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  // the way the camera looks, as a body heading (forward = (sin h, cos h))
  get heading() { return this.yaw + Math.PI; }
}
