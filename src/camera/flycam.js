// Phase 1 free-fly camera: yaw/pitch look, smoothed velocity, kept inside the data box.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class FlyCam {
  constructor(camera, box) {
    const C = CONFIG.flyCam;
    this.camera = camera;
    this.box = box;
    this.velocity = new THREE.Vector3();
    camera.position.set(C.start.x, C.start.y, C.start.z);
    camera.lookAt(C.lookAt.x, C.lookAt.y, C.lookAt.z);
    // debug: ?debug&cam=x,y,z,lookX,lookY,lookZ
    const params = new URLSearchParams(location.search);
    const cam = params.has('debug') && params.get('cam')?.split(',').map(Number);
    if (cam && cam.length === 6 && cam.every(Number.isFinite)) {
      camera.position.set(cam[0], cam[1], cam[2]);
      camera.lookAt(cam[3], cam[4], cam[5]);
    }
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.yaw = e.y;
    this.pitch = e.x;
  }

  update(dt, input) {
    const C = CONFIG.flyCam;
    const lim = THREE.MathUtils.degToRad(C.pitchLimitDeg);
    this.yaw += input.yaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.pitch, -lim, lim);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));

    const speed = input.fast ? C.fastSpeed : C.speed;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const target = fwd.multiplyScalar(input.forward * speed)
      .add(right.multiplyScalar(input.right * speed))
      .add(new THREE.Vector3(0, input.up * C.verticalSpeed * (input.fast ? 2 : 1), 0));
    this.velocity.lerp(target, 1 - Math.exp(-C.damping * dt));

    const p = this.camera.position.addScaledVector(this.velocity, dt);
    const [minX, minZ, maxX, maxZ] = this.box;
    const m = C.boxMargin;
    p.x = THREE.MathUtils.clamp(p.x, minX - m, maxX + m);
    p.z = THREE.MathUtils.clamp(p.z, minZ - m, maxZ + m);
    p.y = THREE.MathUtils.clamp(p.y, C.minY, C.maxY);
  }
}
